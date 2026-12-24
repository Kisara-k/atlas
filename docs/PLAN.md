---
status: active
updated: 2026-12-14
---

# Plan

The current implementation plan: milestones and the tasks of the current milestone. Requirements are
in [SPEC.md](SPEC.md) and design in [ARCHITECTURE.md](ARCHITECTURE.md). Detailed plans for a milestone
go in [plans/](plans/README.md); finished ones move to `plans/archive/`. Completed work is recorded in
[HANDOFF.md](HANDOFF.md) and `history/`, not kept here.

## Milestones
| Id | Goal | Covers | Status | Detailed plan |
|---|---|---|---|---|
| M1 | Dashboard built end to end: scan, project views, activity, actions | R1-R16, N1-N4, AC1-AC10 | active | none (tasks below) |
| M2 | Project list: row menu, tags column, configurable columns, tag filter | R17-R19, AC11-AC13 | active | none (tasks below) |
| M3 | Apps page and built-in terminal | R22, R23, AC16-AC18 | done | none |

Status: `planned`, `active`, `done`. Each milestone leaves the repository working and demonstrable.

## Current milestone: M1
Built and tested; what remains needs a person looking at the real window.
- [ ] T1 Real-window check - needs: -; done when: in the release build at 1400 x 900 and 1000 x 700 the list shows every project and each tab of two projects (one Tauri app, one Python app) renders real content, copy and Folder work; verify: AC7, AC8 by hand
- [ ] T2 Load time in the window - needs: -; done when: the top bar shows the scan time under 1.5 s warm; verify: AC9 by hand
- [ ] T3 Run a command from the window - needs: -; done when: Run on a project opens Windows Terminal in its folder running the command; verify: by hand

## Milestone M2
Sequential (one list component, tightly coupled).
- [x] T4 Column model - needs: -; done when: `core/columns.ts` defines the columns, normalizes a stored layout and picks the columns that fit a width; the list renders from it with a Tags column; verify: AC11
- [x] T5 Tag filter - needs: -; done when: filters hold a tag list plus Untagged, old `tag` migrates, a Tags dropdown edits it, the row menu adds a tag to it; verify: AC12
- [x] T6 Menus - needs: T4; done when: row context menu (R17) and header menu (show/hide, move, reset) work by mouse and keyboard, header cells drag to reorder; verify: AC13
- [x] T7 Docs and build - needs: T4-T6; done when: DESIGN.md records the patterns, verify passes, release rebuilt
- [ ] T8 Real-window check of M2 - needs: T7; done when: in the release build, the row menu, column drag, Columns menu and tag filter work and the layout survives a restart; verify: AC13 by hand (the browser check covered all of it except the restart, since sample settings are not stored)

## Checkpoints
- C1 after T1-T3: tick AC7-AC9 in [SPEC.md](SPEC.md), mark M1 done, refresh [HANDOFF.md](HANDOFF.md).

## Ideas not planned
Owner's call before any of these is planned: a Fetch button per project (writes refs, so it breaks
the read-only rule unless the owner accepts that), a file watcher instead of reload on focus,
per-project notes kept in Atlas.

## Parallel work and ownership
Sequential, unless stated here: which tasks run in parallel, who executes each, owned and off-limits
paths, the interface frozen first, and the join point.

## Open questions
- None.
