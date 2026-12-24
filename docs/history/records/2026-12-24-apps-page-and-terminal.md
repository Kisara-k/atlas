---
id: 2026-12-24-apps-page-and-terminal
title: Apps page and a terminal inside Atlas
date: 2026-12-24
kind: decision
summary: Atlas opens, shows and quits the workspace's apps from an icon page and runs commands in its own terminal, replacing the earlier choice of external terminal windows only; running state is read from Windows, not remembered.
tags: [apps, terminal, processes, dependencies]
decided-by: owner
---

# Apps page and a terminal inside Atlas

## Context
The owner asked for a page in Atlas with only icons to open and close apps, instead of a separate dock,
and for terminal programs such as YouTube Memoir to run inside Atlas. The specification had ruled out an
embedded terminal and watching long-lived processes. How it works below is the agent's choice.

## Decision
- State comes from Windows: visible top-level windows and process paths, read every 1.5 s while the page
  is visible. An app counts as running whoever started it, and nothing can go stale.
- Quitting never uses force. Apps that stay in the notification area take `--quit` (Franziska, Engram,
  Envoy, Endroll's viewer) or `--exit` (Endroll's recorder); the list is `quit_steps` in
  `src-tauri/src/apps.rs`. Any other app is asked to close its window.
- The terminal is xterm.js over a ConPTY through `portable-pty`. Each program's processes are in a Windows
  job that ends with it and with Atlas, so no server is left behind unseen.
- Every Run in Atlas uses this terminal, except Atlas's own commands, since building Atlas closes it.
- The same allowlist as before applies: only commands a project lists can be started.

## Alternatives considered
- Remembering what Atlas started: wrong as soon as an app is started or closed elsewhere.
- Output in a plain text view without a pseudo console: less code, but no input, and programs buffer their
  output and drop colours.
- Letting programs outlive Atlas: they would run with no terminal to show them.

## Consequences
An app that stays in the tray and has no quit argument (Tray Timer) shows as running in the background
without a quit control until it gets one.
