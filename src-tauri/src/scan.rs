//! Assembles project summaries (all projects, in parallel) and one project's detail.

use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use crate::docs::{self, leading_word, read_text};
use crate::model::{
    ActivityCommit, Flag, HandoffSummary, PlanSummary, ProjectDetail, ProjectSummary, WorkspaceSummary,
};
use crate::workspace::{self, Entry};
use crate::{builds, git, stack};

pub fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Runs `f` over `items` on a small thread pool, keeping the input order.
pub fn parallel<T: Sync, R: Send>(items: &[T], f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).clamp(2, 12);
    let next = AtomicUsize::new(0);
    let results: Mutex<Vec<(usize, R)>> = Mutex::new(Vec::with_capacity(items.len()));
    std::thread::scope(|s| {
        for _ in 0..threads.min(items.len().max(1)) {
            s.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    if i >= items.len() {
                        break;
                    }
                    let r = f(&items[i]);
                    results.lock().unwrap().push((i, r));
                }
            });
        }
    });
    let mut v = results.into_inner().unwrap();
    v.sort_by_key(|(i, _)| *i);
    v.into_iter().map(|(_, r)| r).collect()
}

fn plan_summary(plan: &crate::model::Plan) -> PlanSummary {
    let done = |s: &str| matches!(leading_word(s).as_str(), "done" | "complete" | "completed");
    PlanSummary {
        tasks_done: plan.tasks.iter().filter(|t| t.done).count() as u32,
        tasks_open: plan.tasks.iter().filter(|t| !t.done).count() as u32,
        milestones_done: plan.milestones.iter().filter(|m| done(&m.status)).count() as u32,
        milestones_total: plan.milestones.len() as u32,
        current: plan
            .milestones
            .iter()
            .find(|m| leading_word(&m.status) == "active")
            .map(|m| format!("{} {}", m.id, crate::markdown::plain(&m.goal))),
        updated: plan.updated.clone(),
    }
}

fn load_plan(dir: &Path) -> Option<crate::model::Plan> {
    let text = read_text(&dir.join("docs/PLAN.md"))?;
    let docs_dir = dir.join("docs");
    Some(docs::parse_plan(&text, |rel| workspace::inside(&docs_dir, rel).ok().and_then(|p| read_text(&p))))
}

