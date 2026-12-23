# atlas

Desktop dashboard for the Agentic workspace: every project's status, plan, handoff, history, git activity, builds and commands in one place.

<!-- Maintainer notes (block comments are not loaded into Claude's context):
     - Always-loaded core budget: 500 estimated tokens (this file, its imports, unconditional
       .claude/rules files). Without a checker, keep this file under about 1,400 characters.
     - Only facts that matter for nearly every task belong here. Path-specific constraints go in
       .claude/rules/<topic>.md with `paths:` frontmatter, procedures in skills, knowledge in docs/.
     - When the first conditional rule exists, add this bullet under "Read on demand":
       - Path-scoped constraints: `.claude/rules/*.md` (each file's `paths:` frontmatter says where it applies). Read the matching file before editing those paths.
     -->

## Commands
From the repository root; each must work on a clean checkout.
- Install: `pnpm install`
- Run: `pnpm app:dev`; sample data in a browser: `pnpm dev`
- Build: `pnpm app:build` (refresh `Atlas.lnk`), whenever needed; if Atlas is running, close it yourself first, even if you did not start it; Start menu entry "Project Atlas": `powershell -NoProfile -File scripts/install-start-menu.ps1`
- Format: `pnpm format`, `cargo fmt --manifest-path src-tauri/Cargo.toml`
- Verify (lint, tests): `pnpm verify`; read-only check: `powershell -NoProfile -File scripts/readonly-check.ps1`

## Rules
- Atlas never writes to projects: Git only through `src-tauri/src/git.rs`, read-only subcommands.
- Requirements and acceptance criteria only in `docs/SPEC.md`, design only in `docs/ARCHITECTURE.md`; link, don't restate.
- Meaningful change: follow `docs/DEVELOPMENT.md`. Over 3 substantive files: plan first.
- Done means the check ran; report command and result. Label claims verified, reported, proposed or unknown.
- Commit locally without asking. With a remote, push finished, verified work (ordinary pushes only); force, delete or mirror pushes need approval.
- Record decisions and failed approaches in `docs/history/`. Update `docs/HANDOFF.md` before stopping or clearing context; on resuming, read it and confirm `git status`.

## Read on demand
- `docs/README.md` maps every document, including the plan. UI changes: `docs/UI-CONVENTIONS.md`.
