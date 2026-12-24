# History index

One line per record in `records/`, oldest first. Format and rules: [README.md](README.md).
Read this first, then open only the records you need.

<!-- history-index:start -->
- 2026-12-13 | decision | [Read projects as they are, Git through the read-only CLI](records/2026-12-13-read-conventions-git-cli.md) - Projects are read through the template's existing documents, no project changes; Git via the git CLI with locks, hooks and external programs off; gix rejected. [tags: git, conventions, read-only]
- 2026-12-13 | decision | [Tauri 2 with React and a Rust back end](records/2026-12-13-tauri-react-stack.md) - Atlas is a Tauri 2 window with a React and TypeScript front end and a Rust back end that does all reading, matching the sibling apps. [tags: stack, tauri, react, rust]
- 2026-12-14 | decision | [Radix menus and measured, reorderable list columns](records/2026-12-14-list-menus-columns.md) - The project list's row, header and tag-filter menus use Radix primitives; columns reorder by pointer drag or menu and are dropped by priority from the list's measured width. [tags: ui, list, menus, dependencies]
- 2026-12-16 | decision | [Run starts every step of a "then" sequence](records/2026-12-16-run-command-sequences.md) - A command group written as "`a`, then `b`" (or "and") is a sequence; Run executes its steps in order in one terminal and stops at the first failure, instead of starting only the first command. [tags: commands, run, parser]
- 2026-12-24 | decision | [Atlas gets a Settings page and sets the look of every app](records/2026-12-24-appearance-page.md) - The gear opens a Settings page, and a fourth tab sets preset and look of every app on theme-kit, so Atlas now writes their appearance files. [tags: ui, settings, theme-kit]
- 2026-12-24 | decision | [Apps page and a terminal inside Atlas](records/2026-12-24-apps-page-and-terminal.md) - Atlas opens, shows and quits the workspace's apps from an icon page and runs commands in its own terminal, replacing the earlier choice of external terminal windows only; running state is read from Windows, not remembered. [tags: apps, terminal, processes, dependencies]
- 2026-12-24 | decision | [One theme-kit store per app, and all of Atlas on theme-kit](records/2026-12-24-one-store-per-app.md) - Atlas reads and writes each app's appearance folder itself, finds apps by theme-kit.json, and draws everything with theme-kit. [tags: ui, theme-kit, architecture, dependencies]
- 2026-12-24 | decision | [Terminal tabs are PowerShells that stay open](records/2026-12-24-terminal-tabs-stay-open.md) - A command runs in an interactive PowerShell that keeps its prompt afterwards; OSC 133 marks from the prompt tell Atlas when a command starts and ends, and Stop ends the command but not the shell. [tags: terminal, processes, dependencies]
- 2026-12-24 | decision | [Errors, warnings, success and information take their color from theme-kit](records/2026-12-24-colors-with-a-meaning.md) - Status colors are theme-kit 5.0.0 tokens everywhere, the terminal's red and the close button included; colors that only tell things apart stay Atlas's. [tags: ui, theme-kit, colors]
<!-- history-index:end -->
