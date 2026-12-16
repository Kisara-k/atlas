//! Parsers for the workspace's project documents. All functions take text and are lenient:
//! a document that does not follow the template yields less data, never an error.

use std::fs;
use std::path::Path;

use crate::markdown::{self, code_spans, front_matter, inline_list, normalize, plain, sections, tables};
use crate::model::{
    CommandGroup, CommandLine, Commands, DocRef, Handoff, HistoryEntry, Milestone, Plan, Script, StateItem,
    Task,
};

/// Reads a text file, normalized; `None` when missing or unreadable.
pub fn read_text(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    Some(normalize(&String::from_utf8_lossy(&bytes)))
}

// ---------------------------------------------------------------- commands

/// Classifies a command label into a role used for quick actions.
pub fn role_of(label: &str) -> &'static str {
    let l = label.to_lowercase();
    let first = l.split(|c: char| !c.is_alphanumeric()).find(|w| !w.is_empty()).unwrap_or("");
    match first {
        "install" | "setup" | "bootstrap" => "install",
        "run" | "start" | "dev" | "serve" => "run",
        "build" | "release" | "package" => "build",
        "test" | "tests" => "test",
        "verify" => "verify",
        "check" | "checks" if l.trim() == first => "verify",
        "lint" | "format" | "fmt" | "typecheck" => "lint",
        _ => {
            if l.contains("verify") {
                "verify"
            } else if l.contains("build") {
                "build"
            } else if l.contains("test") {
                "test"
            } else if l.contains("lint") || l.contains("format") {
                "lint"
            } else {
                "other"
            }
        }
    }
}

const PROGRAMS: &[&str] = &[
    "pnpm",
    "npm",
    "npx",
    "yarn",
    "bun",
    "deno",
    "node",
    "cargo",
    "rustup",
    "uv",
    "uvx",
    "python",
    "py",
    "pip",
    "pytest",
    "ruff",
    "git",
    "gh",
    "powershell",
    "pwsh",
    "cmd",
    "go",
    "dotnet",
    "gradle",
    "adb",
    "java",
    "make",
    "cmake",
    "docker",
    "code",
    "tauri",
    "claude",
    "winget",
    "scoop",
];

/// True for a code span that is a runnable command rather than a flag, a path, an environment
/// variable or a fragment such as a subcommand name.
pub fn is_command(span: &str) -> bool {
    let s = span.trim();
    let first = s.split_whitespace().next().unwrap_or("");
    if first.is_empty() || first.starts_with('-') || first.starts_with(':') || first.ends_with('/') {
        return false;
    }
    let lower = first.to_lowercase();
    let program = lower.trim_end_matches(".exe").trim_end_matches(".cmd");
    let script = [".ps1", ".py", ".exe", ".bat", ".cmd", ".sh"].iter().any(|e| lower.ends_with(e));
    let path_like =
        lower.starts_with("./") || lower.starts_with(".\\") || lower.contains('/') || lower.contains('\\');
    PROGRAMS.contains(&program) || script || (path_like && !lower.ends_with('/'))
}

/// Splits a bullet into segments on `;` and `. ` outside code spans.
fn segments(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_code = false;
    let mut depth = 0i32;
    let chars: Vec<char> = text.chars().collect();
    for (i, &ch) in chars.iter().enumerate() {
        match ch {
            '`' => in_code = !in_code,
            '(' if !in_code => depth += 1,
            ')' if !in_code => depth -= 1,
            _ => {}
        }
        let split = !in_code
            && depth <= 0
            && (ch == ';' || (ch == '.' && chars.get(i + 1).is_some_and(|c| *c == ' ')));
        if split {
            out.push(std::mem::take(&mut cur));
        } else {
            cur.push(ch);
        }
    }
    out.push(cur);
    out.into_iter().filter(|s| !s.trim().is_empty()).collect()
}

/// True for the words between two steps of one action: "then", "and then" or "and".
fn is_step_joiner(text: &str) -> bool {
    let t = text.trim_matches(|c: char| c == ',' || c.is_whitespace()).to_lowercase();
    matches!(t.as_str(), "then" | "and then" | "and")
}

