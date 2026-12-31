# Design

Colors, sizes, corners, borders, motion and controls come from theme-kit (`src/theme-kit/ui`), set on the
Settings page. `src/design/tokens.css` holds the few values only Atlas has (`--app-*`), each with a light
value where it needs one; `src/design/app.css` holds the layout, all in the `app` layer. This file records
the decisions.

## Direction
Atlas uses the owner's glass family look, shared with the sibling desktop apps: a deep canvas lit by
theme-kit's page glow and frosted panels with a hairline border. Its first look, in `theme-kit.json`: dark, mint accent #5fd3a8, dark green background #1e3a30,
panel corners 17 px, field and button corners 10 px, panel and field borders 22%, buttons without a border.
The layout follows dense list-and-detail working tools: a scannable table of projects on the left and a
tabbed detail pane on the right.

## Tokens only Atlas has
- `--app-gap` (between panels and on every side of the window) and the heights of rows, tabs and the Appearance page's tools: from the kit's spacing
  or its `--ui-compact`, so all follow Density. An edge that must match another adds up the same steps.
- `--app-tone-1` to `-8`: projects in the activity view and app letters, by position (`tones.ts`).
- `--app-type-*`: commit types without a status color. The rest use theme-kit's: feat success, fix danger,
  docs info, test, build and ci warning.
- `--app-term-*`: the terminal, except its red, which is `--ui-danger`. It draws outside of CSS, so `sessions.ts`
  reads them again after every change of the look, with the scroll bar and the font (`--ui-font-mono` at `--ui-text-sm`, as in diffs),
  and keeps a program's own colors at 4.5:1 against the background.
- `--app-heat-*`, `--app-diff-*`: calendar levels and changed lines, mixed from the accent and status colors.

## Layout
- Top bar: brand, Apps, Projects, Activity and Appearance, search (`/`), scan time, Reload, Settings.
- Projects: list panel (47%) and detail panel (53%). List rows are two lines: name, status and an
  attention dot above; category, stack and description below (personal tags too, when the Tags column
  is not shown). Optional columns, which grow with the text size, follow, by default Git (128 px), Tags (120 px),
  12 weeks (72), Plan (74) and Active (76). The user hides, shows and reorders them; the list measures
  its width and drops visible columns that do not fit in the order 12 weeks, Plan, Tags, Git, Active.
  At 1920 px all fit, at 1400 px Git, Tags and Active, at 1000 px Active only.
- Filter row: a toggle bar of categories with an eye menu at the right end that hides or shows categories, then Attention, Status, Stack, a Tags dropdown (all-of tags,
  Untagged), Sort, and a Columns icon dropdown.
- Detail: title row (name, status, path, pin, reload), an action row (one primary Run, then Folder,
  VS Code, Terminal, a quiet Remote, and personal tags at the end), then tabs. When the tabs do not
  fit they scroll sideways with no scrollbar: a 28 px fade marks the clipped edge, the mouse wheel
  scrolls the row and the selected tab is kept in view. Overview is stat
  cards, then two columns of cards: the story (goal, next steps, blockers, recent commits) and the
  tools (commands, builds, index entry).
- History, Docs, Commits and Changes use a split: a list (38%) and a reader.
- Activity: a full-width year calendar (53 week columns, 4 levels of the accent), then a project
  filter column and a feed grouped by day under sticky headings.
- Window: no Windows title bar. Minimize, maximize and close sit at the right end of the top bar. When that is narrow (a small window, a high zoom,
  large text) it drops the scan time, then the words of the pages, then all words but keeps every button. The bar's
  empty parts (and the gap above it) move the window; a double click maximizes.
- Apps: icons only, in tiles grouped by category and sorted by name, so an icon never moves when
  its app starts. Below the name one line says the state: a filled dot for open or running, a ring for
  in the background, plus the word. A running app's tile is lightly filled and has a quit cross,
  terminal programs too, in its corner: a small muted mark without background
  or hover box. An open app that can go to the tray has a
  second mark for that, an arrow down to the right, below the cross; in the tray it
  points up to the left and restores the window, as a click on the icon does. The tile's hover box is laid out: for a terminal program its
  commands, one per line, in a dark well with the program in the accent color; what the app is; what
  quitting it stops; then a footer with the click's action in the accent color on the left and the age of
  its build or code on the right, in the warning color when the build is older than the code.
  Two sliders at the bottom right set the icon size (56 px by default) and the padding beside it (36 px); a tile is never narrower
  than 84 px, and names wrap to as many lines as they need.
