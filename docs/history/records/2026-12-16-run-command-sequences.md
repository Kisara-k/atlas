---
id: 2026-12-16-run-command-sequences
title: Run starts every step of a "then" sequence
date: 2026-12-16
kind: decision
summary: A command group written as "`a`, then `b`" (or "and") is a sequence; Run executes its steps in order in one terminal and stops at the first failure, instead of starting only the first command.
tags: [commands, run, parser]
decided-by: agent
---

# Run starts every step of a "then" sequence

## Context
The owner noticed that Run on youtube-memoir only built the front end. Its `AGENTS.md` says
"Run: `npm --prefix frontend run build`, then `uv run youtube-memoir serve`". The parser already kept
both commands in one Run group, but the Run button and the row menu took the first runnable command,
so the server never started. spotify-memoir has the same shape.

## Decision
- The parser marks a group `sequence` when every command in it follows the previous one with only
  "then", "and then" or "and" between them (commas, "or", or a flag span in between do not count).
- `run_command` takes an ordered list, checks every entry against the allowlist and runs them in
  one terminal: each step starts only if the previous one succeeded (`$?` and `$LASTEXITCODE`, so
  cmdlets, `.ps1` shims such as `npm.ps1` and programs all count); otherwise it prints which step
  failed. Checked in Windows PowerShell 5.1 with a failing program, `.cmd` and `.ps1`.
- Run (header and row menu) uses all steps of a sequence, else the first runnable command as before.
  The overview shows "then" between steps, keeps a per-step Run and puts a compact "Run all" under the group label.

## Alternatives considered
- Run the last command (the server): skips the build, so a fresh checkout serves a missing or stale
  front end.
- Treat every multi-command group as steps: "`pnpm dev` or `pnpm tauri dev`" and example lists
  would run things that were never meant to run together.

## Consequences
Projects decide by wording: "then"/"and" means steps. A comma list stays a list of separate commands.
