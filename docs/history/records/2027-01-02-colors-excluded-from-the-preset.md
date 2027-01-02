---
id: 2027-01-02-colors-excluded-from-the-preset
title: Accent and background color can be excluded from the preset
date: 2027-01-02
kind: decision
summary: A pilot in Atlas's copy of theme-kit keeps chosen colors out of preset and sync; it moves into theme-kit once the owner approves it.
tags: [ui, theme-kit, presets]
decided-by: owner
owner-words: "add some setting in front of accent color and background color that when set, they are excluded from the theme. So you can sync the theme with preset, but if you put these settings on in accent color and background color, those aren't synchronized with or updated to the preset. Implement this in Atlas as a pilot, and if I approve, you can move it over to the theme kit and apply it to applications that use the theme kit." (2027-01-02)
related: [2026-12-24-one-store-per-app]
---

# Accent and background color can be excluded from the preset

## Context
Sync shares every setting, so synced apps could not differ in color only.

## Decision
The owner: a setting per color that keeps it out of the preset, in Atlas first.

The agent, not reviewed by the owner:
- "Exclude from preset" is a checkbox behind each color, stored as `own_colors` in the app's `appearance.toml`.
- An excluded color is left alone by applying, syncing, discarding and "Update preset", and does not count
  as modified. Saving a new preset still stores it, as a preset has every setting.
- Following again while synced takes the preset's color at once, with Undo.
- Shown for Atlas only. Another app runs an older kit: synced, it would overwrite the color and the preset.

## Alternatives considered
- Code outside the vendored copy: applying and syncing happen inside the kit's store.

## Consequences
- Atlas's copy differs from theme-kit 5.16.0, so `update-library` refuses it until the change is in the library.
- Moving it there also needs the Python store, the shared vectors, the appearance schema and the kit's
  README; then the `ownColors` property goes and every app gets the checkbox with its new kit.