/// True when every command span in `seg` follows the previous one with only a step joiner
/// between them; text after the last command (notes, flags) does not matter.
fn steps_joined(seg: &str) -> bool {
    // Text since the last command span; `None` before the first one.
    let mut gap: Option<String> = None;
    let mut clean = true;
    for (i, part) in seg.split('`').enumerate() {
        if i % 2 == 0 {
            if let Some(g) = gap.as_mut() {
                g.push_str(part);
            }
        } else if is_command(part) {
            if let Some(g) = gap.take()
                && (!clean || !is_step_joiner(&g))
            {
                return false;
            }
            gap = Some(String::new());
            clean = true;
        } else if gap.is_some() {
            clean = false;
        }
    }
    true
}

/// Parses one command bullet into labelled groups.
pub fn parse_command_bullet(text: &str) -> Vec<CommandGroup> {
    let mut groups: Vec<CommandGroup> = Vec::new();
    for seg in segments(text) {
        let first_tick = seg.find('`').unwrap_or(seg.len());
        let head = &seg[..first_tick];
        let label = match head.find(':') {
            Some(colon) => head[..colon].trim(),
            None => head.trim(),
        };
        let label = label.trim_matches(|c: char| c == ',' || c == '-' || c.is_whitespace());
        let label = plain(label);
        let cmds: Vec<String> =
            code_spans(&seg).into_iter().filter(|c| is_command(c)).map(|c| c.trim().to_string()).collect();
        let short = label.split_whitespace().count() <= 6 && !label.is_empty();
        if short && !label.eq_ignore_ascii_case("then") && !label.eq_ignore_ascii_case("and") {
            if cmds.is_empty() && groups.is_empty() {
                // A label with no command (e.g. "Lint/format: n/a") is kept as an empty group.
                groups.push(CommandGroup {
                    role: role_of(&label).into(),
                    label,
                    commands: vec![],
                    sequence: false,
                });
            } else if cmds.is_empty() {
                continue;
            } else {
                let sequence = cmds.len() > 1 && steps_joined(&seg);
                groups.push(CommandGroup { role: role_of(&label).into(), label, commands: cmds, sequence });
            }
        } else if let Some(last) = groups.last_mut() {
            if !cmds.is_empty() {
                // "`a`; then `b`" continues a sequence; any other text makes the group a plain list.
                let joined = is_step_joiner(head) && steps_joined(&seg);
                last.sequence = (last.sequence || last.commands.len() <= 1) && joined;
                last.commands.extend(cmds);
            }
        } else if !cmds.is_empty() {
            let sequence = cmds.len() > 1 && steps_joined(&seg);
            groups.push(CommandGroup {
                label: String::new(),
                role: "other".into(),
                commands: cmds,
                sequence,
            });
        }
    }
    groups
}

/// Parses the `## Commands` section of an `AGENTS.md`.
pub fn parse_commands(agents: &str) -> Option<Commands> {
    let (_, body) = front_matter(agents);
    let body = markdown::strip_comments(body);
    let secs = sections(&body);
    let sec = markdown::section(&secs, "commands")?;
    let mut out = Commands::default();
    let mut bullets: Vec<String> = Vec::new();
    for line in sec.body.lines() {
        let t = line.trim_end();
        if let Some(rest) = t.trim_start().strip_prefix("- ") {
            if t.starts_with("- ") || t.starts_with("* ") {
                bullets.push(rest.to_string());
                continue;
            }
            // Indented bullet: continuation of the previous one.
            match bullets.last_mut() {
                Some(last) => {
                    last.push(' ');
                    last.push_str(rest);
                }
                None => bullets.push(rest.to_string()),
            }
        } else if t.starts_with("  ") && !bullets.is_empty() {
            let last = bullets.last_mut().unwrap();
            last.push(' ');
            last.push_str(t.trim());
        } else if !t.trim().is_empty() {
            out.notes.push(t.trim().to_string());
        }
    }
    for b in bullets {
        let groups = parse_command_bullet(&b);
        out.lines.push(CommandLine { text: b, groups });
    }
    Some(out)
}

/// Picks one group per role (install, run, build, test, verify) for the summary.
pub fn primary_commands(commands: &Commands) -> Vec<CommandGroup> {
    let mut out: Vec<CommandGroup> = Vec::new();
    for role in ["install", "run", "build", "test", "verify"] {
        let found = commands
            .lines
            .iter()
            .flat_map(|l| l.groups.iter())
            .find(|g| g.role == role && !g.commands.is_empty() && !g.commands[0].contains("TODO(init)"));
        if let Some(g) = found {
            out.push(g.clone());
        }
    }
    out
}

// ---------------------------------------------------------------- handoff

