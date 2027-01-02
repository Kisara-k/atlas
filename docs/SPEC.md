---
status: active
updated: 2026-12-24
---

# Specification: atlas

Required product behavior: what must be true and why, not how. Design is in
[ARCHITECTURE.md](ARCHITECTURE.md), work in [PLAN.md](PLAN.md). Requirements and acceptance criteria
exist only here (no separate PRD or requirements document); other documents refer to their ids.
Lasting behavior only; per-change visual detail belongs in design, plan or tests.

## Objective
The owner runs many independent projects in one Agentic workspace, each its own Git repository with
the same document layout (agent instructions with commands, plan, handoff, history records). Seeing
where each project stands today means opening every folder, reading several documents and running Git
by hand. Atlas shows the whole workspace on one screen: which projects moved recently, what changed,
what is planned and unverified, how to start or build each one and whether its release build is
current. Success: the owner answers "what was done, where does each project stand, how do I run it"
without leaving the app, and nothing in any project is changed by looking.

## Users and scenarios
One user, the workspace owner, on Windows, often alongside coding agents that change the projects.

### S1 (P1): Survey the workspace
Open Atlas and see every project with its category, status, stack, recent activity, uncommitted work
and plan progress; filter and sort to find the ones that need attention. Independent check: the list
matches the folders on disk and their Git state.

### S2 (P1): Understand one project
Select a project and read its goal, current state, next steps, plan, decisions, commit history and
uncommitted changes, with its documents rendered. Independent check: the content matches the
project's files and `git log`.

### S3 (P1): Run or build a project
From a project, copy or run its documented commands in a terminal, open the folder, editor or
terminal, and start the latest release build; see whether that build is older than the last commit.

### S4 (P2): Follow recent work across projects
See a single feed of recent commits across all projects and a calendar of activity per day.

### S5 (P2): Organize
Pin projects, give them personal tags and an alias (a display name) that only Atlas stores.

### S6 (P1): Open and close apps
See all own apps as icons, what is running, and open, show or quit any of them from one page,
including the ones that run as a server in a terminal.

### S7 (P1): Set how the apps look
Change Atlas's own look, and give any app or several at once a preset or single settings, without
opening them.

