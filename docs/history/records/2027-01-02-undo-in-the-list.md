---
id: 2027-01-02-undo-in-the-list
title: Undo for tags, names and columns
date: 2027-01-02
kind: decision
summary: "Removing a tag, renaming a project and resetting the columns show a notification with Undo; toggles do not."
tags: [ui, theme-kit]
decided-by: agent
related: []
---

# Undo for tags, names and columns

## Context
The owner asked for Undo in every app wherever it is reasonable and not confusing. Which actions get it is the agent's choice.

## Decision

| Action | Before | Now | Why |
|---|---|---|---|
| Remove a tag | Nothing shown | "Tag "mail" removed", Undo | The last use of a tag also takes it off the list of tags |
| Rename a project or reset its name | Nothing shown | "Renamed to ...", "Name reset", Undo | The name before is lost otherwise |
| Reset columns | Nothing shown | "Columns reset", Undo | The order chosen is lost otherwise |
| Saving one of these fails | Nothing shown | The reason | A change that quietly went back looked like a fault |

- Pins, hidden apps, categories and filters have none: the same button takes them back.
- Closing a terminal has none: a stopped program cannot be continued.

## Consequences
- Undoing a rename is refused when the project was renamed again since; a removed tag comes back beside tags added since.