fn state_status(label: &str) -> &'static str {
    let l = label.to_lowercase();
    let first = l.split(|c: char| !c.is_alphanumeric()).find(|w| !w.is_empty()).unwrap_or("");
    match first {
        "verified" => "verified",
        "unverified" | "untested" | "not" => "unverified",
        "reported" => "reported",
        "proposed" => "proposed",
        "unknown" => "unknown",
        _ => "other",
    }
}

/// Splits a Markdown list into top-level items, joining continuation lines.
pub fn list_items(body: &str) -> Vec<String> {
    let mut items: Vec<String> = Vec::new();
    for line in body.lines() {
        if let Some(rest) = line.strip_prefix("- ").or_else(|| line.strip_prefix("* ")) {
            items.push(rest.trim().to_string());
        } else if (line.starts_with(' ') || line.starts_with('\t'))
            && !line.trim().is_empty()
            && let Some(last) = items.last_mut()
        {
            last.push('\n');
            last.push_str(line.trim_end());
        }
    }
    items
}

pub fn parse_handoff(text: &str) -> Handoff {
    let (fm, body) = front_matter(text);
    let body = markdown::strip_comments(body);
    let mut secs = sections(&body);
    // Drop the template's preamble (title and fixed explanation).
    secs.retain(|s| !s.title.is_empty());
    let mut state = Vec::new();
    if let Some(sec) = markdown::section(&secs, "state") {
        for item in list_items(&sec.body) {
            if let Some(rest) = item.strip_prefix('[')
                && let Some(end) = rest.find(']')
            {
                let label = rest[..end].to_string();
                let text = rest[end + 1..].trim().to_string();
                state.push(StateItem { status: state_status(&label).into(), label, text });
                continue;
            }
            state.push(StateItem { status: "other".into(), label: String::new(), text: item });
        }
    }
    Handoff {
        updated: fm.get("updated").cloned().filter(|s| !s.is_empty()),
        branch: fm.get("branch").cloned().filter(|s| !s.is_empty()),
        sections: secs,
        state,
    }
}

// ---------------------------------------------------------------- plan

/// Parses `- [ ] T1 Title - needs: ...` lines in a document.
pub fn parse_tasks(text: &str, source: &str) -> Vec<Task> {
    let mut out = Vec::new();
    let mut heading = String::new();
    let mut fenced = false;
    for line in text.lines() {
        let t = line.trim_start();
        if t.starts_with("```") {
            fenced = !fenced;
        }
        if fenced {
            continue;
        }
        if t.starts_with('#') {
            heading = t.trim_start_matches('#').trim().to_string();
            continue;
        }
        let rest = t.strip_prefix("- ").or_else(|| t.strip_prefix("* "));
        let Some(rest) = rest else { continue };
        let (done, rest) = if let Some(r) = rest.strip_prefix("[ ] ") {
            (false, r)
        } else if let Some(r) = rest.strip_prefix("[x] ").or_else(|| rest.strip_prefix("[X] ")) {
            (true, r)
        } else {
            continue;
        };
        if rest.contains("TODO(init)") {
            continue;
        }
        let mut words = rest.splitn(2, ' ');
        let first = words.next().unwrap_or("");
        let looks_id = first.len() <= 8
            && first.chars().next().is_some_and(|c| c.is_ascii_uppercase())
            && first.chars().any(|c| c.is_ascii_digit())
            && first.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-');
        let (id, rest) =
            if looks_id { (Some(first.to_string()), words.next().unwrap_or("")) } else { (None, rest) };
        let (title, detail) = match rest.find(" - ") {
            Some(i) => (rest[..i].trim().to_string(), rest[i + 3..].trim().to_string()),
            None => (rest.trim().to_string(), String::new()),
        };
        out.push(Task { id, title, detail, done, section: heading.clone(), source: source.into() });
    }
    out
}

