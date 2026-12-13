---
id: 2026-12-13-read-conventions-git-cli
title: Read projects as they are, Git through the read-only CLI
date: 2026-12-13
kind: decision
summary: Projects are read through the template's existing documents, no project changes; Git via the git CLI with locks, hooks and external programs off; gix rejected.
tags: [git, conventions, read-only]
decided-by: agent
---

# Read projects as they are, Git through the read-only CLI

## Context
Every project already follows the template: an `AGENTS.md` with a `## Commands` section, `docs/PLAN.md`
with a milestone table and task checkboxes, `docs/HANDOFF.md` with front matter and labelled state
items, and `docs/history/INDEX.md`. The owner preferred not to change projects, templates or
instructions for Atlas.

## Decision
Atlas reads those documents as they are, with lenient parsers that yield less data, never an error,
when a project drifts. It changes nothing in any project. Git is read with the `git` executable using
read-only subcommands, with `--no-optional-locks`, `core.fsmonitor=false`, no external diff or text
conversion, no signature checks, inherited `GIT_*` variables cleared, a 15 s timeout and no console
window. Commands run only on a click, and only when they appear in the project's `AGENTS.md` or
package scripts.

## Alternatives considered
- gitoxide (`gix`) in process: no process start-up and no config-run programs, but status and diff
  can differ from what the owner sees in a terminal, and it is a large dependency. Rejected for now;
  measured scan time (about 0.45 s for 19 projects) does not call for it.
- A metadata file per project (tags, run commands) for Atlas: rejected; it would require changing
  every project and the templates. Personal pins and tags are kept in Atlas's own settings instead.

## Evidence
An independent architecture review asked for the Git hardening and for a check that `.git/index`
is not rewritten; `scripts/readonly-check.ps1` passed on the real workspace (18 repositories).

## Consequences
Command parsing is heuristic (bullets are free text); fragments are filtered by a list of known
programs and path forms, and the full bullet is always shown.
