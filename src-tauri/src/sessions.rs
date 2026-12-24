//! Commands that run inside Atlas: each in its own pseudo console, with its output sent to the
//! terminal panel. Every session's processes are in a Windows job that ends with the session and
//! with Atlas, so a server started here never stays behind unseen.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use tauri::ipc::{Channel, InvokeResponseBody};

/// How long a program may take to end after Ctrl+C before it is ended.
const STOP_WAIT: Duration = Duration::from_secs(5);

/// What a batch file (`pnpm`, `npm`) asks after Ctrl+C. Until it is answered, it has not ended.
const BATCH_QUESTION: &[u8] = b"Terminate batch job (Y/N)?";

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    job: Arc<job::Job>,
    /// Stop was asked for, so a batch file's question is answered with yes.
    stopping: Arc<AtomicBool>,
}

#[derive(Default, Clone)]
pub struct Sessions(Arc<Mutex<HashMap<String, Session>>>);

impl Sessions {
    fn with<T>(&self, id: &str, f: impl FnOnce(&mut Session) -> T) -> Option<T> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).get_mut(id).map(f)
    }

    /// Runs `script` in PowerShell in `dir`. Output goes to `out` as raw bytes, then
    /// `{"exit": code}` once it has ended.
    pub fn start(
        &self,
        id: &str,
        dir: &Path,
        script: &str,
        (cols, rows): (u16, u16),
        out: Channel<InvokeResponseBody>,
    ) -> Result<(), String> {
        if self.with(id, |_| ()).is_some() {
            return Err("This is already running.".into());
        }
        let text = |e: &dyn std::fmt::Display| format!("The terminal could not start: {e}");
        let pty = native_pty_system().openpty(size(cols, rows)).map_err(|e| text(&e))?;
        let mut cmd = CommandBuilder::new("powershell.exe");
        cmd.args(["-NoLogo", "-EncodedCommand", &crate::actions::encode_ps(script)]);
        cmd.cwd(dir);
        job::allow_ctrl_c();
        let mut child = pty.slave.spawn_command(cmd).map_err(|e| text(&e))?;
        drop(pty.slave);
        let job = Arc::new(job::Job::holding(child.process_id()));
        let mut reader = pty.master.try_clone_reader().map_err(|e| text(&e))?;
        let writer = pty.master.take_writer().map_err(|e| text(&e))?;
        let stopping = Arc::new(AtomicBool::new(false));
        self.0.lock().unwrap_or_else(PoisonError::into_inner).insert(
            id.into(),
            Session { master: pty.master, writer, job: job.clone(), stopping: stopping.clone() },
        );

        let output = out.clone();
        let (answering, own_id) = (self.clone(), id.to_string());
        let reading = std::thread::spawn(move || {
            let mut buffer = [0u8; 16 * 1024];
            // Output since Stop, as the question may arrive in pieces.
            let mut tail: Vec<u8> = Vec::new();
            while let Ok(n) = reader.read(&mut buffer) {
                if n == 0 || output.send(InvokeResponseBody::Raw(buffer[..n].to_vec())).is_err() {
                    break;
                }
                if stopping.load(Ordering::Relaxed) {
                    tail.extend_from_slice(&buffer[..n]);
                    if let Some(at) = tail.windows(BATCH_QUESTION.len()).position(|w| w == BATCH_QUESTION) {
                        // A batch file that was started by another asks again.
                        tail.drain(..at + BATCH_QUESTION.len());
                        let _ = answering.write(&own_id, "Y\r");
                    }
                }
            }
        });
        let (sessions, id) = (self.clone(), id.to_string());
        std::thread::spawn(move || {
            let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
            job.end();
            // Dropping the session closes the pseudo console, which ends the reader after the last
            // output. The map is unlocked by then, since closing waits for the reader.
            let ended = sessions.0.lock().unwrap_or_else(PoisonError::into_inner).remove(&id);
            drop(ended);
            let _ = reading.join();
            let _ = out.send(InvokeResponseBody::Json(format!("{{\"exit\":{code}}}")));
        });
        Ok(())
    }

    pub fn write(&self, id: &str, data: &str) -> Result<(), String> {
        self.with(id, |s| s.writer.write_all(data.as_bytes()).and_then(|()| s.writer.flush()))
            .unwrap_or(Ok(()))
            .map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) {
        self.with(id, |s| s.master.resize(size(cols, rows)));
    }

    /// Ctrl+C first, so a server can close its files and the console ends as it would by hand; whatever is left after [`STOP_WAIT`] is ended.
    pub fn stop(&self, id: &str) -> Result<(), String> {
        let asked = self.with(id, |s| {
            s.stopping.store(true, Ordering::Relaxed);
            s.job.clone()
        });
        let Some(job) = asked else { return Ok(()) };
        self.write(id, "\x03")?;
        std::thread::spawn(move || {
            std::thread::sleep(STOP_WAIT);
            job.end();
        });
        Ok(())
    }
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }
}