/// Summary of one project. Never fails: problems become flags and errors.
pub fn summarize(entry: &Entry, now: i64) -> ProjectSummary {
    let dir = &entry.path;
    let mut errors = Vec::new();
    let mut flags = Vec::new();
    let mut s = ProjectSummary {
        id: entry.id.clone(),
        name: entry.name.clone(),
        category: entry.category.clone(),
        path: dir.to_string_lossy().into_owned(),
        exists: entry.exists,
        index: entry.index.clone(),
        description: None,
        stack: vec![],
        git: Default::default(),
        plan: None,
        handoff: None,
        history_count: 0,
        last_synced: None,
        builds: vec![],
        primary_commands: vec![],
        flags: vec![],
        errors: vec![],
        last_activity: None,
    };
    if !entry.exists {
        s.description = entry.index.as_ref().map(|r| r.notes.clone()).filter(|n| !n.is_empty());
        s.flags.push(Flag::new("missing", "Folder missing", "bad"));
        return s;
    }
    if workspace::indexed(&entry.category) && entry.index.is_none() {
        flags.push(Flag::new("unindexed", "Not in PROJECTS.md", "warn"));
    }

    let agents = read_text(&dir.join("AGENTS.md"));
    let readme = read_text(&dir.join("README.md"));
    s.description = docs::description(agents.as_deref(), readme.as_deref())
        .or_else(|| entry.index.as_ref().map(|r| r.notes.clone()).filter(|n| !n.is_empty()));
    match &agents {
        Some(a) => {
            if let Some(c) = docs::parse_commands(a) {
                s.primary_commands = docs::primary_commands(&c);
            }
            if a.contains("TODO(init)") {
                flags.push(Flag::new("todo-init", "Unfilled TODO(init)", "warn"));
            }
        }
        None => flags.push(Flag::new("no-agents", "No AGENTS.md", "info")),
    }
    s.stack = stack::detect(dir);
    if let Some(plan) = load_plan(dir) {
        s.plan = Some(plan_summary(&plan));
    }
    if let Some(text) = read_text(&dir.join("docs/HANDOFF.md")) {
        let h = docs::parse_handoff(&text);
        let count = |st: &str| h.state.iter().filter(|i| i.status == st).count() as u32;
        let verified = count("verified");
        let unverified = count("unverified");
        s.handoff = Some(HandoffSummary {
            updated: h.updated.clone(),
            verified,
            unverified,
            other: h.state.len() as u32 - verified - unverified,
        });
    }
    if let Some(text) = read_text(&dir.join("docs/history/INDEX.md")) {
        s.history_count = docs::parse_history_index(&text).len() as u32;
    }
    if let Some(text) = read_text(&dir.join(".template-sync.json")) {
        s.last_synced = serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("last_synced")?.as_str().map(str::to_owned));
    }

    let (g, files) = git::summary(dir, now, &mut errors);
    s.git = g;
    if !s.git.is_repo {
        flags.push(Flag::new("no-git", "Not a Git repository", "bad"));
    } else {
        if s.git.head.is_none() && errors.is_empty() {
            flags.push(Flag::new("no-commits", "No commits", "warn"));
        }
        if s.git.is_worktree {
            flags.push(Flag::new("worktree", "Linked worktree", "info"));
        }
        let c = &s.git.changes;
        if c.total > 0 {
            flags.push(Flag::new("dirty", format!("{} uncommitted", c.total), "warn"));
        }
        if c.conflicted > 0 {
            flags.push(Flag::new("conflict", format!("{} conflicted", c.conflicted), "bad"));
        }
        if s.git.ahead > 0 {
            flags.push(Flag::new("unpushed", format!("{} unpushed", s.git.ahead), "warn"));
        }
        if s.git.behind > 0 {
            flags.push(Flag::new("behind", format!("{} behind", s.git.behind), "info"));
        }
        if s.git.head.is_some() && s.git.remote_url.is_none() {
            flags.push(Flag::new("no-remote", "No remote", "info"));
        } else if s.git.head.is_some() && s.git.upstream.is_none() && s.git.remote_url.is_some() {
            flags.push(Flag::new("no-upstream", "Branch not tracking", "info"));
        }
    }

    s.builds = builds::discover(dir);
    if let Some(built) = builds::newest_release(&s.builds)
        && s.git.head.is_some()
    {
        s.git.last_code_commit = git::last_code_commit(dir);
        if s.git.last_code_commit.is_some_and(|t| t > built + 60) {
            flags.push(Flag::new("stale-build", "Release build older than code", "warn"));
        }
    }
    if s.builds.iter().any(|b| b.kind == "shortcut" && !b.exists) {
        flags.push(Flag::new("broken-shortcut", "Shortcut target missing", "warn"));
    }
    if !errors.is_empty() {
        flags.push(Flag::new("error", "Read error", "bad"));
    }

    // Last activity: last commit, or a newer uncommitted edit.
    let mut last = s.git.head.as_ref().map(|c| c.time);
    for f in files.iter().take(200) {
        if let Some(t) = builds::mtime(&dir.join(&f.path)) {
            last = Some(last.map_or(t, |l| l.max(t)));
        }
    }
    s.last_activity = last;
    s.flags = flags;
    s.errors = errors;
    s
}

pub fn workspace_summary(root: &Path) -> WorkspaceSummary {
    let start = Instant::now();
    let entries = workspace::discover(root);
    let now = now();
    let projects = parallel(&entries, |e| summarize(e, now));
    WorkspaceSummary {
        root: root.to_string_lossy().into_owned(),
        projects,
        elapsed_ms: start.elapsed().as_millis() as u64,
        scanned_at: now,
    }
}

/// Full detail of one project.
pub fn detail(root: &Path, id: &str) -> Result<ProjectDetail, String> {
    let dir = workspace::project_dir(root, id)?;
    let entry = workspace::discover(root)
        .into_iter()
        .find(|e| e.id == id)
        .ok_or_else(|| format!("unknown project {id}"))?;
    let summary = summarize(&entry, now());
    let commands = read_text(&dir.join("AGENTS.md")).and_then(|a| docs::parse_commands(&a));
    let handoff = read_text(&dir.join("docs/HANDOFF.md")).map(|t| docs::parse_handoff(&t));
    let history = read_text(&dir.join("docs/history/INDEX.md"))
        .map(|t| docs::parse_history_index(&t))
        .unwrap_or_default();
    let (commits, changes, last_fetch) = if summary.git.is_repo {
        let commits = git::log(&dir, 400, None).unwrap_or_default();
        let changes = git::status(&dir).map(|s| s.4).unwrap_or_default();
        (commits, changes, git::last_fetch(&dir))
    } else {
        (vec![], vec![], None)
    };
    Ok(ProjectDetail {
        commands,
        scripts: docs::package_scripts(&dir),
        handoff,
        plan: load_plan(&dir),
        history,
        commits,
        changes,
        docs: docs::list_docs(&dir),
        last_fetch,
        summary,
    })
}