/// Parses `docs/PLAN.md`. `read_linked` loads a detailed plan linked from an active milestone,
/// given its path relative to `docs/`.
pub fn parse_plan(text: &str, read_linked: impl Fn(&str) -> Option<String>) -> Plan {
    let (fm, body) = front_matter(text);
    let body = markdown::strip_comments(body);
    let mut secs = sections(&body);
    secs.retain(|s| !s.title.is_empty());
    let mut milestones = Vec::new();
    if let Some(sec) = markdown::section(&secs, "milestones")
        && let Some(table) = tables(&sec.body).into_iter().next()
    {
        for row in table {
            let get = |k: &str| row.get(k).cloned().unwrap_or_default();
            let id = get("id");
            if id.is_empty() || id.contains("TODO(init)") {
                continue;
            }
            let detail =
                row.iter().find(|(k, _)| k.contains("plan")).map(|(_, v)| v.clone()).unwrap_or_default();
            milestones.push(Milestone {
                id,
                goal: get("goal"),
                covers: get("covers"),
                status: get("status"),
                detail,
            });
        }
    }
    let mut tasks = parse_tasks(&body, "docs/PLAN.md");
    let mut links: Vec<String> = milestones
        .iter()
        .filter(|m| leading_word(&m.status) == "active")
        .filter_map(|m| link_target(&m.detail))
        .collect();
    if let Some(sec) = markdown::section(&secs, "current milestone") {
        links.extend(link_target(&sec.body));
    }
    let mut seen = Vec::new();
    for link in links {
        if seen.contains(&link) || !link.ends_with(".md") || link.contains("..") || link.contains("://") {
            continue;
        }
        if let Some(text) = read_linked(&link) {
            let (_, b) = front_matter(&text);
            tasks.extend(parse_tasks(b, &format!("docs/{link}")));
        }
        seen.push(link);
    }
    Plan {
        status: fm.get("status").cloned(),
        updated: fm.get("updated").cloned(),
        milestones,
        tasks,
        sections: secs,
    }
}

/// The first word of a status cell, lowercased: "done (AC13 open)" -> "done".
pub fn leading_word(text: &str) -> String {
    text.trim().split(|c: char| !c.is_alphanumeric()).find(|w| !w.is_empty()).unwrap_or("").to_lowercase()
}

/// The target of the first Markdown link in `text`.
pub fn link_target(text: &str) -> Option<String> {
    let start = text.find("](")? + 2;
    let end = text[start..].find(')')? + start;
    Some(text[start..end].trim().to_string())
}

// ---------------------------------------------------------------- history

/// Parses `docs/history/INDEX.md` lines: `- date | kind | [title](path) - summary [tags: a, b]`.
pub fn parse_history_index(text: &str) -> Vec<HistoryEntry> {
    let mut out = Vec::new();
    for line in text.lines() {
        let Some(rest) = line.trim().strip_prefix("- ") else { continue };
        let parts: Vec<&str> = rest.splitn(3, " | ").collect();
        if parts.len() < 3 {
            continue;
        }
        let date = parts[0].trim();
        if date.len() < 8 || !date.chars().next().is_some_and(|c| c.is_ascii_digit()) {
            continue;
        }
        let mut tail = parts[2].trim().to_string();
        let mut tags = Vec::new();
        if let Some(i) = tail.rfind("[tags:") {
            let tag_text = tail[i + 6..].trim_end_matches(']').to_string();
            tags = inline_list(&tag_text);
            tail.truncate(i);
        }
        let (title, path, summary) = match (tail.find('['), tail.find("](")) {
            (Some(open), Some(mid)) if open < mid => {
                let end = tail[mid..].find(')').map(|e| e + mid).unwrap_or(tail.len());
                let title = tail[open + 1..mid].to_string();
                let path = tail[mid + 2..end].to_string();
                let summary = tail[end.min(tail.len())..]
                    .trim_start_matches(')')
                    .trim()
                    .trim_start_matches('-')
                    .trim()
                    .to_string();
                (title, path, summary)
            }
            _ => (tail.trim().to_string(), String::new(), String::new()),
        };
        let path = if path.is_empty() { path } else { format!("docs/history/{path}") };
        out.push(HistoryEntry {
            date: date.into(),
            kind: parts[1].trim().into(),
            title,
            path,
            summary,
            tags,
        });
    }
    out
}

// ---------------------------------------------------------------- misc

/// One-line description: the first paragraph of `AGENTS.md`, else of `README.md`.
pub fn description(agents: Option<&str>, readme: Option<&str>) -> Option<String> {
    let from = |t: &str| {
        let (_, body) = front_matter(t);
        markdown::first_paragraph(body)
    };
    agents.and_then(from).or_else(|| readme.and_then(from))
}

const SKIP_DIRS: &[&str] = &[
    "node_modules",
    "target",
    ".git",
    ".venv",
    "venv",
    "dist",
    "build",
    "out",
    "__pycache__",
    ".gradle",
    "references",
    "tmp",
];