mod job {
    use std::ptr::null;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation, SetInformationJobObject,
        TerminateJobObject,
    };
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE};

    /// A process and everything it starts, ended together when this is dropped or Atlas ends.
    pub struct Job(HANDLE);

    // SAFETY: a job handle may be used from any thread.
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    /// Programs inherit whether Ctrl+C is ignored from Atlas, and Atlas from what started it.
    pub fn allow_ctrl_c() {
        // SAFETY: no handler is passed; this only clears the inherited setting.
        unsafe { windows_sys::Win32::System::Console::SetConsoleCtrlHandler(None, 0) };
    }

    impl Job {
        pub fn holding(pid: Option<u32>) -> Self {
            // SAFETY: handles are checked by the calls they are passed to, the process handle is
            // closed here, and the limits are a plain structure of the size given.
            unsafe {
                let job = CreateJobObjectW(null(), null());
                let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    (&raw const limits).cast(),
                    size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if let Some(pid) = pid {
                    let process = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
                    if !process.is_null() {
                        AssignProcessToJobObject(job, process);
                        CloseHandle(process);
                    }
                }
                Self(job)
            }
        }

        pub fn end(&self) {
            // SAFETY: the handle is open until this is dropped.
            unsafe { TerminateJobObject(self.0, 1) };
        }
    }

    impl Drop for Job {
        fn drop(&mut self) {
            // SAFETY: closed once, here.
            unsafe { CloseHandle(self.0) };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{Receiver, channel};
    use std::time::Instant;

    fn run(script: &str) -> (Sessions, Receiver<InvokeResponseBody>) {
        let (tx, rx) = channel();
        let out = Channel::new(move |body| {
            let _ = tx.send(body);
            Ok(())
        });
        let sessions = Sessions::default();
        sessions.start("t", &std::env::temp_dir(), script, (80, 24), out).unwrap();
        // The terminal answers the pseudo console's question where the cursor is.
        sessions.write("t", "\x1b[1;1R").unwrap();
        (sessions, rx)
    }

    /// Reads until the end; `each` sees the text so far.
    fn finish(rx: &Receiver<InvokeResponseBody>, mut each: impl FnMut(&str)) -> (String, String) {
        let (mut text, end) = (String::new(), Instant::now() + Duration::from_secs(40));
        loop {
            match rx.recv_timeout(end - Instant::now()).expect("the session did not end") {
                InvokeResponseBody::Raw(b) => {
                    text.push_str(&String::from_utf8_lossy(&b));
                    each(&text);
                }
                InvokeResponseBody::Json(j) => return (text, j),
            }
        }
    }

    #[test]
    fn output_and_exit_code_arrive_and_the_session_is_gone() {
        let (sessions, rx) = run("Write-Host 'hello from here'; exit 3");
        let (text, end) = finish(&rx, |_| ());
        assert!(text.contains("hello from here"), "{text}");
        assert_eq!(end, "{\"exit\":3}");
        assert!(sessions.with("t", |_| ()).is_none());
    }

    #[test]
    fn stop_ends_a_program_that_keeps_running() {
        let (sessions, rx) = run("Write-Host 'ready'; ping.exe -n 60 127.0.0.1");
        let mut stopped = false;
        let started = Instant::now();
        finish(&rx, |text| {
            if !stopped && text.contains("ready") {
                stopped = true;
                sessions.stop("t").unwrap();
            }
        });
        assert!(stopped && started.elapsed() < Duration::from_secs(30));
    }

    #[test]
    fn stop_lets_a_batch_file_end_by_itself() {
        let file = std::env::temp_dir().join(format!("atlas-stop-{}.cmd", std::process::id()));
        std::fs::write(&file, "@echo ready\r\n@ping.exe -n 60 127.0.0.1\r\n").unwrap();
        let (sessions, rx) = run(&format!("& '{}'", file.display()));
        let mut stopped = None;
        let (text, _) = finish(&rx, |text| {
            if stopped.is_none() && text.contains("Pinging") {
                stopped = Some(Instant::now());
                sessions.stop("t").unwrap();
            }
        });
        let _ = std::fs::remove_file(&file);
        assert!(stopped.unwrap().elapsed() < STOP_WAIT, "ended by force: {text}");
        let (_, after) = text.rsplit_once("(Y/N)?").expect("the batch file asked");
        assert!(after.contains('Y') && after.contains('\n'), "{after:?}");
    }
}