/// Commits of the last year across all projects, newest first. Linked worktrees share history with
/// their main repository, so a commit is listed once.
pub fn activity(root: &Path) -> Vec<ActivityCommit> {
    let entries: Vec<Entry> =
        workspace::discover(root).into_iter().filter(|e| e.exists && git::has_git(&e.path)).collect();
    let per = parallel(&entries, |e| {
        git::log(&e.path, 3000, Some("1.year"))
            .unwrap_or_default()
            .into_iter()
            .map(|commit| ActivityCommit { project_id: e.id.clone(), project_name: e.name.clone(), commit })
            .collect::<Vec<_>>()
    });
    let mut all: Vec<ActivityCommit> = per.into_iter().flatten().collect();
    // Prefer the main repository's entry for shared commits: sort non-worktrees first.
    let worktree =
        |id: &str| entries.iter().find(|e| e.id == id).is_some_and(|e| git::is_linked_worktree(&e.path));
    all.sort_by_key(|a| worktree(&a.project_id));
    let mut seen = std::collections::HashSet::new();
    all.retain(|a| seen.insert(a.commit.hash.clone()));
    all.sort_by_key(|a| std::cmp::Reverse(a.commit.time));
    all
}

/// Commands the user may run for a project: those parsed from `AGENTS.md` and the package scripts.
pub fn allowed_commands(dir: &Path) -> Vec<String> {
    let mut out: Vec<String> = read_text(&dir.join("AGENTS.md"))
        .and_then(|a| docs::parse_commands(&a))
        .map(|c| c.lines.into_iter().flat_map(|l| l.groups).flat_map(|g| g.commands).collect())
        .unwrap_or_default();
    for s in docs::package_scripts(dir) {
        out.push(script_command(&s.dir, &s.name));
    }
    out
}

/// The command that runs a package script from the project root.
pub fn script_command(dir: &str, name: &str) -> String {
    if dir.is_empty() { format!("pnpm run {name}") } else { format!("pnpm --dir {dir} run {name}") }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn workspace_fixture_flags() {
        let tmp = tempfile::tempdir().unwrap();
        let r = tmp.path();
        fs::write(
            r.join("PROJECTS.md"),
            "| Project | Category | Path | Template | Status | Notes |\n|---|---|---|---|---|---|\n| alpha | Apps | Apps/alpha | basic | active | A |\n| gone | Apps | Apps/gone | basic | paused | G |\n",
        )
        .unwrap();
        fs::create_dir_all(r.join("Templates")).unwrap();
        let alpha = r.join("Apps/alpha");
        fs::create_dir_all(alpha.join("docs/history")).unwrap();
        fs::write(
            alpha.join("AGENTS.md"),
            "# alpha\n\nAlpha app.\n\n## Commands\n- Run: `cargo run`\n- Test: TODO(init)\n",
        )
        .unwrap();
        fs::write(alpha.join("docs/PLAN.md"), "# Plan\n## Milestones\n| Id | Goal | Status |\n|---|---|---|\n| M1 | Go | active |\n\n## Tasks\n- [ ] T1 Do\n- [x] T2 Done\n").unwrap();
        fs::write(
            alpha.join("docs/HANDOFF.md"),
            "---\nupdated: 2026-12-01\n---\n# Handoff\n## State\n- [verified] a\n- [unverified] b\n",
        )
        .unwrap();
        fs::write(
            alpha.join(".template-sync.json"),
            "{\"template\": \"basic\", \"commit\": \"abc\", \"last_synced\": \"2026-12-17\"}",
        )
        .unwrap();
        fs::create_dir_all(r.join("Apps/beta")).unwrap(); // unindexed, no git, no docs
        fs::create_dir_all(r.join("Standalone/solo")).unwrap(); // never indexed

        let ws = workspace_summary(r);
        let get = |id: &str| ws.projects.iter().find(|p| p.id == id).unwrap();
        let kinds = |id: &str| get(id).flags.iter().map(|f| f.kind.clone()).collect::<Vec<_>>();

        let a = get("Apps/alpha");
        assert_eq!(a.description.as_deref(), Some("Alpha app."));
        assert_eq!(a.primary_commands.len(), 1);
        let plan = a.plan.as_ref().unwrap();
        assert_eq!((plan.tasks_open, plan.tasks_done, plan.milestones_total), (1, 1, 1));
        assert_eq!(plan.current.as_deref(), Some("M1 Go"));
        let h = a.handoff.as_ref().unwrap();
        assert_eq!((h.verified, h.unverified), (1, 1));
        assert_eq!(a.last_synced.as_deref(), Some("2026-12-17"));
        assert_eq!(get("Apps/beta").last_synced, None);
        assert!(kinds("Apps/alpha").contains(&"todo-init".to_string()));
        assert!(kinds("Apps/alpha").contains(&"no-git".to_string()));
        assert!(!kinds("Apps/alpha").contains(&"unindexed".to_string()));

        let b = kinds("Apps/beta");
        assert!(
            b.contains(&"unindexed".into())
                && b.contains(&"no-agents".into())
                && b.contains(&"no-git".into())
        );
        assert!(!kinds("Standalone/solo").contains(&"unindexed".to_string()));
        assert_eq!(kinds("Apps/gone"), vec!["missing"]);
        assert!(!get("Apps/gone").exists);

        let d = detail(r, "Apps/alpha").unwrap();
        assert_eq!(d.plan.unwrap().tasks.len(), 2);
        assert!(detail(r, "Apps/../x").is_err());
        assert_eq!(allowed_commands(&alpha), vec!["cargo run"]);
    }

    #[test]
    fn parallel_keeps_order() {
        let v: Vec<u32> = (0..50).collect();
        assert_eq!(parallel(&v, |x| x * 2), (0..50).map(|x| x * 2).collect::<Vec<_>>());
    }
}

