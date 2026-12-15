---
id: 2026-12-13-tauri-react-stack
title: Tauri 2 with React and a Rust back end
date: 2026-12-13
kind: decision
summary: Atlas is a Tauri 2 window with a React and TypeScript front end and a Rust back end that does all reading, matching the sibling apps.
tags: [stack, tauri, react, rust]
decided-by: owner
owner-words: "Create an application specifically for viewing and managing the different projects under this agentic folder. ... Prefer a Tauri application for this." (2026-12-13)
---

# Tauri 2 with React and a Rust back end

## Context
The owner asked for a desktop application to view and manage the Agentic workspace's projects and
preferred Tauri. Four sibling apps (chronicle, engram, mailroom, franziska-studio) already use Tauri 2,
React, TypeScript and Rust with pnpm, Vite and Vitest.

## Decision
Tauri 2 (scaffolded with create-tauri-app 4.7.5, Tauri CLI 2.13), React 19, TypeScript, Vite 8,
zustand for state, react-markdown with remark-gfm for documents, lucide icons. The Rust back end does
all file and Git reading and exposes a small set of commands; the front end renders, filters and sorts.
Visual tokens and base controls come from the sibling apps' glass look.

## Alternatives considered
- Electron: larger runtime; nothing in the workspace uses it.
- A web dashboard served locally: needs a running server and cannot start programs on a click.
- A terminal dashboard (like git-scope or gitpane): cannot render documents and diffs well.

## Consequences
The same commands, tooling and verification as the sibling apps (`pnpm verify`). WebView2 is required.