/// Markdown documents in the project root and `docs/` (three levels deep).
pub fn list_docs(project: &Path) -> Vec<DocRef> {
    let mut out = Vec::new();
    collect_md(project, project, 0, 0, &mut out);
    let docs = project.join("docs");
    if docs.is_dir() {
        collect_md(project, &docs, 0, 3, &mut out);
    }
    out
}

fn collect_md(root: &Path, dir: &Path, depth: u32, max: u32, out: &mut Vec<DocRef>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    let mut subdirs = Vec::new();
    for e in entries {
        let path = e.path();
        let name = e.file_name().to_string_lossy().to_string();
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_dir() {
            if depth < max && !SKIP_DIRS.contains(&name.as_str()) && !name.starts_with('.') {
                subdirs.push(path);
            }
        } else if name.to_lowercase().ends_with(".md") {
            let rel = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
            let title = read_text(&path)
                .and_then(|t| {
                    let (fm, body) = front_matter(&t);
                    fm.get("title").cloned().or_else(|| markdown::title(body))
                })
                .unwrap_or_else(|| name.clone());
            let modified = crate::builds::mtime(&path);
            out.push(DocRef { path: rel, title, modified });
        }
    }
    for d in subdirs {
        collect_md(root, &d, depth + 1, max, out);
    }
}

