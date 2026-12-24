---
id: 2026-12-24-library-values-unchanged
title: The shared library's values, unchanged
date: 2026-12-24
kind: decision
summary: "Atlas sets no theme-kit token for the whole app and restyles no kit class; its own page glow and tinted badges are gone."
tags: [ui, theme-kit]
decided-by: owner
owner-words: "Keep the library as is and consistently apply it to all applications." (2026-12-24)
related: [2026-12-24-one-store-per-app, 2026-12-24-colors-with-a-meaning]
---

# The shared library's values, unchanged

## Context
Atlas still had a page glow and badge fills of its own, so it looked different from the other apps.

## Decision
The owner decided the rule. Which parts of Atlas it covers is the agent's reading.

| What | Before | Now | Why |
|---|---|---|---|
| Page glow | `--ui-page-glow` set for the whole app | The kit's | Same page in every app |
| Badges with a meaning | A pale fill in their color | The kit's gray fill, colored text | The kit's badge |
| Boxes inside a panel | The kit's `.card`, restyled | `.box`, Atlas's own; looks the same | `.card` keeps the kit's look |
| Activity heading | 15 px | 13 px, the kit's card title | The kit's card head |

## Alternatives considered
- The kit's card for the boxes too: its fill is the panel's, so with Panels border at 0 a box would vanish.

## Consequences
- Kept, because the kit has no such state: the look of a button that is on or whose menu is open, and of a
  highlighted Radix menu item. All use the kit's tokens.