## Functional requirements
| Id | Priority | Requirement | Scenario |
|---|---|---|---|
| R1 | P1 | Discover every project folder under the workspace categories (Apps, Games, Experiments, Services, Generators, Standalone, Archive) and join each with its row in the workspace index (`PROJECTS.md`): status, template, notes; plus the last template sync date (`last_synced` in the project's `.template-sync.json`). Index rows without a folder and indexed categories' folders without a row are flagged. | S1 |
| R2 | P1 | The project list shows per project: name, a category badge (singular, from the folder: app, experiment, standalone...), one-line description, stack tags, current branch, count of uncommitted files, commits ahead of or behind upstream (or no remote), time of last commit, commits per week over the last 12 weeks, and open and done plan tasks. | S1 |
| R3 | P1 | The list can be searched by text (name, description, notes, tags), filtered by category, status, stack tag, personal tag and attention flag, and sorted by last activity, name, category, uncommitted files, recent commit count or plan progress. Filter and sort choices persist between runs. | S1 |
| R4 | P1 | Attention flags are derived per project: uncommitted changes, unpushed commits, behind upstream, no remote, not a Git repository or no commits, release build older than the last commit, unfilled template placeholders in `AGENTS.md`, missing from the index or missing on disk, a linked worktree, a broken build shortcut. Unverified handoff items are counted, not flagged, since nearly every project has some. | S1 |
| R5 | P1 | A project's overview shows its description, the handoff's goal, updated date and next steps, its commands parsed from the `## Commands` section of `AGENTS.md` (and, where present, the package scripts), its builds and its attention flags. | S2, S3 |
| R6 | P1 | The plan view shows milestones with status and the plan's tasks with done or open state. | S2 |
| R7 | P1 | The handoff view shows the handoff with state items labelled verified, unverified or other, and the rest rendered as Markdown. | S2 |
| R8 | P1 | The history view lists history records (date, kind, title, summary, tags) and opens a record. | S2 |
| R9 | P1 | The commits view lists commits (date, subject, Conventional Commit type and scope), can filter them by subject, hash or author, and shows the selected commit's hash, author, changed files and diff. | S2 |
| R10 | P1 | The changes view lists uncommitted files with their status and shows each file's diff. | S2 |
| R11 | P2 | The documents view lists the project's Markdown documents (root and `docs/`) and renders the selected one. | S2 |
| R12 | P1 | Builds: the root `.lnk` shortcuts and their target with its modification time and whether it exists, plus executables found in the release and debug output folders and APKs in the Android output folders. Shortcuts and APKs are the main builds, or windowed release executables when there is no shortcut; debug builds, command-line executables and executables no shortcut points to are listed as other builds. Launch is offered only for windowed executables and their shortcuts. A main release build older than the last commit is marked stale. | S3 |
| R13 | P1 | Actions: open the project folder, open it in VS Code, open a terminal there, run a listed command in Atlas's terminal (R23; Atlas's own commands get a new terminal window) in the project folder (for a sequence such as "`a`, then `b`", all its steps in order, stopping at the first that fails), copy a command, launch a build, open the remote URL. Each action is started only by the user. | S3 |
| R14 | P2 | A workspace activity view shows the most recent commits across all projects, newest first, and commit counts per day for the last year. | S4 |
| R15 | P2 | Pins and personal tags are stored by Atlas in its own settings, never in a project. Pinned projects sort first. | S5 |
| R16 | P1 | The data is reloaded on demand and when the window regains focus after a minute or more; the workspace root is found automatically and can be changed on the Settings page. | S1 |
| R17 | P1 | Right-clicking a project row (or pressing the context-menu key or Shift+F10 on it) opens a menu with that project's actions: run its primary command, launch its main build, open the folder, VS Code or a terminal, open the remote, pin or unpin, toggle and add personal tags (a new tag is typed in the row itself), copy its path. Unavailable actions are left out. | S3, S5 |
| R18 | P1 | The project list has a Tags column showing each project's personal tags, which are edited there: a plus adds a tag and a cross on the hovered tag removes it; without the column, the tags and the plus are in the row's second line. Every column except the project name can be shown or hidden and reordered (dragging its header, or Move left/right from the header's menu); the layout is kept in Atlas's settings and can be reset. Columns that do not fit the list's width are dropped in a fixed priority order, never clipped. | S5 |
| R19 | P1 | Filtering by tags selects one or more tags (a project must have all of them) or "Untagged"; a project's row menu can filter by one of its tags. | S5 |
| R20 | P2 | A project can be given an alias, set from its detail title or its row menu and stored in Atlas's settings. The alias is shown instead of the folder name in the list, detail, row menu and activity view, is searched along with the folder name and orders the Name sort; clearing it shows the folder name again. | S5 |
| R21 | P1 | Categories can be hidden and shown from an eye menu at the right end of the category bar. A hidden category's projects, tab and counts are left out of the project list and the activity view. Experiments is hidden by default; the choice persists between runs. | S1 |
| R22 | P1 | An Apps page shows every app of the visible categories (Apps, Games, Services, Standalone) as an icon with its name: one per main build, or the project's Run command when it has no build. A click opens the app or brings its window to the front. While an app that has a notification area icon is open, a button by its quit mark sends it there, as its own close button does, and then brings its window back. Each icon says whether the app is open, running in the background, or running in Atlas's terminal, whoever started it, and a running app can be quit from its icon without force. A build that does not exist is shown as not built. Apps can be hidden from the page and shown again. Two sliders on the page set the icon size and the padding, kept between runs; names wrap when space is tight. | S6 |
| R23 | P1 | Commands run in a terminal inside Atlas that takes input, keeps several programs in tabs, stays available on every page, and shows for each whether it is running or how it ended. Each tab is a normal PowerShell in the project's folder: it stays open at its prompt when the program has ended, and a command typed there counts as running too. Ctrl+click opens a web address in the output, and a right click copies the selection or pastes. A program can be stopped (Ctrl+C, with a batch file's question answered so it ends by itself; ended with everything it started after 5 s) and restarted or run again in a fresh shell, and a local web address it prints has its own button. Shells and programs end with their tab and with Atlas, which asks first while any program runs. | S3, S6 |
| R24 | P1 | The gear opens a Settings page with the workspace folder and Atlas's own look: mode, contrast, animations, transparency, font, text size, zoom, density, colors, corners, borders and presets. Ctrl with plus, minus and 0 zooms. Every change applies at once, everywhere in Atlas, and is kept. Accent color and background color each have a lock icon that excludes them from the preset, with the state in gray text beside it: applying, syncing or discarding then leaves that color alone, and changing it changes no preset. | S7 |
| R25 | P1 | An Appearance page, after Activity, lists every app whose project has a `theme-kit.json`, Atlas included, with its preset, whether it stays in sync with it and whether it was changed. A preset is chosen right in the list, or for several selected apps at once, with or without sync. The chosen app's full settings are shown in its own look; Zoom only for an app that has it, and it never zooms Atlas. A change reaches an open app without a restart, and a change made in the app shows in Atlas. An app that has not run yet shows its defaults. The page works without a workspace scan. | S7 |