/// Prints a compact view of the real workspace: `cargo test --lib real_workspace -- --ignored --nocapture`.
#[cfg(test)]
#[test]
#[ignore]
fn real_workspace() {
    let root = workspace::locate(None).unwrap();
    for pass in 0..2 {
        let ws = workspace_summary(&root);
        println!("pass {pass}: {} projects in {} ms", ws.projects.len(), ws.elapsed_ms);
        if pass == 1 {
            for p in &ws.projects {
                let plan = p
                    .plan
                    .as_ref()
                    .map(|x| format!("M{}/{} open{}", x.milestones_done, x.milestones_total, x.tasks_open));
                println!(
                    "{:38} {:?} br={:?} chg={} +{}-{} c={} w={:?} plan={:?} cmds={:?} builds={} flags={:?} err={:?}",
                    p.id,
                    p.stack,
                    p.git.branch,
                    p.git.changes.total,
                    p.git.ahead,
                    p.git.behind,
                    p.git.commit_count,
                    p.git.weekly,
                    plan,
                    p.primary_commands.iter().map(|g| (&g.role, &g.commands)).collect::<Vec<_>>(),
                    p.builds.len(),
                    p.flags.iter().map(|f| &f.label).collect::<Vec<_>>(),
                    p.errors
                );
            }
        }
    }
    let t = Instant::now();
    let a = activity(&root);
    println!("activity: {} commits in {} ms", a.len(), t.elapsed().as_millis());
    let t = Instant::now();
    let d = detail(&root, "Apps/chronicle").unwrap();
    println!(
        "chronicle detail {} ms: tasks={} hist={} commits={} docs={} fetch={:?}",
        t.elapsed().as_millis(),
        d.plan.as_ref().map(|p| p.tasks.len()).unwrap_or(0),
        d.history.len(),
        d.commits.len(),
        d.docs.len(),
        d.last_fetch
    );
}

/// Reads everything Atlas can show for every project (summary, detail, every listed document, the
/// first commit diffs and every uncommitted file diff). Used by `scripts/readonly-check.ps1`.
#[cfg(test)]
#[test]
#[ignore]
fn browse_everything() {
    let root = workspace::locate(None).unwrap();
    let ws = workspace_summary(&root);
    let _ = activity(&root);
    let mut reads = 0;
    for p in ws.projects.iter().filter(|p| p.exists) {
        let d = detail(&root, &p.id).unwrap();
        let dir = workspace::project_dir(&root, &p.id).unwrap();
        for doc in &d.docs {
            let _ = read_text(&workspace::inside(&dir, &doc.path).unwrap());
            reads += 1;
        }
        for c in d.commits.iter().take(3) {
            git::commit_diff(&dir, &c.hash).unwrap();
            reads += 1;
        }
        for f in &d.changes {
            let _ = git::file_diff(&dir, &f.path, f.kind == "untracked");
            reads += 1;
        }
    }
    println!("browsed {} projects, {reads} reads", ws.projects.len());
}
