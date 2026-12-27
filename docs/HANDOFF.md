---
updated: 2026-12-27
branch: main
history: [2026-12-13-tauri-react-stack, 2026-12-13-read-conventions-git-cli, 2026-12-24-appearance-page, 2026-12-24-one-store-per-app, 2026-12-24-library-values-unchanged, 2026-12-27-density-text-zoom]
plan: docs/PLAN.md
---

# Handoff

Current development state, written so a different person or coding agent can continue without the
previous conversation. Overwrite it at each handoff (git keeps earlier versions). Durable decisions
go to `docs/history/`, not here.

## Goal
Deliver what [SPEC.md](SPEC.md) specifies. M1 (the whole dashboard) is built; the remaining tasks
need a person at the real window.

## Constraints
- Requirements and criteria are in [SPEC.md](SPEC.md); design in [ARCHITECTURE.md](ARCHITECTURE.md),
  look in [DESIGN.md](DESIGN.md).
- Atlas never writes to projects (N2), only to appearance files and presets; no changes to other projects or the templates.

## State
- [verified] `pnpm verify` passes: typecheck, ESLint, Prettier, 6 Vitest tests, rustfmt, clippy with
  `-D warnings`, 32 Rust tests (AC1-AC6, AC5b); now 11 Vitest tests (AC11, AC12 added).
- [verified] `pnpm app:build` builds `src-tauri/target/release/atlas.exe` (4.9 MB); `Atlas.lnk` points to it.
- [verified] On the real workspace (ignored test `real_workspace`): 19 projects scanned in about
  430 ms warm, 550 ms cold; activity (356 commits) in 120 ms; chronicle detail in 340 ms.
- [verified] `scripts/readonly-check.ps1` passed: 18 repositories' `.git/index` and status unchanged
  after 551 reads (AC10).
- [verified] The interface on sample data in the browser at 1400 x 900 and 1000 x 700: list,
  overview, commits with diff, handoff, activity.
- [unverified] The release window with real data (AC7-AC9), Run, Folder, VS Code, Terminal, Launch
  and Remote actions, reload on focus.

## Done since last handoff
- theme-kit 5.2.2: density, font, text size and zoom (record 2026-12-27-density-text-zoom). [verified] in a release
  window with trial folders: zoom by key and setting, kept after a restart; another app's zoom leaves Atlas alone; the
  terminal's rows and columns match its shell's at every size. [verified] on sample data: every page at comfortable,
  compact, text 130%, zoom 70 and 150%. [unverified] a real keyboard; moving the window between displays while zoomed.
- Page glow, badges and the Activity heading are the library's (record 2026-12-24-library-values-unchanged).
  [verified] on sample data in headless Edge, dark and light, the Appearance tab with two other apps' looks included.
- theme-kit 5.0.0, Settings page and Appearance page (R24, R25, AC19-AC21; records
  2026-12-24-appearance-page and 2026-12-24-one-store-per-app). [verified] in a debug window with trial folders:
  a change in Atlas reached the running YouTube Memoir page, and a change to its file showed in both, without a
  restart; the terminal's colors follow the mode; a wrong workspace folder is refused with the reason.
  [verified] on sample data: all pages dark and light, at corners 0 and 20 and borders 0 and 100.
  [verified] the release window in light mode with trial folders: first frames already light, every page drawn.
  [unverified] a real change in the other apps' own windows; the close question in light mode.
- Apps page and terminal (R22, R23, AC16-AC18; record 2026-12-24-apps-page-and-terminal). [verified] in
  the release window, driven through its web view: Engram, Envoy, Endroll and Franziska opened, went to
  the background and quit from their icons; Spotify Memoir ran, answered on its address and stopped;
  closing Atlas asked first and left no server; both sliders at small and large sizes. [unverified] typing,
  copy and paste in the terminal with a real keyboard, and dragging its height. A server already running
  outside Atlas is not recognised: starting it again shows the program's own message in the terminal.