## Non-functional requirements
| Id | Requirement | Measure |
|---|---|---|
| N1 | Fast enough to open often | Workspace summary of 20 projects loads in under 3 s cold, under 1.5 s warm, on this machine |
| N2 | Read-only toward projects | No file in any project changes by browsing or by changing an app's look; Git runs only read commands with optional locks off |
| N3 | Local only | No network access except opening a remote URL in the browser when asked |
| N4 | Robust to uneven projects | A project missing any document, Git, or with malformed files still lists, with the gap shown and no error dialog |

## Constraints
- Windows 11, native paths; Git for Windows on `PATH`.
- The workspace conventions are read as they are; Atlas must not require changes to existing
  projects, templates or instructions.
- Personal use; no installer.

## Out of scope
- Changing projects: committing, pulling, pushing, fetching, editing documents, creating projects.
- Remote hosting data (pull requests, CI, issues).
- Keeping programs running after Atlas is closed, and restarting them by itself.

## Acceptance criteria
Tick `[x]` only after the check has been run.
- [x] AC1 (R1, N4): Given a workspace fixture with an indexed project, an unindexed project, an index
  row without a folder, a folder without Git and a project with no documents, when the workspace is
  scanned, then all four folders are listed with their flags and the missing row is listed as missing.
  Check: `cargo test -p atlas --lib workspace`.
- [x] AC2 (R5): Given an `AGENTS.md` with a Commands section of labelled bullets, when parsed, then
  each label maps to its commands in order. Check: `cargo test -p atlas --lib docs`.
- [x] AC3 (R6, R7, R8): Given plan, handoff and history fixtures, when parsed, then milestones, task
  states, labelled state items and history entries are returned. Check: `cargo test -p atlas --lib docs`.
- [x] AC4 (R2, R9, R10): Given a temporary Git repository with commits and an uncommitted file, when
  read, then branch, log with conventional types, changed files, diff and status are returned, , and
  `.git/index` is byte-for-byte unchanged although a tracked file was made stat-dirty. Check: `cargo test -p atlas --lib git`.
- [x] AC5 (R12): Given a Windows `.lnk` file, when parsed, then its local target path is returned.
  Check: `cargo test -p atlas --lib builds`.
- [x] AC5b (R12): Given windowed and console release executables, a debug executable and an APK,
  when discovered, then the console one is not launchable, the APK is listed but not launchable, and
  only the windowed release executable and APK are main builds. Check: `cargo test -p atlas --lib builds`.
- [x] AC6 (R3, R4, R15): Given project summaries, when filtered and sorted, then pins come first and
  each filter narrows as specified. Check: `pnpm test`.
