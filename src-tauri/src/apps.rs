//! The Apps page: whether a project's windowed build is running, and showing, closing and quitting
//! it. State comes from Windows itself (processes and their windows), so an app counts as running
//! whoever started it. Icons and names are read from files the projects already have.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use base64::Engine;
use serde::{Deserialize, Serialize};

/// One icon on the page: the executable it starts, and its name when its project has more than one.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub exe: PathBuf,
    /// Set when several shortcuts share a folder: only windows with exactly this title are its own.
    pub title: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Off,
    /// Running without a window, usually in the notification area.
    Background,
    Open,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub state: State,
    /// It has a notification area icon, so closing its window leaves it there.
    pub tray: bool,
    /// Whether Atlas can end it. Without this, an app that stays after its window closes can only
    /// be ended from its own tray icon.
    pub quits: bool,
    /// What else ending it stops.
    pub quit_note: Option<&'static str>,
}

/// How an app that outlives its window is asked to end: programs beside the executable and their
/// argument, in order. An app not listed ends by closing its window.
fn quit_steps(exe: &Path) -> &'static [(&'static str, &'static str)] {
    match file_name(exe).as_str() {
        "franziska.exe" => &[("franziska.exe", "--quit")],
        "engram.exe" => &[("engram.exe", "--quit")],
        "envoy.exe" => &[("envoy.exe", "--quit")],
        "endroll.exe" => &[("endroll-viewer.exe", "--quit"), ("endroll.exe", "--exit")],
        _ => &[],
    }
}

fn quit_note(exe: &Path) -> Option<&'static str> {
    match file_name(exe).as_str() {
        "endroll.exe" => Some("Time tracking and countdowns stop too."),
        "envoy.exe" => Some("The daily brief is not written while it is closed."),
        _ => None,
    }
}

fn file_name(p: &Path) -> String {
    p.file_name().unwrap_or_default().to_string_lossy().to_lowercase()
}

fn same(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().replace('/', "\\").eq_ignore_ascii_case(&b.to_string_lossy().replace('/', "\\"))
}

/// A top-level window a person would switch to.
#[derive(Debug, Clone)]
struct AppWindow {
    handle: isize,
    exe: PathBuf,
    title: String,
}

/// A window belongs to a target when its program lives in the target's folder (some apps show their
/// window from a sibling program), and has the target's title when the folder holds several apps.
fn owns(target: &Target, w: &AppWindow) -> bool {
    let folder = match (target.exe.parent(), w.exe.parent()) {
        (Some(a), Some(b)) => same(a, b),
        _ => false,
    };
    folder && target.title.as_ref().is_none_or(|t| *t == w.title)
}

fn state_of(target: &Target, windows: &[AppWindow], running: &[PathBuf]) -> State {
    if windows.iter().any(|w| owns(target, w)) {
        State::Open
    } else if running.iter().any(|p| same(p, &target.exe)) {
        State::Background
    } else {
        State::Off
    }
}

pub fn statuses(targets: &[Target]) -> Vec<Status> {
    let windows = win::windows();
    let names: Vec<String> = targets.iter().map(|t| file_name(&t.exe)).collect();
    let running = win::processes(&names);
    let tray = win::tray_programs();
    targets
        .iter()
        .map(|t| {
            let state = state_of(t, &windows, &running);
            // Closing the window is enough for an app that has one and is not listed.
            let quits = !quit_steps(&t.exe).is_empty() || state == State::Open;
            Status { state, tray: tray.iter().any(|p| same(p, &t.exe)), quits, quit_note: quit_note(&t.exe) }
        })
        .collect()
}

/// Brings the target's window to the front. False when it has none.
pub fn focus(target: &Target) -> bool {
    match win::windows().iter().find(|w| owns(target, w)) {
        Some(w) => {
            win::to_front(w.handle);
            true
        }
        None => false,
    }
}

/// Asks the target's windows to close, as their close button does.
pub fn close_windows(target: &Target) {
    for w in win::windows().iter().filter(|w| owns(target, w)) {
        win::close(w.handle);
    }
}

