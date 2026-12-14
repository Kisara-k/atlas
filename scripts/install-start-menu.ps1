# Creates (or refreshes) the "Project Atlas" Start menu shortcut to the release build, so Windows
# Search finds Atlas. Run after `pnpm app:build`:
#   powershell -NoProfile -File scripts/install-start-menu.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'src-tauri\target\release\atlas.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw "No release build at $exe; run pnpm app:build first." }

$programs = [Environment]::GetFolderPath('Programs')
$link = Join-Path $programs 'Project Atlas.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = $exe
$s.WorkingDirectory = Split-Path -Parent $exe
$s.IconLocation = "$exe,0"
$s.Description = 'Atlas: dashboard for the Agentic workspace'
$s.Save()
Write-Output "Created $link -> $exe"
