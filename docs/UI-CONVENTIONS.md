# UI conventions

Rules for UI work in every app of the workspace. This app's own look (tokens, layout, components)
belongs in its `DESIGN.md`, not here. A project without a user interface may delete this file.

<!-- Maintainer notes (block comments are not loaded into Claude's context):
     - Source of truth is the template copy. Change a rule there, commit, then sync projects; a project
       that finds a new rule changes its own copy and the template's in the same way.
     - Not loaded automatically and not counted in the instruction budget. Keep it short anyway:
       about one screen (under 2,500 characters), only rules that hold for every app. -->

## Familiar over invented
- Use the names, icons, controls, gestures and shortcuts people already know from the platform and
  well-known apps, following established HCI practice (consistency with standards, recognition over
  recall). Invent a term, symbol or interaction only when no established one fits, and record why in
  `DESIGN.md`.
- An icon stands for one action everywhere in the app, and no action borrows another's icon.
- Icon-only buttons have a tooltip and an accessible name that say the action.
- No standards or guideline notes (such as contrast ratios) and no implementation notes (such as
  "this app") on screen; those reasons go in the docs.
- A style reference the owner supplies, such as one of their own apps, is followed as given,
  including its subtle borders and accent edges.

## Undo
- A notification about something the user did has an Undo button for as long as it is shown. Undo puts
  back everything the action changed. Leave it out only when nothing can be put back, such as for
  copied text or a started program. With theme-kit: `toast(text, 'success', { undo })`.

## Settings
- Entry point: a gear icon labelled Settings (not sliders or another symbol).
- Colours are picked from swatches, not named options. A continuous quantity usually gets a slider
  with an editable value, not a few named steps.
