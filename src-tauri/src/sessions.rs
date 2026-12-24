//! Commands that run inside Atlas: each in a PowerShell of its own that stays open afterwards, in a
//! pseudo console, with its output sent to the terminal panel. Every session's processes are in a Windows job that ends with the session and
//! with Atlas, so a server started here never stays behind unseen.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use tauri::ipc::{Channel, InvokeResponseBody};

/// How long a program may take to end after Ctrl+C before it is ended.
const STOP_WAIT: Duration = Duration::from_secs(5);

/// What the shell prints before its prompt, see `actions::session_script`: the command has ended.
const COMMAND_ENDED: &[u8] = b"\x1b]133;D";

/// What a batch file (`pnpm`, `npm`) asks after Ctrl+C. Until it is answered, it has not ended.
const BATCH_QUESTION: &[u8] = b"Terminate batch job (Y/N)?";

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    job: Arc<job::Job>,
    shell: Option<u32>,
    /// The number of the Stop being carried out, or 0. A batch file's question is then answered with yes.
    stopping: Arc<AtomicU32>,
    stops: u32,
}

#[derive(Default, Clone)]
pub struct Sessions(Arc<Mutex<HashMap<String, Session>>>);

impl Sessions {
    fn with<T>(&self, id: &str, f: impl FnOnce(&mut Session) -> T) -> Option<T> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).get_mut(id).map(f)
    }

    /// Runs `script` in PowerShell in `dir` and leaves the shell open. Output goes to `out` as raw
    /// bytes, then `{"exit": code}` once the shell has ended.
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
        cmd.args(["-NoLogo", "-NoExit", "-EncodedCommand", &crate::actions::encode_ps(script)]);
        cmd.cwd(dir);
        job::allow_ctrl_c();
        let mut child = pty.slave.spawn_command(cmd).map_err(|e| text(&e))?;
        drop(pty.slave);
        let shell = child.process_id();
        let job = Arc::new(job::Job::holding(shell));
        let mut reader = pty.master.try_clone_reader().map_err(|e| text(&e))?;
        let writer = pty.master.take_writer().map_err(|e| text(&e))?;
        let stopping = Arc::new(AtomicU32::new(0));
        self.0.lock().unwrap_or_else(PoisonError::into_inner).insert(
            id.into(),
            Session {
                master: pty.master,
                writer,
                job: job.clone(),
                shell,
                stopping: stopping.clone(),
                stops: 0,
            },
        );

        let output = out.clone();
        let (answering, own_id, own_job) = (self.clone(), id.to_string(), job.clone());
        let reading = std::thread::spawn(move || {
            let mut buffer = [0u8; 16 * 1024];
            // Output since Stop, as what is looked for may arrive in pieces.
            let mut tail: Vec<u8> = Vec::new();
            while let Ok(n) = reader.read(&mut buffer) {
                if n == 0 || output.send(InvokeResponseBody::Raw(buffer[..n].to_vec())).is_err() {
                    break;
                }
                if stopping.load(Ordering::Relaxed) != 0 {
                    tail.extend_from_slice(&buffer[..n]);
                    if let Some(at) = tail.windows(BATCH_QUESTION.len()).position(|w| w == BATCH_QUESTION) {
                        // A batch file that was started by another asks again.
                        tail.drain(..at + BATCH_QUESTION.len());
                        let _ = answering.write(&own_id, "Y\r");
                    }
                    if tail.windows(COMMAND_ENDED.len()).any(|w| w == COMMAND_ENDED) {
                        tail.clear();
                        stopping.store(0, Ordering::Relaxed);
                        own_job.end_others(shell);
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

    /// Stops the command and leaves the shell at its prompt. Ctrl+C first, so a server can close its
    /// files and ends as it would by hand; whatever is left after [`STOP_WAIT`] is ended, and the
    /// shell too when even that does not bring its prompt back.
    pub fn stop(&self, id: &str) -> Result<(), String> {
        let asked = self.with(id, |s| {
            s.stops += 1;
            s.stopping.store(s.stops, Ordering::Relaxed);
            (s.job.clone(), s.shell, s.stopping.clone(), s.stops)
        });
        let Some((job, shell, stopping, this)) = asked else { return Ok(()) };
        self.write(id, "\x03")?;
        std::thread::spawn(move || {
            let waiting = || {
                std::thread::sleep(STOP_WAIT);
                stopping.load(Ordering::Relaxed) == this
            };
            if waiting() {
                job.end_others(shell);
                if waiting() {
                    job.end();
                }
            }
        });
        Ok(())
    }

    /// Ends the shell and everything in it.
    pub fn close(&self, id: &str) {
        if let Some(job) = self.with(id, |s| s.job.clone()) {
            job.end();
        }
    }
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }
}

mod job {
    use std::ptr::null;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, IsProcessInJob, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectBasicProcessIdList, JobObjectExtendedLimitInformation,
        QueryInformationJobObject, SetInformationJobObject, TerminateJobObject,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
        TerminateProcess,
    };

    /// `JOBOBJECT_BASIC_PROCESS_ID_LIST` with room for the processes of a build.
    #[repr(C)]
    struct Pids {
        assigned: u32,
        listed: u32,
        ids: [usize; 1024],
    }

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

        /// Ends every process in the job but `keep`.
        pub fn end_others(&self, keep: Option<u32>) {
            // SAFETY: the list is a plain structure of the size given, `listed` never exceeds its
            // room, and each process handle is checked and closed here. A number that was reused
            // since the list was read is not in this job.
            unsafe {
                let mut pids: Pids = std::mem::zeroed();
                QueryInformationJobObject(
                    self.0,
                    JobObjectBasicProcessIdList,
                    (&raw mut pids).cast(),
                    size_of::<Pids>() as u32,
                    std::ptr::null_mut(),
                );
                for &id in pids.ids.iter().take(pids.listed as usize) {
                    if Some(id as u32) == keep {
                        continue;
                    }
                    let process =
                        OpenProcess(PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION, 0, id as u32);
                    if process.is_null() {
                        continue;
                    }
                    let mut ours = 0;
                    if IsProcessInJob(process, self.0, &mut ours) != 0 && ours != 0 {
                        TerminateProcess(process, 1);
                    }
                    CloseHandle(process);
                }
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

    struct Shell {
        sessions: Sessions,
        rx: Receiver<InvokeResponseBody>,
        text: String,
    }

    impl Shell {
        fn running(command: &str) -> Self {
            let (tx, rx) = channel();
            let out = Channel::new(move |body| {
                let _ = tx.send(body);
                Ok(())
            });
            let sessions = Sessions::default();
            let script = crate::actions::session_script(&[command.into()]);
            sessions.start("t", &std::env::temp_dir(), &script, (80, 24), out).unwrap();
            // The terminal answers the pseudo console's question where the cursor is.
            sessions.write("t", "\x1b[1;1R").unwrap();
            Self { sessions, rx, text: String::new() }
        }

        /// Reads until `what` is printed and returns the text up to and with it.
        fn until(&mut self, what: &str) -> String {
            let end = Instant::now() + Duration::from_secs(40);
            loop {
                if let Some(at) = self.text.find(what) {
                    return self.text.drain(..at + what.len()).collect();
                }
                match self.rx.recv_timeout(end.saturating_duration_since(Instant::now())) {
                    Ok(InvokeResponseBody::Raw(b)) => self.text.push_str(&String::from_utf8_lossy(&b)),
                    other => panic!("no {what:?} but {:?} after {:?}", other.is_ok(), self.text),
                }
            }
        }

        fn end(&self) -> String {
            loop {
                match self.rx.recv_timeout(Duration::from_secs(40)).expect("the session did not end") {
                    InvokeResponseBody::Raw(_) => {}
                    InvokeResponseBody::Json(j) => return j,
                }
            }
        }
    }

    #[test]
    fn the_shell_stays_open_after_a_command_and_reports_each_exit_code() {
        let mut t = Shell::running("Write-Host 'hello from here'; cmd /c exit 3");
        assert!(t.until("]133;D;3").contains("hello from here"));
        t.until("PS ");
        t.sessions.write("t", "cmd /c exit 4\r").unwrap();
        t.until("]133;C");
        t.until("]133;D;4");
        t.sessions.write("t", "Write-Output ('a' + 'b')\r").unwrap();
        t.until("]133;C");
        assert!(t.until("]133;D;0").contains("ab"));
        t.sessions.write("t", "exit\r").unwrap();
        assert_eq!(t.end(), "{\"exit\":0}");
        assert!(t.sessions.with("t", |_| ()).is_none());
    }

    #[test]
    fn stop_ends_a_program_and_leaves_the_prompt() {
        let mut t = Shell::running("Write-Host 'ready'; ping.exe -n 60 127.0.0.1");
        t.until("Pinging");
        t.sessions.stop("t").unwrap();
        t.until("]133;D;");
        t.until("PS ");
        t.sessions.write("t", "Write-Output ('a' + 'b')\r").unwrap();
        t.until("ab");
        t.sessions.close("t");
        t.end();
    }

    #[test]
    fn stop_ends_a_program_that_ignores_ctrl_c() {
        let mut t = Shell::running(
            "powershell -NoProfile -Command \"[Console]::TreatControlCAsInput = `$true; 'deaf'; Start-Sleep 60\"",
        );
        t.until("deaf\r");
        let asked = Instant::now();
        t.sessions.stop("t").unwrap();
        t.until("]133;D;");
        t.until("PS ");
        assert!(asked.elapsed() >= STOP_WAIT && asked.elapsed() < STOP_WAIT * 2);
        t.sessions.close("t");
        t.end();
    }

    #[test]
    fn stop_lets_a_batch_file_end_by_itself() {
        let file = std::env::temp_dir().join(format!("atlas-stop-{}.cmd", std::process::id()));
        std::fs::write(&file, "@echo ready\r\n@ping.exe -n 60 127.0.0.1\r\n").unwrap();
        let mut t = Shell::running(&format!("& '{}'", file.display()));
        t.until("Pinging");
        let asked = Instant::now();
        t.sessions.stop("t").unwrap();
        t.until("(Y/N)?");
        let after = t.until("]133;D;");
        let _ = std::fs::remove_file(&file);
        assert!(asked.elapsed() < STOP_WAIT, "ended by force: {after}");
        assert!(after.contains('Y') && after.contains('\n'), "{after:?}");
        t.sessions.close("t");
        t.end();
    }
}
