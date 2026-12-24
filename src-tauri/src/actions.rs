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

/// The PowerShell script that runs `commands` in order in `dir` and keeps the window open. Each
/// step after the first starts only when the previous one succeeded (`$?` covers cmdlets and
/// scripts, the exit code covers programs); a failed step is named and the rest are skipped.
pub fn run_script(dir: &Path, commands: &[String], title: &str) -> String {
    format!(
        "$Host.UI.RawUI.WindowTitle = {title}; Set-Location -LiteralPath {dir}; {steps}",
        title = ps_quote(title),
        dir = ps_quote(&dir.to_string_lossy()),
        steps = steps_script(commands, ""),
    )
}

/// Marks in the output where a command typed at the prompt starts (`133;C`) and where any command
/// has ended with its code (`133;D;code`, no code when it was interrupted), as terminals with shell
/// integration do. The user's own prompt and line editor are kept.
const SHELL_MARKS: &str = r#"
$global:__atlas = @{ first = $true; code = $null; prompt = $function:prompt; read = $function:PSConsoleHostReadLine }
$Error.Clear()
function global:prompt {
  $ok = $?; $last = $global:LASTEXITCODE; $a = $global:__atlas
  $code = if (-not $a.first) { if ($ok) { 0 } elseif ($last) { $last } else { 1 } }
    elseif ($null -ne $a.code) { $a.code } elseif ($Error.Count) { 1 }
  if ($code -eq -1073741510) { $code = $null }
  $a.first = $false
  $text = & $a.prompt
  $global:LASTEXITCODE = $last
  "$([char]27)]133;D;$code$([char]7)$text"
}
if ($global:__atlas.read) {
  function global:PSConsoleHostReadLine {
    $line = & $global:__atlas.read
    if ("$line".Trim()) { [Console]::Write("$([char]27)]133;C$([char]7)") }
    $line
  }
}
"#;

/// The same steps for a terminal inside Atlas, whose PowerShell stays open afterwards. Its first
/// prompt reports the last program's exit code, or 1 when a step failed.
pub fn session_script(commands: &[String]) -> String {
    format!(
        "{SHELL_MARKS}{}; if ($null -eq $global:__atlas.code) {{ $global:__atlas.code = [int]$LASTEXITCODE }}",
        steps_script(commands, "; $global:__atlas.code = 1")
    )
}

/// `on_stop` is added after the message about a failed step.
fn steps_script(commands: &[String], on_stop: &str) -> String {
    let Some((first, rest)) = commands.split_first() else { return String::new() };
    let echo = format!("Write-Host ('> ' + {}) -ForegroundColor DarkGray; {first}", ps_quote(first));
    if rest.is_empty() {
        return echo;
    }
    format!(
        "$global:LASTEXITCODE = 0; {echo}; if ($? -and $LASTEXITCODE -eq 0) {{ {next} }} else {{ Write-Host ({stopped}) -ForegroundColor Red{on_stop} }}",
        next = steps_script(rest, on_stop),
        stopped = ps_quote(&format!("Stopped: {first} failed, so the next steps did not run.")),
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

pub fn run_in_terminal(dir: &Path, commands: &[String], title: &str) -> Result<(), String> {
    spawn_terminal(dir, Some(run_script(dir, commands, title)))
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
        let s = run_script(Path::new("C:\\it's here"), &["pnpm app:dev; echo 'x'".into()], "atlas");
        assert!(s.contains("Set-Location -LiteralPath 'C:\\it''s here'"));
        assert!(s.ends_with("pnpm app:dev; echo 'x'"));
        assert!(s.contains("('> ' + 'pnpm app:dev; echo ''x''')"));
        assert!(!s.contains("if ("));
    }

    #[test]
    fn script_runs_steps_in_order_until_one_fails() {
        let s = run_script(Path::new("C:\\p"), &["a".into(), "b".into(), "c".into()], "t");
        let (a, b, c) = (s.find("; a;").unwrap(), s.find("; b;").unwrap(), s.rfind("; c").unwrap());
        assert!(a < b && b < c);
        assert_eq!(s.matches("if ($? -and $LASTEXITCODE -eq 0)").count(), 2);
        assert!(s.contains("'Stopped: a failed, so the next steps did not run.'"));
        assert!(!s.contains("exit"));
        let inside = session_script(&["a".into(), "b".into()]);
        assert!(inside.contains("Red; $global:__atlas.code = 1 }") && !inside.contains("exit "));
    }
}