/// `scripts` of `package.json` in the root and in a `frontend/` or `web/` folder.
pub fn package_scripts(project: &Path) -> Vec<Script> {
    let mut out = Vec::new();
    for dir in ["", "frontend", "web"] {
        let file = if dir.is_empty() {
            project.join("package.json")
        } else {
            project.join(dir).join("package.json")
        };
        let Some(text) = read_text(&file) else { continue };
        let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        if let Some(scripts) = json.get("scripts").and_then(|s| s.as_object()) {
            for (name, cmd) in scripts {
                out.push(Script {
                    name: name.clone(),
                    command: cmd.as_str().unwrap_or_default().to_string(),
                    dir: dir.to_string(),
                });
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const AGENTS: &str = "# chronicle\n\nWindows activity record.\n\n## Commands\nFrom the repository root.\n- Install: `pnpm install`\n- Run: `pnpm app:dev`; front end on sample data: `pnpm dev`\n- Lint/format: `pnpm rust:fmt`, `pnpm typecheck`\n- Lint: n/a\n- Run: `pnpm --dir frontend build`, then `uv run x serve` (127.0.0.1:8766; `--library <dir>` for a test library)\n- Install `pnpm install`; run `pnpm app:dev` (dev profile); build `pnpm app:build`.\n- Verify: `pnpm verify`\n\n## Rules\n- Not a command: `x`\n";

    #[test]
    fn commands_section() {
        let c = parse_commands(AGENTS).unwrap();
        assert_eq!(c.notes, vec!["From the repository root."]);
        assert_eq!(c.lines.len(), 7);
        let g = &c.lines[0].groups;
        assert_eq!((g[0].label.as_str(), g[0].role.as_str()), ("Install", "install"));
        assert_eq!(g[0].commands, vec!["pnpm install"]);
        let g = &c.lines[1].groups;
        assert_eq!(g.len(), 2);
        assert_eq!(g[1].label, "front end on sample data");
        assert_eq!(g[1].commands, vec!["pnpm dev"]);
        assert_eq!(c.lines[2].groups[0].commands, vec!["pnpm rust:fmt", "pnpm typecheck"]);
        for frag in ["list", "out/", "FORGE_BLENDER", ":app:assembleRelease", "--library <dir>", "web"] {
            assert!(!is_command(frag), "{frag}");
        }
        for cmd in ["scripts/*-check.ps1", "./gradlew.bat build", "chronicle-cli.exe call status", "uv sync"]
        {
            assert!(is_command(cmd), "{cmd}");
        }
        assert_eq!(role_of("check with"), "other");
        assert!(c.lines[3].groups[0].commands.is_empty());
        // Flags are not commands; "then" continues the group.
        assert_eq!(c.lines[4].groups[0].commands, vec!["pnpm --dir frontend build", "uv run x serve"]);
        // ...and makes it a sequence of steps; a comma list is not one.
        assert!(c.lines[4].groups[0].sequence);
        assert!(!c.lines[2].groups[0].sequence);
        let g = &c.lines[5].groups;
        let labels: Vec<_> = g.iter().map(|g| g.role.as_str()).collect();
        assert_eq!(labels, vec!["install", "run", "build"]);
        let p = primary_commands(&c);
        let roles: Vec<_> = p.iter().map(|g| g.role.as_str()).collect();
        assert_eq!(roles, vec!["install", "run", "build", "verify"]);
    }

    #[test]
    fn sequences_and_alternatives() {
        let seq = |b: &str| parse_command_bullet(b).into_iter().map(|g| g.sequence).collect::<Vec<_>>();
        assert_eq!(seq("Install: `uv sync` and `pnpm install`"), vec![true]);
        assert_eq!(seq("Run: `pnpm build`, and then `uv run x serve`. Note."), vec![true]);
        assert_eq!(seq("Run: `pnpm build`; then `uv run x serve`"), vec![true]);
        assert_eq!(seq("Run: `pnpm dev` (browser) or `pnpm tauri dev` (desktop)"), vec![false]);
        assert_eq!(seq("Run: `uv run s doctor`, `uv run s --help`"), vec![false]);
        assert_eq!(seq("Run: `pnpm build` with `--prod`, then `uv run x serve`"), vec![false]);
        assert_eq!(seq("Run: `pnpm app:dev`"), vec![false]);
    }

    #[test]
    fn no_commands_section() {
        assert!(parse_commands("# x\n\n## Rules\n").is_none());
    }

    #[test]
    fn handoff_state() {
        let text = "---\nupdated: 2026-12-10\nbranch: main\n---\n\n# Handoff\n\nIntro.\n\n## Goal\nShip it.\n\n## State\n- [verified] `pnpm verify` passes.\n- [unverified] Touchpad\n  on hardware.\n- [verified by test and inspection] Parser.\n- Plain item.\n\n## Next steps\n1. Do it.\n";
        let h = parse_handoff(text);
        assert_eq!(h.updated.as_deref(), Some("2026-12-10"));
        assert_eq!(h.branch.as_deref(), Some("main"));
        assert_eq!(h.sections[0].title, "Goal");
        let s: Vec<_> = h.state.iter().map(|s| s.status.as_str()).collect();
        assert_eq!(s, vec!["verified", "unverified", "verified", "other"]);
        assert!(h.state[1].text.contains("on hardware"));
    }

    #[test]
    fn plan_with_linked_detail() {
        let text = "---\nstatus: active\nupdated: 2026-12-10\n---\n# Plan\n\n## Milestones\n| Id | Goal | Covers | Status | Detailed plan |\n|---|---|---|---|---|\n| M1 | First | R1 | done | none |\n| M2 | Second | R2 | active | [plans/m2.md](plans/m2.md) |\n\n## Current milestone: M2\n- [x] T1 Parser - needs: -; done when: parsed\n- [ ] T2 UI - needs: T1\n- [ ] T3 TODO(init) title\n";
        let plan = parse_plan(text, |p| {
            assert_eq!(p, "plans/m2.md");
            Some("# M2\n## Tasks\n- [ ] T9 Linked task\n".into())
        });
        assert_eq!(plan.status.as_deref(), Some("active"));
        assert_eq!(plan.milestones.len(), 2);
        assert_eq!(plan.milestones[1].status, "active");
        assert_eq!(plan.tasks.len(), 3);
        assert_eq!(plan.tasks[0].id.as_deref(), Some("T1"));
        assert_eq!(plan.tasks[0].title, "Parser");
        assert!(plan.tasks[0].done);
        assert_eq!(plan.tasks[0].section, "Current milestone: M2");
        assert_eq!(plan.tasks[2].source, "docs/plans/m2.md");
    }

    #[test]
    fn history_index() {
        let text = "# History index\n<!-- history-index:start -->\n- 2026-12-10 | decision | [Capture with GDI](records/2026-12-10-capture-api.md) - Screens are copied. [tags: capture, gdi]\n- 2026-12-11 | incident | [No tags](records/x.md) - Summary only.\n<!-- history-index:end -->\n";
        let h = parse_history_index(text);
        assert_eq!(h.len(), 2);
        assert_eq!(h[0].title, "Capture with GDI");
        assert_eq!(h[0].path, "docs/history/records/2026-12-10-capture-api.md");
        assert_eq!(h[0].summary, "Screens are copied.");
        assert_eq!(h[0].tags, vec!["capture", "gdi"]);
        assert_eq!(h[1].kind, "incident");
        assert!(h[1].tags.is_empty());
    }

    #[test]
    fn description_fallback() {
        assert_eq!(
            description(Some("# x\n\nTODO(init)\n"), Some("# x\n\nFrom readme.\n")).unwrap(),
            "From readme."
        );
        assert_eq!(description(None, None), None);
    }
}
