---
id: 2026-12-24-terminal-tabs-stay-open
title: Terminal tabs are PowerShells that stay open
date: 2026-12-24
kind: decision
summary: A command runs in an interactive PowerShell that keeps its prompt afterwards; OSC 133 marks from the prompt tell Atlas when a command starts and ends, and Stop ends the command but not the shell.
tags: [terminal, processes, dependencies]
decided-by: owner
---

# Terminal tabs are PowerShells that stay open

## Context
The owner asked for Ctrl+click on links in the terminal and for it to be "like a normal PowerShell
wrapper". Until now PowerShell ended with the command, so nothing could be typed afterwards. How it works
below is the agent's choice.

## Decision
- PowerShell runs with `-NoExit`. The end of the shell no longer says that a program ended, so the prompt
  prints OSC 133 marks, as terminals with shell integration do. The user's own prompt is called inside it.
- Stop sends Ctrl+C. When the prompt is back, or after 5 s, everything in the tab's job but the shell is
  ended, so no server is left behind.
- Run again starts a fresh shell, so an earlier `cd` or variable does not change what runs.
- Links use `@xterm/addon-web-links`; only http and https addresses open.

## Alternatives considered
- Asking Windows whether the shell has child processes: polling, and blind to cmdlets and exit codes.
- Typing the command into a plain shell: it would depend on what was typed there before.

## Consequences
- Open risk: the page can now have any command run, because a shell takes whatever is written to it. The
  list of allowed commands still limits what Run starts, but no longer what a session can do. The page
  loads only Atlas's own scripts (content security policy).
- Open risk: the page may read the clipboard without asking, which pasting with a right click needs.
- Text pasted with several lines runs line by line, as in PowerShell's own window.