- Settings: one centered column, the workspace folder and then theme-kit's Appearance panel. The folder is
  saved on Enter or on leaving the field.
- Appearance: the apps on the left, each a row with a checkbox, icon, name, Synced or Modified, and its
  preset; checked apps bring up one preset, Keep in sync and Apply above the list. On the right the chosen app's
  settings on that app's own page background, in its own colors, font, text size and density, while the rest keeps Atlas's look.
- Terminal: a panel below whichever page is open, with a tab per program. Its height is dragged or set
  with the arrow keys; a small window keeps a row of the page above it. The top bar's Terminal button,
  shown once something has run, hides and shows it and counts what is running. Web addresses underline
  under the pointer and open with Ctrl+click. Ctrl with plus, minus and 0 zooms Atlas from the terminal too, as no
  terminal has a code for them; Ctrl+_ goes to the shell.

## Components
- Panels are theme-kit's card (`card flush`). A box inside one (`.box`, `.stat`) is Atlas's own part, on the raised
  color, so that it shows on the panel; Atlas never restyles `.card` or sets a kit token for the whole app.
- Rows and list items: transparent, theme-kit's soft hover, the accent tint when selected; one rule for all.
- Tags (`src/app/Tags.tsx`, the list and the detail panel): 18 px pills in the list, 24 px in the
  detail panel, wrapping, without a #, then an always visible plus. The cross appears over the end of the hovered
  or focused tag, so nothing shifts. The plus turns into a tag being typed: the same pill in a
  stronger tint with a caret, growing with the text; never a box or a dark well.
  Enter or a comma adds it and starts the next, leaving keeps the text, Escape drops it, Backspace
  when empty removes the last tag. Suggestions show tags as pills, and an unknown name as "Create".
  Pattern grounded in Ant Design's dynamic tags and Mantine's TagsInput.
- List rows: the name is the row's button; clicks elsewhere on the row select it, except on the tags.
- Small labels are theme-kit badges: its gray fill, the text colored by meaning in one block of `app.css`. Status labels are lowercase.
- Commands: a role label in a 92 px column, then each command as code with copy and, when it can run
  as written, run. The run label is accent-coloured.
- Diffs: a well with monospace 12 px lines, added lines on the success tint, removed lines on the danger tint,
  hunk headers in the info color.
- Hover boxes: theme-kit's tooltip (`data-tooltip`). Only the Apps page's laid-out box is Atlas's own
  (`design/tips.ts`, `data-tip`), since the kit's shows text only.
- Menus: Radix context and dropdown menus on theme-kit's menu classes, for what the kit does not have:
  right click, submenus and several checks. Items have a 16 px icon slot, a label and a muted right hint
  (a command, a count, "no room"). Checkbox items show a check in the icon slot and stay open when toggled.
- Search field, dropdowns, toggle bars, sliders, toasts, inputs and buttons: theme-kit's, never the browser's own.
  Filters use `src/app/Select.tsx`, which adds the counts and marks a set filter.
- Focus: theme-kit's ring. A tag being typed shows only its caret.
- Row menu order: title, Open details; Run, Launch build; Open folder, VS Code, terminal, remote;
  Pin, Tags submenu (toggle known tags, New tag... opens the row's tag field), Filter by tag;
  Copy path. Items a project cannot do are left out, not disabled.
- Column headers: grab cursor, drag horizontally (pointer events) with a 2 px accent bar where the
  column will land; right-click for Move left/right, Hide, the column checklist and Reset.

## Accessibility
Every action is a button with a name; tabs use `role="tab"` with `aria-selected`. `/` focuses search,
arrow keys move through the project list, and Escape clears search.
Shift+F10 or the Menu key opens a focused row's menu; menus take arrow keys, typeahead and Escape,
and return focus to the row. Column order is also editable from the keyboard through the header and
Columns menus.
Animations, transparency and contrast follow Windows unless the Settings page says otherwise.
