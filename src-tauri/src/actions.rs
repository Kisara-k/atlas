//! Starting external programs on the user's request: Explorer, VS Code, a terminal, a build.

use std::path::{Path, PathBuf};
use std::process::Command;

use base64::Engine;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

fn no_window(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Finds Windows Terminal (`wt.exe`), which is installed as an app execution alias.
fn windows_terminal() -> Option<PathBuf> {
    let local = std::env::var_os("LOCALAPPDATA")?;
    let p = PathBuf::from(local).join("Microsoft").join("WindowsApps").join("wt.exe");
    p.exists().then_some(p)
}

fn powershell() -> &'static str {
    "powershell.exe"
}

/// Encodes a PowerShell script for `-EncodedCommand` (UTF-16LE, Base64). Base64 has no characters
/// that Windows Terminal or the command line would reinterpret.
pub fn encode_ps(script: &str) -> String {
    let bytes: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// The PowerShell script that runs `command` in `dir` and keeps the window open.
pub fn run_script(dir: &Path, command: &str, title: &str) -> String {
    format!(
        "$Host.UI.RawUI.WindowTitle = {title}; Set-Location -LiteralPath {dir}; Write-Host ('> ' + {cmd}) -ForegroundColor DarkGray; {command}",
        title = ps_quote(title),
        dir = ps_quote(&dir.to_string_lossy()),
        cmd = ps_quote(command),
    )
}

fn spawn_terminal(dir: &Path, script: Option<String>) -> Result<(), String> {
    let mut args: Vec<String> = vec!["-NoExit".into()];
    if let Some(s) = script {
        args.push("-EncodedCommand".into());
        args.push(encode_ps(&s));
    }
    if let Some(wt) = windows_terminal() {
        let mut cmd = Command::new(wt);
        cmd.arg("-w").arg("new").arg("-d").arg(dir).arg(powershell()).args(&args);
        no_window(&mut cmd).spawn().map(|_| ()).map_err(|e| e.to_string())
    } else {
        let mut cmd = Command::new(powershell());
        cmd.current_dir(dir).args(&args);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NEW_CONSOLE);
        }
        cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
    }
}

pub fn open_terminal(dir: &Path) -> Result<(), String> {
    spawn_terminal(dir, None)
}

pub fn run_in_terminal(dir: &Path, command: &str, title: &str) -> Result<(), String> {
    spawn_terminal(dir, Some(run_script(dir, command, title)))
}

/// Opens a folder in VS Code (`code` is a `.cmd` script on Windows, so it goes through `cmd`).
pub fn open_in_editor(dir: &Path) -> Result<(), String> {
    let mut cmd = Command::new("cmd");
    cmd.arg("/C").arg("code").arg(dir);
    no_window(&mut cmd)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("VS Code could not start ({e}); is `code` on PATH?"))
}

pub fn open_path(path: &Path) -> Result<(), String> {
    tauri_plugin_opener::open_path(path, None::<&str>).map_err(|e| e.to_string())
}

pub fn reveal(path: &Path) -> Result<(), String> {
    tauri_plugin_opener::reveal_item_in_dir(path).map_err(|e| e.to_string())
}

pub fn open_url(url: &str) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("only web addresses can be opened".into());
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_utf16_base64() {
        // "a" -> 61 00 -> "YQA="
        assert_eq!(encode_ps("a"), "YQA=");
    }

    #[test]
    fn script_quotes_paths_and_command() {
        let s = run_script(Path::new("C:\\it's here"), "pnpm app:dev; echo 'x'", "atlas");
        assert!(s.contains("Set-Location -LiteralPath 'C:\\it''s here'"));
        assert!(s.ends_with("pnpm app:dev; echo 'x'"));
        assert!(s.contains("('> ' + 'pnpm app:dev; echo ''x''')"));
    }
}
