---
id: 2026-12-14-list-menus-columns
title: Radix menus and measured, reorderable list columns
date: 2026-12-14
kind: decision
summary: The project list's row, header and tag-filter menus use Radix primitives; columns reorder by pointer drag or menu and are dropped by priority from the list's measured width.
tags: [ui, list, menus, dependencies]
decided-by: agent
---

# Radix menus and measured, reorderable list columns

## Context
The owner asked for a right-click menu on projects, a Tags column, column reorder and show/hide, and
tag filtering, "with proper UI/UX". Atlas had no menu component; the list's columns were fixed in CSS
with media-query breakpoints.

## Decision
- Menus: `@radix-ui/react-context-menu` and `@radix-ui/react-dropdown-menu` (2.x, React 19 peer),
  unstyled and themed with Atlas's tokens. They provide focus management, typeahead, arrow keys,
  submenus, checkbox items and collision-aware placement.
- Column reorder: pointer events on header cells (press, move past 5 px, drop before or after the
  cell under the pointer), plus Move left/right in the header menu for the keyboard. Native HTML
  drag and drop was tried first and dropped: Tauri's webview handles drag and drop itself on
  Windows unless `dragDropEnabled` is off, which would also turn off its file-drop events. No drag
  library: a single horizontal row of four or five cells does not need one.
- Responsive columns: the list measures its own width and drops visible columns in a fixed priority
  order (12 weeks, Plan, Tags, Git, Active) instead of CSS breakpoints, since the column set is now
  user-defined.
- Tag filter: several tags (all must match) or Untagged; the old single `tag` filter is migrated.

## Alternatives considered
- Hand-built menus: every keyboard, focus and submenu behavior would need writing and testing.
- A drag-and-drop library (dnd-kit): more weight than one short header row needs.
- Keeping CSS breakpoints: they cannot know which columns the user chose or their order.

## Consequences
Two small runtime dependencies. Column layout lives in the settings `ui` object, normalized on read.
