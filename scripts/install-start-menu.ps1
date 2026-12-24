# Creates (or refreshes) the "Project Atlas" shortcut to the release build in the Start menu
# folder "Agentic", so Windows Search finds Atlas. Run after `pnpm app:build`:
#   powershell -NoProfile -File scripts/install-start-menu.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'src-tauri\target\release\atlas.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw "No release build at $exe; run pnpm app:build first." }

$folder = Join-Path ([Environment]::GetFolderPath('Programs')) 'Agentic'
New-Item -ItemType Directory -Force $folder | Out-Null
$link = Join-Path $folder 'Project Atlas.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = $exe
$s.WorkingDirectory = Split-Path -Parent $exe
$s.IconLocation = "$exe,0"
$s.Description = 'Atlas: dashboard for the Agentic workspace'
$s.Save()
Write-Output "Created $link -> $exe"
