---
id: 2026-12-27-density-text-zoom
title: Density, text size and zoom in Atlas
date: 2026-12-27
kind: decision
summary: "Spacing, titles and fonts come from theme-kit 5.2.0, the terminal follows them, zoom keys work in it too, and a narrow top bar gives up words before buttons."
tags: [ui, theme-kit, terminal]
decided-by: agent
related: [2026-12-24-library-values-unchanged, 2026-12-24-one-store-per-app]
---

# Density, text size and zoom in Atlas

## Context
The owner asked for density, font, text size and zoom in every app on theme-kit, in the cleanest way the agent finds.
What follows are the agent's choices for Atlas.

## Decision

| What | Before | Now | Why |
|---|---|---|---|
| Space between and around panels | 14 px | 12 px (`--ui-space-lg`), 9 compact | Nearest step of the kit's scale |
| Other raw spacing | 5, 18, 20 px | Nearest step, or the sum of the steps it lines up with | Follows Density, edges stay equal |
| Rows, tabs, tools of the Appearance page | 52, 48, 36, 50 px | The same, 6 to 8 px lower when compact | Density |
| Project title | 20 px bold | The kit's page title, 22 px semibold | One title style in all apps |
| Settings titles, empty pages | 17 and 15 px | The kit's section title, 17 px | The same |
| Labels of app groups and task groups | 12 px | The kit's group title, 11 px | The same |
| Terminal text | 12.5 px, own font list | `--ui-text-sm` (12 px) and `--ui-font-mono` | Same as diffs; follows Text size |
| List columns and label columns | Fixed px | Grow with the text | Nothing is cut at 130% |
| Room for list columns | Constants repeated from the CSS | Measured on the list's header | One source |
| Narrow top bar | Pushed the close button out of the window | Scan time, then words go; every button stays | At 150% the normal window is that narrow |

- Zoom keys in the terminal zoom Atlas: xterm sends nothing for Ctrl with plus, minus or 0. It does for Ctrl+_, which
  the kit would read as minus, and xterm keeps that key for the shell.
- Atlas offers another app's Zoom only when that app's `theme-kit.json` has `"zoom": true`.

## Alternatives considered
- A larger minimum window at a higher zoom: it would resize the owner's window when a setting changes.
- A terminal font size of its own: a second text setting for one panel.

## Consequences
- Drawings (sparkline, calendar), icons and marks under 24 px keep their px sizes.
- At 150% and the smallest window the detail panel is about 220 px wide: usable, but cramped.