- Tags are added (plus) and removed (hover cross) in the list row itself; New tag... in the row menu
  opens that field instead of the detail panel. A new tag is typed inside a tag pill, the same in the
  detail panel (`src/app/Tags.tsx`). [verified] in the browser on sample data;
  [unverified] in the release window.
- Category visibility (R21, AC15) from the category bar's eye menu, Experiments hidden by default; every
  native select and the tag datalist replaced by the app's own menu. [verified] `pnpm verify` and in
  the browser on sample data; [unverified] in the release window.
- Project aliases (R20, AC14): an alias set from the detail title (pencil or double-click) or the
  row menu (Set alias..., Use folder name) replaces the folder name in the list, detail, row menu
  and activity view, and is searched and sorted on. [verified] `pnpm verify` and in the browser on
  sample data; [unverified] in the release window.
- M2 project list (R17-R19): row right-click menu (also Shift+F10 / Menu key), Tags column, columns
  hidden, shown, reordered by pointer drag or header menu and reset, fitted to the list width by
  priority; Tags filter with several tags (all must match) or Untagged; the tag field
  suggests known tags. [verified] in the browser on sample data at 1920 x
  1080, 1400 x 900 and 1000 x 700. [unverified] in the release window, and the layout surviving a
  restart (PLAN T8, AC13). Native HTML drag was replaced by pointer events because Tauri's webview
  handles drag and drop on Windows (record 2026-12-14-list-menus-columns).
- Builds split into main and other (R12, AC5b): shortcuts and APKs are main, or windowed release
  executables when there is no shortcut. Release executables with the console PE subsystem are
  labelled command line and not launchable; APKs are listed without Launch. Debug builds are not
  checked for the console subsystem, because Tauri and Slint debug builds keep it on purpose.
  [verified] on the real workspace with a temporary ignored test (chronicle-cli console, everything
  else windowed, playbook APKs not launchable) and in the browser on sample data; [unverified] in the
  release window.
- Project created; back end (workspace, docs, git, builds, stack, scan, settings, actions) and
  front end (list, detail tabs, activity, settings) built.

## In progress
- Nothing.

## Working tree
- Branch `main`, committed; no remote.

## Next steps
1. Open `Atlas.lnk` and work through T1-T3 in [PLAN.md](PLAN.md).
2. Tick AC7-AC9 and mark M1 done.

## Blockers and open questions
- None.

## Relevant files and records
- Parsers: `src-tauri/src/docs.rs` (commands, handoff, plan, history), `src-tauri/src/git.rs`
  (read-only git), `src-tauri/src/scan.rs` (assembly, flags). Front end: `src/app/`, `src/core/`.
- Records: [stack](history/records/2026-12-13-tauri-react-stack.md),
  [read-only Git](history/records/2026-12-13-read-conventions-git-cli.md).

## Run and verify
Commands are listed under Commands in [../AGENTS.md](../AGENTS.md); they are not repeated here.
Last verification run: `pnpm verify` passed on 2026-12-24.

## Gotchas
- The front end calls `invoke` only inside Tauri; in a plain browser `src/core/api.ts` answers from
  `src/core/sample.ts`, so `pnpm dev` shows invented projects, not the workspace.
- Trial runs: set `ATLAS_CONFIG_DIR`, so that no app's real appearance file changes. The other app needs its own
  folder variable pointing at `<dir>\appearance\apps\<app>` and `AGENTIC_PRESETS_DIR` at `<dir>\appearance\presets`.
- `src/core/sample-themes.json` is written by
  `cargo test --lib write_sample_themes -- --ignored`; run it again after a theme-kit update or a new default look.
- Never edit `src/theme-kit` or `src-tauri/crates/theme_kit`; update them with `project_sync.py update-library`.
- Zustand selectors must return stable values (no `?? []` inline), or React loops.
- `cargo test --lib real_workspace -- --ignored --nocapture` prints what Atlas sees in the real workspace.
