---
id: 2026-12-24-appearance-page
title: Atlas gets a Settings page and sets the look of every app
date: 2026-12-24
kind: decision
summary: The gear opens a Settings page, and a fourth tab sets preset and look of every app on theme-kit, so Atlas now writes their appearance files.
tags: [ui, settings, theme-kit]
decided-by: owner
owner-words: "the Atlas application itself has a settings page for its own settings, but alongside the 3 tabs which shows apps, projects, activity, add another tab which controls like these UI settings for each app detected by the Atlas and using the theme kit. So we can assign profiles and do settings, etc. for each app directly through Atlas without having to go through the app." (2026-12-24)
related: [2026-12-24-one-store-per-app, 2026-12-13-read-conventions-git-cli]
---

# Atlas gets a Settings page and sets the look of every app

## Context
Atlas was dark only, with one settings dialog, and wrote nothing but its own settings file. The owner's apps
are moving to theme-kit, which keeps each app's look in `%APPDATA%\<app>` and presets in one shared folder.

## Decision
- The gear opens a Settings page: the workspace folder and Atlas's own look.
- A fourth tab, Appearance, sets the preset and all appearance settings of every app that uses theme-kit.

How both are built is the agent's choice: 2026-12-24-one-store-per-app.

## Alternatives considered
- Opening each app's own settings from Atlas: the owner wants not to go through the app.

## Consequences
- Atlas writes the appearance files of other apps and the shared presets. Projects are still never written.
