---
id: 2026-12-24-one-store-per-app
title: One theme-kit store per app, and all of Atlas on theme-kit
date: 2026-12-24
kind: decision
summary: Atlas reads and writes each app's appearance folder itself, finds apps by theme-kit.json, and draws everything with theme-kit.
tags: [ui, theme-kit, architecture, dependencies]
decided-by: agent
related: [2026-12-24-appearance-page, 2026-12-14-list-menus-columns]
---

# One theme-kit store per app, and all of Atlas on theme-kit

## Context
The owner approved moving the apps to theme-kit as a whole: "Then take these into the library and make the
changes in the other applications as well." (2026-12-24). The choices below were not put to them.

## Decision
- Atlas reads and writes the same files as the app, with the kit's `Store`, and watches them. An open app
  notices the change itself, so it need not run, listen or be asked.
- An app is found by the `theme-kit.json` in its project root. The page names an app by its id, never by a
  path, and the back end takes only ids it found. Of two projects with one id the first counts.
- The chosen app's settings are drawn in that app's look, the rest of the page in Atlas's.
- Debug builds and `ATLAS_CONFIG_DIR` keep every appearance file apart from the real ones.
- The window's own theme always follows Windows. Forcing it would also change what "System" shows for the
  other apps' previews.
- Radix stays for right-click menus, submenus and menus with several checks, and Atlas's laid-out hover box
  for app tiles: theme-kit has neither.
- Selecting several apps and applying one preset asks nothing first; each app can be set back by its preset.

## Alternatives considered
- Asking each app over a local interface: works only while it runs, and every app would need one.
- Editing the files in Atlas without the kit: a second implementation of its rules.

## Consequences
- Open risk, not accepted by the owner: Atlas and an app write the same file, so their theme-kit versions must
  stay compatible.
- Open risk, not accepted by the owner: applying a preset to an app without one replaces the settings made there
  by hand, with no undo.
- Merely listing an app that never ran makes theme-kit create its empty settings folder.
- Panels are a little less green than before: theme-kit limits how strongly the background color tints them.
