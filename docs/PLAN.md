---
status: active
updated: 2026-12-13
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

Status: `planned`, `active`, `done`. Each milestone leaves the repository working and demonstrable.

## Current milestone: M1
Built and tested; what remains needs a person looking at the real window.
- [ ] T1 Real-window check - needs: -; done when: in the release build at 1400 x 900 and 1000 x 700 the list shows every project and each tab of two projects (one Tauri app, one Python app) renders real content, copy and Folder work; verify: AC7, AC8 by hand
- [ ] T2 Load time in the window - needs: -; done when: the top bar shows the scan time under 1.5 s warm; verify: AC9 by hand
- [ ] T3 Run a command from the window - needs: -; done when: Run on a project opens Windows Terminal in its folder running the command; verify: by hand

## Checkpoints
- C1 after T1-T3: tick AC7-AC9 in [SPEC.md](SPEC.md), mark M1 done, refresh [HANDOFF.md](HANDOFF.md).

## Ideas not planned
Owner's call before any of these is planned: a Fetch button per project (writes refs, so it breaks
the read-only rule unless the owner accepts that), a file watcher instead of reload on focus, an
embedded terminal, per-project notes kept in Atlas.

## Parallel work and ownership
Sequential, unless stated here: which tasks run in parallel, who executes each, owned and off-limits
paths, the interface frozen first, and the join point.

## Open questions
- None.
