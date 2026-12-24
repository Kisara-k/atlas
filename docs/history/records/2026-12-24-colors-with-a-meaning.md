---
id: 2026-12-24-colors-with-a-meaning
title: Errors, warnings, success and information take their color from theme-kit
date: 2026-12-24
kind: decision
summary: Status colors are theme-kit 5.0.0 tokens everywhere, the terminal's red and the close button included; colors that only tell things apart stay Atlas's.
tags: [ui, theme-kit, colors]
decided-by: agent
related: [2026-12-24-one-store-per-app, 2026-12-24-apps-page-and-terminal]
---

# Errors, warnings, success and information take their color from theme-kit

## Context
The owner on fixed reds and yellows (2026-12-24): "those should be unified and editable. Don't call it red.
Instead, call it like what it's used for. ... if I think that okay, I don't really like red, I should be able to
tell you to just change the value in the that one CSS, and it's you no longer see that red thing anywhere."
theme-kit 5.0.0 holds those four colors as `--ui-danger`, `--ui-warning`, `--ui-success` and `--ui-info`.
Which color counts as which was the agent's choice.

## Decision
| What | Before | Now | Why |
|---|---|---|---|
| Badges, dots, diffs, errors | `--t-danger` and the like | `--ui-danger` and the like | Renamed by the kit |
| Close button | A red of its own | `--ui-danger-fill` | One value for all apps |
| Terminal's red and bright red | A pink and xterm's own red | `--ui-danger` | Programs write errors in both |
| Terminal follows the look | Watches the page's elements | The kit's appearance snapshot | `applied` changes once the new look is on the page |
| Terminal's other colors, commit types core and style, project tones | Atlas's | Atlas's | They tell things apart |

## Alternatives considered
- Mapping the terminal's green and yellow too: programs use them for paths, prompts and syntax as much as for
  a state, so they stay the terminal's palette.

## Consequences
- A program that writes red for something other than an error shows the danger color too.
- Other apps' looks are drawn from their files by Atlas's copy of the kit, so in the Appearance tab an app that
  still has theme-kit 4 already shows the new status colors.