/// Ends the app: by its own quit argument, or by closing its windows. Never by force.
pub fn quit(target: &Target) -> Result<(), String> {
    let steps = quit_steps(&target.exe);
    if steps.is_empty() {
        close_windows(target);
        return Ok(());
    }
    let dir = target.exe.parent().ok_or("unknown folder")?;
    for (program, argument) in steps {
        let exe = dir.join(program);
        std::process::Command::new(&exe)
            .arg(argument)
            .current_dir(dir)
            .spawn()
            .map_err(|e| format!("{program} could not be asked to quit: {e}"))?;
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    /// A data URL.
    pub icon: Option<String>,
    /// Data URLs for programs with an icon of their own, by file name without `.exe`.
    pub program_icons: BTreeMap<String, String>,
    /// The page title of the app's interface.
    pub title: Option<String>,
}

const ICONS: [&str; 7] = [
    "src-tauri/icons/128x128.png",
    "assets/icon.png",
    "frontend/public/favicon.svg",
    "public/favicon.svg",
    "public/icon.svg",
    "frontend/public/icon.svg",
    "public/icon.png",
];
const MAX_ICON: u64 = 512 * 1024;

fn data_url(p: &Path) -> Option<String> {
    if std::fs::metadata(p).ok()?.len() > MAX_ICON {
        return None;
    }
    let kind = if p.extension()? == "svg" { "svg+xml" } else { "png" };
    let data = base64::engine::general_purpose::STANDARD.encode(std::fs::read(p).ok()?);
    Some(format!("data:image/{kind};base64,{data}"))
}

/// Icons of single programs, for a project that builds several: each in a folder named after its
/// program, beside the project's own.
fn program_icons(dir: &Path) -> BTreeMap<String, String> {
    let folders = std::fs::read_dir(dir.join("src-tauri/icons")).into_iter().flatten().flatten();
    folders.filter_map(|f| Some((file_name(&f.path()), data_url(&f.path().join("128x128.png"))?))).collect()
}

/// The project's own icons and name, from files it already has.
pub fn look(dir: &Path) -> Look {
    let icon = ICONS.iter().find_map(|p| data_url(&dir.join(p)));
    let title = ["frontend/index.html", "index.html"]
        .iter()
        .find_map(|p| page_title(&std::fs::read_to_string(dir.join(p)).ok()?));
    Look { icon, program_icons: program_icons(dir), title }
}

fn page_title(html: &str) -> Option<String> {
    let start = html.find("<title>")? + "<title>".len();
    let end = html[start..].find("</title>")? + start;
    Some(html[start..end].trim().to_string()).filter(|t| !t.is_empty())
}

#[cfg(windows)]
mod win {
    use super::AppWindow;
    use std::path::PathBuf;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::{CloseHandle, HWND, INVALID_HANDLE_VALUE, LPARAM};
    use windows_sys::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, KEY_READ, RRF_RT_REG_SZ, RegCloseKey, RegEnumKeyExW, RegGetValueW,
        RegOpenKeyExW,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GW_OWNER, GWL_EXSTYLE, GetWindow, GetWindowLongW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, PostMessageW, SW_RESTORE, SetForegroundWindow,
        ShowWindow, WM_CLOSE, WS_EX_TOOLWINDOW,
    };

    fn exe_of(pid: u32) -> Option<PathBuf> {
        let mut buffer = [0u16; 1024];
        let mut len = buffer.len() as u32;
        // SAFETY: the handle is checked and closed here; the buffer outlives the call and its
        // length is passed with it.
        let ok = unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if process.is_null() {
                return None;
            }
            let ok = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut len);
            CloseHandle(process);
            ok
        };
        (ok != 0).then(|| PathBuf::from(String::from_utf16_lossy(&buffer[..len as usize])))
    }

    /// Full paths of the running programs with one of these file names (lowercase).
    pub fn processes(names: &[String]) -> Vec<PathBuf> {
        let mut out = Vec::new();
        // SAFETY: the snapshot handle is checked and closed; the entry's size is set as required.
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot == INVALID_HANDLE_VALUE {
                return out;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(snapshot, &mut entry);
            while more != 0 {
                let end = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..end]).to_lowercase();
                if names.contains(&name)
                    && let Some(path) = exe_of(entry.th32ProcessID)
                {
                    out.push(path);
                }
                more = Process32NextW(snapshot, &mut entry);
            }
            CloseHandle(snapshot);
        }
        out
    }

    /// Programs that have shown a notification area icon, as Windows 11 lists them for its taskbar
    /// settings. This needs nothing from the apps and no list of them here.
    pub fn tray_programs() -> Vec<PathBuf> {
        let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (root, value) = (wide("Control Panel\\NotifyIconSettings"), wide("ExecutablePath"));
        let mut out = Vec::new();
        // SAFETY: the key is checked and closed here; every buffer outlives its call and its length
        // is passed with it.
        unsafe {
            let mut key: HKEY = null_mut();
            if RegOpenKeyExW(HKEY_CURRENT_USER, root.as_ptr(), 0, KEY_READ, &mut key) != 0 {
                return out;
            }
            for index in 0.. {
                let (mut name, mut len) = ([0u16; 256], 256u32);
                let (none, no_len) = (null_mut(), null_mut());
                if RegEnumKeyExW(key, index, name.as_mut_ptr(), &mut len, null(), none, no_len, null_mut())
                    != 0
                {
                    break;
                }
                let mut path = [0u16; 1024];
                let mut bytes = size_of_val(&path) as u32;
                let buffer = path.as_mut_ptr().cast();
                let kind = RRF_RT_REG_SZ;
                if RegGetValueW(key, name.as_ptr(), value.as_ptr(), kind, null_mut(), buffer, &mut bytes) == 0
                {
                    let end = path.iter().position(|&c| c == 0).unwrap_or(path.len());
                    out.push(PathBuf::from(String::from_utf16_lossy(&path[..end])));
                }
            }
            RegCloseKey(key);
        }
        out
    }

    unsafe extern "system" fn collect(hwnd: HWND, out: LPARAM) -> i32 {
        // SAFETY: `out` is the vector `windows` passes for the length of the enumeration.
        let out = unsafe { &mut *(out as *mut Vec<(isize, u32, String)>) };
        // SAFETY: plain queries on a window handle; a window that is gone makes them fail.
        unsafe {
            if IsWindowVisible(hwnd) == 0
                || !GetWindow(hwnd, GW_OWNER).is_null()
                || GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW != 0
            {
                return 1;
            }
            let mut cloaked = 0u32;
            DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED as u32, (&raw mut cloaked).cast(), 4);
            let mut title = [0u16; 256];
            let len = GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32);
            if cloaked != 0 || len <= 0 {
                return 1;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            out.push((hwnd as isize, pid, String::from_utf16_lossy(&title[..len as usize])));
        }
        1
    }

    pub fn windows() -> Vec<AppWindow> {
        let mut found: Vec<(isize, u32, String)> = Vec::new();
        // SAFETY: the callback only uses the vector during this call.
        unsafe { EnumWindows(Some(collect), (&raw mut found) as LPARAM) };
        found
            .into_iter()
            .filter_map(|(handle, pid, title)| Some(AppWindow { handle, exe: exe_of(pid)?, title }))
            .collect()
    }

    pub fn to_front(handle: isize) {
        let hwnd = handle as HWND;
        // SAFETY: a handle that is no longer valid makes these calls fail without effect.
        unsafe {
            if IsIconic(hwnd) != 0 {
                ShowWindow(hwnd, SW_RESTORE);
            }
            SetForegroundWindow(hwnd);
        }
    }

    pub fn close(handle: isize) {
        // SAFETY: as in `to_front`.
        unsafe { PostMessageW(handle as HWND, WM_CLOSE, 0, 0) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target(exe: &str, title: Option<&str>) -> Target {
        Target { exe: exe.into(), title: title.map(Into::into) }
    }
    fn window(exe: &str, title: &str) -> AppWindow {
        AppWindow { handle: 0, exe: exe.into(), title: title.into() }
    }

    #[test]
    fn a_window_of_a_sibling_program_counts_and_a_process_without_one_is_in_the_background() {
        let recorder = target("C:\\e\\release\\endroll.exe", None);
        let running = [PathBuf::from("c:\\E\\release\\Endroll.exe")];
        let viewer = [window("C:\\e\\release\\endroll-viewer.exe", "Endroll")];
        assert_eq!(state_of(&recorder, &viewer, &running), State::Open);
        assert_eq!(state_of(&recorder, &[], &running), State::Background);
        assert_eq!(state_of(&recorder, &[], &[]), State::Off);
        let other = [window("C:\\other\\endroll-viewer.exe", "Endroll")];
        assert_eq!(state_of(&recorder, &other, &[]), State::Off);
    }

    #[test]
    fn two_apps_in_one_folder_are_told_apart_by_window_title() {
        let main = target("C:\\f\\franziska.exe", Some("Franziska"));
        let studio = target("C:\\f\\franziska-studio.exe", Some("Franziska Studio"));
        let running = [PathBuf::from("C:\\f\\franziska.exe")];
        let windows = [window("C:\\f\\franziska.exe", "Franziska Studio")];
        assert_eq!(state_of(&studio, &windows, &running), State::Open);
        assert_eq!(state_of(&main, &windows, &running), State::Background);
    }

    #[test]
    fn a_program_with_a_folder_of_its_name_has_its_own_icon() {
        let dir = tempfile::tempdir().unwrap();
        let icons = dir.path().join("src-tauri/icons");
        std::fs::create_dir_all(icons.join("Notes-Studio")).unwrap();
        std::fs::create_dir_all(icons.join("empty")).unwrap();
        std::fs::write(icons.join("128x128.png"), "a").unwrap();
        std::fs::write(icons.join("Notes-Studio/128x128.png"), "b").unwrap();
        let look = look(dir.path());
        assert_eq!(look.icon.as_deref(), Some("data:image/png;base64,YQ=="));
        assert_eq!(
            look.program_icons.into_iter().collect::<Vec<_>>(),
            [("notes-studio".to_string(), "data:image/png;base64,Yg==".to_string())]
        );
    }

    #[test]
    fn reads_a_page_title() {
        assert_eq!(page_title("<head><title> YouTube Memoir </title>").as_deref(), Some("YouTube Memoir"));
        assert_eq!(page_title("<title></title>"), None);
        assert_eq!(page_title("no title"), None);
    }
}
