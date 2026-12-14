# Design

Tokens live in `src/design/app.css` (`.workspace` custom properties); this file records the decisions.

## Direction
Atlas uses the owner's glass family look, shared with the sibling desktop apps: a deep dark canvas lit
by two soft radial gradients (green base tint top left, mint accent bottom right), frosted panels with
a hairline border (white at 13%), a soft shadow and a faint top sheen. The base tokens and the button,
icon button, tooltip and dialog styles are carried over unchanged so the apps feel like one set. The
direction is the owner's existing system, not researched from other dashboards. The layout follows
dense list-and-detail working tools: a scannable table of projects on the left and a tabbed detail
pane on the right.

## Tokens added for Atlas
- Status colours: `--ok` (#8fe0b8), `--warn` (#f0c46c), `--bad` (#ff9fb2), `--info` (#9cc7ff). Each is
  used as text on a 10-12% tint of itself, never as a solid fill, except the uncommitted badge (solid
  warn with dark text).
- `--mono`: Cascadia Mono, then Consolas, for paths, hashes, commands and diffs.
- Commit types: feat ok, fix bad, docs info, refactor and perf lilac, style pink, test, build and ci warn.

## Layout
- Top bar: brand, Projects or Activity switch, search (`/`), scan time, Reload, Settings.
- Projects: list panel (47%) and detail panel (53%). List rows are two lines: name, status and an
  attention dot above; category, stack, personal tags and description below. Fixed columns follow for
  Git state, a 12-week sparkline, plan progress and last activity. Below 1180 px the sparkline column
  goes. Below 960 px only the activity column stays.
- Detail: title row (name, status, path, pin, reload), an action row (one primary Run, then Folder,
  VS Code, Terminal, a quiet Remote, and personal tags at the end), then tabs. When the tabs do not
  fit they scroll sideways with no scrollbar: a 28 px fade marks the clipped edge, the mouse wheel
  scrolls the row and the selected tab is kept in view. Overview is stat
  cards, then two columns of cards: the story (goal, next steps, blockers, recent commits) and the
  tools (commands, builds, index entry).
- History, Docs, Commits and Changes use a split: a list (38%) and a reader.
- Activity: a full-width year calendar (53 week columns, 4 levels of the accent), then a project
  filter column and a feed grouped by day under sticky headings.

## Components
- Rows and list items: transparent, `--hover` on hover, `--accent-fill` with `--selected-line` when
  selected.
- Chips: 22 px, 7 px radius, tinted by meaning. Status chips are lowercase.
- Commands: a role label in a 92 px column, then each command as code with copy and, when it can run
  as written, run. The run label is accent-coloured.
- Diffs: a well with monospace 12 px lines, added lines on a green tint, removed lines on a red tint,
  hunk headers in info blue.
- Hover boxes: one styled popover for every `[data-tip]`, which allows line breaks.

## Accessibility
Every action is a button with a name; tabs use `role="tab"` with `aria-selected`. `/` focuses search,
arrow keys move through the project list, and Escape closes the settings dialog and clears search.
Reduced motion turns animations off, and reduced transparency makes panels solid.