- [ ] AC7 (R1-R13, real workspace): In the release build on the real workspace at 1400 x 900 and
  1000 x 700, the list shows all projects, a project's overview, plan, handoff, history, commits with
  a diff, changes and documents render, and copy and open-folder work. Check: run the release build and
  look; screenshots in the session notes.
- [ ] AC8 (R14): The activity view lists recent commits across projects with project names and a day
  calendar. Check: as AC7.
- [ ] AC9 (N1): Summary load time is logged and under the measure. Check: release build, timing shown
  in the status bar.
- [x] AC10 (N2): After reading everything Atlas can show for every project (details, documents,
  commit and file diffs), each repository's `.git/index` hash and write time and its
  `git status --porcelain` output are unchanged. Check: `scripts/readonly-check.ps1`.
- [x] AC11 (R18): Given a saved column layout with an unknown or missing column, when read, then known
  columns keep their order and visibility, new ones are appended visible, unknown ones dropped; given
  a narrow list width, the lowest-priority visible columns are dropped first. Check: `pnpm test`.
- [x] AC12 (R19): Given projects with tags, when filtering by two tags, then only projects with both
  remain; "Untagged" keeps only projects without tags; an old saved single-tag filter still applies.
  Check: `pnpm test`.
- [ ] AC13 (R17, R18, R19): In the browser on sample data at 1400 x 900 and 1000 x 700: the row menu
  opens by right-click and keyboard and its pin and tag items change the row; columns hide, reorder by
  drag and by menu, survive a reload and reset; the tag filter narrows the list; the plus and the
  hover cross change a row's tags without selecting it. Check: by hand in
  the browser pane.
- [x] AC14 (R20): Given an alias, the project is shown, found and sorted by it, a blank alias falls
  back to the folder name, and settings without aliases still load. Check: `pnpm test`,
  `pnpm rust:test`; setting, cancelling (Escape) and clearing an alias from the title and the row
  menu checked by hand in the browser pane on sample data.
- [x] AC15 (R21): Given no stored choice, Experiments is hidden; a stored choice, including none hidden,
  is kept. Check: `pnpm test`; toggling a category in the list and activity view checked by hand in
  the browser pane on sample data.
- [x] AC16 (R22): Given windows and processes, an app is open when a program in its folder shows a
  window (with its own title when the folder holds two apps), in the background when only its process
  runs, else off; entries come from the main build or the Run command. Check:
  `cargo test --lib apps`, `pnpm test`.
- [x] AC17 (R23): In a real pseudo console, output and the exit code arrive, the prompt stays and takes
  commands whose start and exit code arrive too, and Stop ends a program that keeps running, even one
  that ignores Ctrl+C, and leaves the prompt. Check: `cargo test --lib sessions`.
- [x] AC18 (R22, R23): In the release build, Engram, Envoy, Endroll and Franziska open, show their state
  and quit from their icons; Spotify Memoir runs in the terminal, its page answers, and Stop leaves no
  process. Check: by hand or driven through the web view.
- [x] AC19 (R25, N2): Given projects with a usable, a duplicate and an unusable `theme-kit.json`, all are
  listed, the last two with the reason; a change writes only that app's own appearance folder, is
  reported, and an unknown app or a path is refused. Check: `cargo test --lib theme`.
- [x] AC20 (R24, R25): On sample data, dark and light, with corners 0 and 20 and borders 0 and 100, every page
  is readable and follows the settings; applying a preset with sync to three apps changes all three.
  Check: `pnpm dev` in a browser.
- [x] AC21 (R25): In the window, a change made in Atlas reaches a running app and the other way round,
  without a restart. Check: a debug build with `ATLAS_CONFIG_DIR` and the app's folder set to a trial
  folder.

## Open questions
- None.

## Changing this specification
Requirement changes need the user's agreement. Record the reason as a history record and, if an earlier
requirement is replaced, say which one. Refine a covered requirement in place; never renumber or reuse ids.
