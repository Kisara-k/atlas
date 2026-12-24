# Atlas

A desktop dashboard for the Agentic workspace. It lists every project under `Apps`, `Games`,
`Experiments`, `Services`, `Generators`, `Standalone` and `Archive`. For each one it shows its Git state, recent
activity, plan progress, handoff, decision history, documents, commands and builds, all read from the
files that are already there. Atlas never changes a project.

## Quick start

Needs Node.js with pnpm, Rust (stable), Git on `PATH`, and the WebView2 runtime that ships with
Windows 11.

```powershell
pnpm install
pnpm app:build
src-tauri\target\release\atlas.exe
```

Development run with hot reload: `pnpm app:dev`. The front end alone runs on invented sample data in
a browser with `pnpm dev` (http://localhost:1450).

Atlas finds the workspace by looking for `PROJECTS.md` and `Templates` above its own folder. You can
also set `AGENTIC_WORKSPACE`, or choose the folder on the Settings page (gear icon).

## Using it

- **Projects**: one row per project with its category, index status, stack, branch, uncommitted
  files, unpushed or behind commits, a 12-week commit sparkline, plan progress and last activity.
  Filter by category, attention state, status, stack or personal tag, and sort by activity, recent
  commits, uncommitted files, open tasks, name or category. `/` focuses search, the arrow keys move
  through the list, and `F5` reloads.
- **A project**: Overview (goal, next steps, state counts, commands from `AGENTS.md` with copy and
  run, builds with launch, recent commits), Plan (milestones and tasks, including the active
  milestone's detailed plan), Handoff (state items by verified or unverified), Decisions (history
  records), Commits (with diffs), Changes (uncommitted files with diffs) and Docs (every Markdown
  document, rendered, with links followed).
- **Activity**: commits across all projects over the last year, as a calendar and a feed. Clicking a
  commit opens it in its project.
- **Pins and tags** are stored only in Atlas's settings (`%APPDATA%\dev.local.atlas`).
- **Apps**: every app as an icon. Click to open it or bring it to the front; the cross quits it.
  Right-click for more, such as closing only the window or hiding the icon. Projects without a build,
  such as local web apps, run in the terminal inside Atlas, and Open page opens their address.
- **Run** runs a command listed in the project's `AGENTS.md` or package scripts in that terminal.
  Closing Atlas stops what runs there; it asks first. Commands with placeholders such as `<file>` can only be copied.

## Documentation

Start at [docs/README.md](docs/README.md): specification, architecture, design, plan and current
status, development history. Development commands (lint, tests, verify) are in [AGENTS.md](AGENTS.md).
