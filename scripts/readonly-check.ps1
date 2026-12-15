# AC10 (N2): browsing must not change any project. Records, for every Git project in the workspace,
# the SHA-256 and write time of .git/index plus `git status --porcelain` (run with optional locks
# off, so the check itself writes nothing), reads everything Atlas can show, and compares.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$categories = 'Apps', 'Games', 'Experiments', 'Services', 'Generators', 'Standalone', 'Archive'

function Get-Snapshot {
    $result = @{}
    foreach ($cat in $categories) {
        $dir = Join-Path $root $cat
        if (-not (Test-Path $dir)) { continue }
        foreach ($p in Get-ChildItem $dir -Directory) {
            if (-not (Test-Path (Join-Path $p.FullName '.git'))) { continue }
            $gitDir = (git -C $p.FullName --no-optional-locks rev-parse --absolute-git-dir 2>$null)
            $index = if ($gitDir) { Join-Path $gitDir 'index' } else { $null }
            $hash = ''; $time = ''
            if ($index -and (Test-Path $index)) {
                $hash = (Get-FileHash $index -Algorithm SHA256).Hash
                $time = (Get-Item $index).LastWriteTimeUtc.Ticks
            }
            $status = (git -C $p.FullName --no-optional-locks status --porcelain 2>$null) -join "`n"
            $result["$cat/$($p.Name)"] = "$hash|$time|$status"
        }
    }
    $result
}

$before = Get-Snapshot
Push-Location (Join-Path $PSScriptRoot '..\src-tauri')
try {
    cargo test --lib -q browse_everything -- --ignored --nocapture
    if ($LASTEXITCODE -ne 0) { throw 'browse_everything failed' }
} finally { Pop-Location }
$after = Get-Snapshot

$changed = @($before.Keys | Where-Object { $before[$_] -ne $after[$_] })
if ($changed.Count -gt 0) {
    Write-Host "CHANGED: $($changed -join ', ')" -ForegroundColor Red
    Write-Host 'A project may also have changed because someone worked in it during the check; rerun to confirm.'
    exit 1
}
Write-Host "Read-only check passed: $($before.Count) repositories unchanged." -ForegroundColor Green
