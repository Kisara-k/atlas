# Architecture

How the system is, or is planned to be, built. States the current outcome only: reasoning and rejected
alternatives belong in [history/](history/README.md), required behavior in [SPEC.md](SPEC.md), upcoming
work in [PLAN.md](PLAN.md).

Status: implemented

## Context and scope
Atlas is a Tauri 2 desktop window. It reads the Agentic workspace on disk (category folders, the
`PROJECTS.md` index, each project's documents and Git repository) and starts external programs when the
user asks (Explorer, VS Code, Windows Terminal or PowerShell, a build's `.lnk`, the default browser).
It writes its own settings and, when the owner changes a look in Atlas, the appearance file of that app
(`%APPDATA%\<app>\appearance.toml`) and the shared presets folder. It never writes into a project. External actors: the file system, the `git` executable, the
Windows shell.

## Overview
A Rust back end does all reading and parsing and exposes a small set of Tauri commands; a React +
TypeScript front end renders and filters. Git is read by running the `git` CLI (read-only subcommands,
`--no-optional-locks`), so behavior matches what the owner sees in a terminal. The summary of all
projects is built in parallel, one thread per project; heavier data (full log, diffs, documents) is
loaded per project on demand.

## Components
| Component | Responsibility (what it owns, and what it does not) | Location |
|---|---|---|
| Workspace | Locate the root, list category folders, parse `PROJECTS.md`, join both, derive index flags | `src-tauri/src/workspace.rs` |
| Docs | Parse Markdown documents: front matter, `AGENTS.md` commands, handoff, plan, history index, README description; list documents. No file I/O beyond reading | `src-tauri/src/docs.rs`, `src-tauri/src/markdown.rs` |
| Git | Run read-only git commands and parse their output (status, branch, upstream, log, per-week counts, commit and file diffs) | `src-tauri/src/git.rs` |
| Builds | Parse `.lnk` targets, find release and debug executables and APKs, tell console from windowed executables by the PE Subsystem field, compare with the last commit | `src-tauri/src/builds.rs` |
| Stack | Detect stack tags from manifest files | `src-tauri/src/stack.rs` |
| Scan | Assemble a `ProjectSummary` per project in parallel and the `ProjectDetail` for one | `src-tauri/src/scan.rs` |
| Settings | Atlas's own settings (workspace root override, pins, personal tags, aliases, UI choices) as JSON in the app config folder | `src-tauri/src/settings.rs` |
| Theme | Atlas's own look and that of every project with a `theme-kit.json`: finds them, holds one theme-kit `Store` each, watches the files, gives the window its first colors | `src-tauri/src/theme.rs` |
| theme-kit | Settings, presets, colors, controls and the Appearance panel, shared with the other apps. Vendored copy, changed only by `project_sync.py update-library`; for now with two changes of its own: colors excluded from the preset (2027-01-02-colors-excluded-from-the-preset), and tooltips of icon buttons at the button's bottom corner (`ui/Tooltips.tsx`) | `src-tauri/crates/theme_kit/`, `src/theme-kit/`, `.libraries.json` |
| Actions | Start external programs on request | `src-tauri/src/actions.rs` |
| Apps | Whether a build runs and has a window (from Windows), showing, closing and quitting it, its icon and name | `src-tauri/src/apps.rs` |
| Sessions | Commands in a PowerShell that stays open, in a pseudo console with one Windows job each, output streamed to the front end; the shell marks where commands start and end with OSC 133 | `src-tauri/src/sessions.rs` |
| Commands | Tauri command layer: thin wrappers that run work off the UI thread | `src-tauri/src/lib.rs` |
| Front end | Views, filtering, sorting, Markdown rendering | `src/` |

## Dependencies
- `lib.rs (commands) -> scan -> {workspace, docs, git, builds, stack}`; `docs -> markdown`.
- `lib.rs -> settings`, `lib.rs -> actions`,
  `lib.rs -> theme -> {workspace, theme_kit}`. No module depends on `lib.rs`.
- The `git` executable is touched only in `git.rs`; process launching only in `actions.rs`,
  `apps.rs` (quit arguments), `sessions.rs` and `git.rs`; the settings file only in `settings.rs`;
  appearance files and presets only by theme-kit, through `theme.rs`.
- Front end: `features/* -> app/store -> core/api` (the only module calling `invoke`), `core/filter`
  and `core/columns` are pure and unit-tested. Menus use Radix primitives
  (`@radix-ui/react-context-menu`, `@radix-ui/react-dropdown-menu`) for focus, keyboard and
  submenu handling, on theme-kit's menu classes. `app/appearance.ts` holds one theme-kit `Appearance`
  per app; everything else is drawn with theme-kit's controls and tokens.

## Interfaces
| Interface | Provider | Consumers | Contract (where defined) | Stability |
|---|---|---|---|---|
| Tauri commands `workspace_summary`, `project_detail`, `commit_diff`, `file_diff`, `read_doc`, `activity`, `get_settings`, `save_settings`, `open_path`, `open_in_editor`, `open_terminal`, `run_in_terminal`, `open_url`, `app_statuses`, `app_looks`, `app_action`, `session_start`, `session_write`, `session_resize`, `session_stop`, `session_close`, `themed_apps`, `app_theme` | `lib.rs` | `src/core/api.ts` | Rust types in `src-tauri/src/model.rs`, mirrored in `src/core/types.ts` | draft |
| Event `theme-version` `{app, version}` | `lib.rs` | `src/core/api.ts` | sent after every change of an app's look, whoever made it | draft |
| Workspace conventions read | the projects | Docs, Workspace | `Templates/` layout: `AGENTS.md` `## Commands` bullets `- Label: \`cmd\``, `docs/HANDOFF.md` and `docs/PLAN.md` front matter, `theme-kit.json` in the root (`app`, `defaults`), `docs/history/INDEX.md` lines `- date \| kind \| [title](path) - summary [tags: ...]`, `.template-sync.json` key `last_synced` | external, parsed leniently |

## Data and state
- Nothing is cached on disk; every load reads the current files.
- Settings: `%APPDATA%\dev.local.atlas\settings.json` (Tauri app config dir), written only by
  `save_settings`. A corrupt file is replaced by defaults and the old one kept as `.bak`.
- Appearance: theme-kit's files, the same ones each app uses itself: `%APPDATA%\<app>\appearance.toml` and
  the shared presets folder. An app's file is created by the first change. `app_theme` takes an app's id
  and accepts only those `themed_apps` found, never a path. Of two projects with one id the first counts.
- `ATLAS_CONFIG_DIR` moves Atlas's settings, and with them (`appearance\`) every app's appearance folder and
  the presets, for trial runs; a debug build always keeps appearance in its own `appearance\` folder.
- Paths sent from the front end to actions or file reads are checked to lie inside the workspace root.
- The project list's column layout (`columns: { order, hidden }`) and the tag filter live in the
  settings `ui` object with the other view state; `core/columns` normalizes a stored layout, so a
  missing, unknown or new column never breaks it.

## Cross-cutting concerns
- Errors: per-project problems become fields (`errors: Vec<String>`) and flags in the summary, never
  a failed command (N4). Command-level errors return a string shown in a banner.
- Git processes run with `CREATE_NO_WINDOW`, `GIT_OPTIONAL_LOCKS=0`, `--no-optional-locks`,
  `core.quotepath=off`, and a terminal prompt disabled (`GIT_TERMINAL_PROMPT=0`).
- Security: CSP restricted to self; no remote content; Markdown is rendered without raw HTML.
- Performance: summary uses `std::thread::scope`, about five git calls per project.

## Quality strategy
- Rust unit tests per module with temporary directories and real temporary Git repositories (AC1-AC5).
- Front-end unit tests for filtering, sorting and flags with Vitest (AC6).
- `scripts/readonly-check.ps1` records each project's `git status --porcelain` before and after a
  scan to show N2 (AC10).
- Runtime UI checks in the release build against the real workspace (AC7-AC9).
- Verify: `pnpm verify` (typecheck, lint, front-end tests, `cargo fmt --check`, clippy, Rust tests).

## Runtime and deployment
`pnpm app:build` builds `src-tauri/target/release/atlas.exe` without an installer; the git-ignored
`Atlas.lnk` in the project root points to it.

## Significant design decisions
Current outcome only; reasoning, alternatives and superseded decisions are in the linked records.
Decided by: `owner` (the owner asked for or approved it) or `agent` (not reviewed by the owner), as in
the record's `decided-by`.
| Id | Decision | Decided by | Status | History record |
|---|---|---|---|---|
| D1 | Tauri 2 + React + Rust, matching the sibling apps | owner | accepted | 2026-12-13-tauri-react-stack |
| D2 | Read projects as they are; git via the CLI, read-only; no project changes required | agent | accepted | 2026-12-13-read-conventions-git-cli |
| D3 | Radix menu primitives for row, header and filter menus; pointer drag for column reorder; columns dropped by priority from the list's measured width | agent | accepted | 2026-12-14-list-menus-columns |
| D4 | Settings page, and an Appearance page that sets the look of every app with theme-kit | owner | accepted | 2026-12-24-appearance-page |
| D5 | How it is built: one theme-kit store per app in Atlas, all drawing on theme-kit | agent | accepted | 2026-12-24-one-store-per-app |

## Risks and open questions
- Projects that drift from the template layout lose detail (shown as missing, not as errors).
- Atlas and an app must carry compatible theme-kit versions, since both write the app's appearance file.
- `.lnk` parsing covers local targets only (network or ID-list-only targets show as unresolved).
