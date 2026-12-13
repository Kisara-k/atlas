//! Read-only access to Git through the `git` executable.
//!
//! Every call disables optional locks (no index refresh writes), fsmonitor hooks, external diff
//! and text conversion programs, signature checks and prompts, clears inherited `GIT_*`
//! variables and is killed after a timeout, so browsing never changes or hangs on a repository.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::model::{ChangeCounts, Commit, CommitDiff, DiffFile, FileChange, GitSummary, TextDiff};

const TIMEOUT: Duration = Duration::from_secs(15);
const PATCH_LIMIT: usize = 600_000;
const SEP: char = '\u{1f}';

#[derive(Debug)]
pub struct GitError(pub String);

impl std::fmt::Display for GitError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

/// Runs `git` in `dir` with the read-only settings and returns stdout (lossy UTF-8).
pub fn run(dir: &Path, args: &[&str]) -> Result<String, GitError> {
    let mut cmd = Command::new("git");
    cmd.current_dir(dir)
        .args([
            "--no-optional-locks",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "core.quotepath=off",
            "-c",
            "color.ui=false",
            "-c",
            "log.showSignature=false",
            "-c",
            "core.untrackedCache=false",
        ])
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (key, _) in std::env::vars_os() {
        if key.to_string_lossy().to_uppercase().starts_with("GIT_") {
            cmd.env_remove(&key);
        }
    }
    cmd.env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0").env("LC_ALL", "C");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = cmd.spawn().map_err(|e| GitError(format!("git could not start: {e}")))?;
    let mut stdout = child.stdout.take().expect("piped");
    let mut stderr = child.stderr.take().expect("piped");
    // Read both pipes on threads so a large output cannot block the child.
    let out_t = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout.read_to_end(&mut buf);
        buf
    });
    let err_t = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf);
        buf
    });
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if start.elapsed() > TIMEOUT => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(GitError(format!("git {} timed out", args.first().unwrap_or(&""))));
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(5)),
            Err(e) => return Err(GitError(e.to_string())),
        }
    };
    let out = out_t.join().unwrap_or_default();
    let err = err_t.join().unwrap_or_default();
    if status.success() {
        Ok(String::from_utf8_lossy(&out).into_owned())
    } else {
        let msg = String::from_utf8_lossy(&err).trim().to_string();
        if msg.contains("dubious ownership") {
            return Err(GitError(
                "Git refuses this repository (dubious ownership, see safe.directory)".into(),
            ));
        }
        Err(GitError(if msg.is_empty() { format!("git exited with {status}") } else { msg }))
    }
}

/// True when the folder has a `.git` directory or file (linked worktree or submodule).
pub fn has_git(dir: &Path) -> bool {
    dir.join(".git").exists()
}

/// True when `.git` is a file pointing at another repository's worktree list.
pub fn is_linked_worktree(dir: &Path) -> bool {
    let dot = dir.join(".git");
    dot.is_file()
        && std::fs::read_to_string(&dot)
            .map(|s| s.replace('\\', "/").contains("/worktrees/"))
            .unwrap_or(false)
}

/// Parses a Conventional Commit subject: `type(scope)!: description`.
pub fn conventional(subject: &str) -> (Option<String>, Option<String>, bool) {
    let Some(colon) = subject.find(": ") else { return (None, None, false) };
    let head = &subject[..colon];
    let (head, breaking) = match head.strip_suffix('!') {
        Some(h) => (h, true),
        None => (head, false),
    };
    let (kind, scope) = match head.find('(') {
        Some(open) if head.ends_with(')') => {
            (&head[..open], Some(head[open + 1..head.len() - 1].to_string()))
        }
        Some(_) => return (None, None, false),
        None => (head, None),
    };
    let valid = !kind.is_empty() && kind.len() <= 12 && kind.chars().all(|c| c.is_ascii_lowercase());
    if !valid {
        return (None, None, false);
    }
    (Some(kind.to_string()), scope.filter(|s| !s.is_empty()), breaking || subject.contains("BREAKING CHANGE"))
}

const LOG_FORMAT: &str = "--format=%H%x1f%ct%x1f%an%x1f%s";

fn parse_log(out: &str) -> Vec<Commit> {
    out.lines()
        .filter_map(|line| {
            let mut p = line.split(SEP);
            let hash = p.next()?.trim().to_string();
            let time = p.next()?.trim().parse().ok()?;
            let author = p.next()?.to_string();
            let subject = p.next().unwrap_or_default().to_string();
            let (kind, scope, breaking) = conventional(&subject);
            Some(Commit { hash, time, author, subject, kind, scope, breaking })
        })
        .collect()
}

/// Recent commits, newest first.
pub fn log(dir: &Path, limit: usize, since: Option<&str>) -> Result<Vec<Commit>, GitError> {
    let n = format!("-n{limit}");
    let mut args = vec!["log", "--no-show-signature", LOG_FORMAT, n.as_str()];
    let since_arg;
    if let Some(s) = since {
        since_arg = format!("--since={s}");
        args.push(&since_arg);
    }
    Ok(parse_log(&run(dir, &args)?))
}

/// Branch, upstream, ahead, behind and changed files from `git status`.
pub type Status = (Option<String>, Option<String>, u32, u32, Vec<FileChange>);

/// Parses `git status --porcelain=v2 --branch -z`.
pub fn parse_status(out: &str) -> Status {
    let mut branch = None;
    let mut upstream = None;
    let (mut ahead, mut behind) = (0, 0);
    let mut files = Vec::new();
    let mut entries = out.split('\0').filter(|s| !s.is_empty());
    while let Some(entry) = entries.next() {
        if let Some(rest) = entry.strip_prefix("# branch.head ") {
            if rest != "(detached)" {
                branch = Some(rest.to_string());
            }
        } else if let Some(rest) = entry.strip_prefix("# branch.upstream ") {
            upstream = Some(rest.to_string());
        } else if let Some(rest) = entry.strip_prefix("# branch.ab ") {
            for part in rest.split_whitespace() {
                if let Some(a) = part.strip_prefix('+') {
                    ahead = a.parse().unwrap_or(0);
                } else if let Some(b) = part.strip_prefix('-') {
                    behind = b.parse().unwrap_or(0);
                }
            }
        } else if let Some(rest) = entry.strip_prefix("1 ") {
            let f: Vec<&str> = rest.splitn(8, ' ').collect();
            if f.len() == 8 {
                files.push(change(f[0], f[7].to_string(), None));
            }
        } else if let Some(rest) = entry.strip_prefix("2 ") {
            let f: Vec<&str> = rest.splitn(9, ' ').collect();
            let orig = entries.next().map(str::to_string);
            if f.len() == 9 {
                files.push(change(f[0], f[8].to_string(), orig));
            }
        } else if let Some(rest) = entry.strip_prefix("u ") {
            let f: Vec<&str> = rest.splitn(10, ' ').collect();
            if f.len() == 10 {
                let mut c = change(f[0], f[9].to_string(), None);
                c.kind = "conflicted".into();
                files.push(c);
            }
        } else if let Some(path) = entry.strip_prefix("? ") {
            files.push(FileChange {
                path: path.to_string(),
                orig_path: None,
                staged: ".".into(),
                unstaged: "?".into(),
                kind: "untracked".into(),
            });
        }
    }
    (branch, upstream, ahead, behind, files)
}

fn change(xy: &str, path: String, orig_path: Option<String>) -> FileChange {
    let mut chars = xy.chars();
    let x = chars.next().unwrap_or('.');
    let y = chars.next().unwrap_or('.');
    let code = if x != '.' { x } else { y };
    let kind = match code {
        'A' => "added",
        'D' => "deleted",
        'R' | 'C' => "renamed",
        _ => "modified",
    };
    FileChange { path, orig_path, staged: x.to_string(), unstaged: y.to_string(), kind: kind.into() }
}

pub fn counts(files: &[FileChange]) -> ChangeCounts {
    let mut c = ChangeCounts::default();
    for f in files {
        match f.kind.as_str() {
            "untracked" => c.untracked += 1,
            "conflicted" => c.conflicted += 1,
            _ => {
                if f.staged != "." {
                    c.staged += 1;
                }
                if f.unstaged != "." {
                    c.unstaged += 1;
                }
            }
        }
    }
    c.total = files.len() as u32;
    c
}

pub fn status(dir: &Path) -> Result<Status, GitError> {
    Ok(parse_status(&run(dir, &["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"])?))
}

/// Commits per week for the last `weeks` weeks (oldest first), given commit times and `now`.
pub fn weekly(times: &[i64], now: i64, weeks: usize) -> Vec<u32> {
    let mut out = vec![0u32; weeks];
    for &t in times {
        let age = (now - t).max(0) / (7 * 86_400);
        if (age as usize) < weeks {
            out[weeks - 1 - age as usize] += 1;
        }
    }
    out
}

/// Turns a remote URL into a browsable https URL when possible.
pub fn web_url(remote: &str) -> Option<String> {
    let r = remote.trim();
    let url = if let Some(rest) = r.strip_prefix("git@") {
        let (host, path) = rest.split_once(':')?;
        format!("https://{host}/{path}")
    } else if let Some(rest) = r.strip_prefix("ssh://git@") {
        format!("https://{rest}")
    } else if r.starts_with("https://") || r.starts_with("http://") {
        r.to_string()
    } else {
        return None;
    };
    Some(url.trim_end_matches(".git").to_string())
}

fn remote_url(dir: &Path) -> Option<String> {
    let out = run(dir, &["remote", "-v"]).ok()?;
    let line = out.lines().find(|l| l.starts_with("origin\t")).or_else(|| out.lines().next())?;
    line.split('\t').nth(1).and_then(|s| s.split_whitespace().next()).map(str::to_string)
}

/// The summary data for one repository. Errors on individual calls are collected, not fatal.
pub fn summary(dir: &Path, now: i64, errors: &mut Vec<String>) -> (GitSummary, Vec<FileChange>) {
    let mut g = GitSummary { weekly: vec![0; 12], ..Default::default() };
    if !has_git(dir) {
        return (g, vec![]);
    }
    g.is_repo = true;
    g.is_worktree = is_linked_worktree(dir);
    let mut files = Vec::new();
    match status(dir) {
        Ok((branch, upstream, ahead, behind, f)) => {
            g.branch = branch;
            g.upstream = upstream;
            g.ahead = ahead;
            g.behind = behind;
            g.changes = counts(&f);
            files = f;
        }
        Err(e) => {
            errors.push(format!("git status: {e}"));
            g.is_repo = !e.0.contains("not a git repository");
            return (g, files);
        }
    }
    // One log over a year gives the last commit, weekly counts and the 30-day count.
    let recent = log(dir, 5000, Some("1.year")).unwrap_or_default();
    g.head = recent.first().cloned().or_else(|| log(dir, 1, None).ok().and_then(|v| v.into_iter().next()));
    let times: Vec<i64> = recent.iter().map(|c| c.time).collect();
    g.weekly = weekly(&times, now, 12);
    g.commits_30d = times.iter().filter(|&&t| now - t < 30 * 86_400).count() as u32;
    if g.head.is_some() {
        g.commit_count =
            run(dir, &["rev-list", "--count", "HEAD"]).ok().and_then(|s| s.trim().parse().ok()).unwrap_or(0);
    }
    g.remote_url = remote_url(dir);
    (g, files)
}

/// Time of the last commit that changed something besides Markdown and `docs/`.
pub fn last_code_commit(dir: &Path) -> Option<i64> {
    run(dir, &["log", "-1", "--format=%ct", "--", ".", ":(exclude)docs", ":(exclude)*.md"])
        .ok()
        .and_then(|s| s.trim().parse().ok())
}

/// Time of the last fetch, from `FETCH_HEAD`.
pub fn last_fetch(dir: &Path) -> Option<i64> {
    let git_dir = run(dir, &["rev-parse", "--git-dir"]).ok()?;
    let p = dir.join(git_dir.trim()).join("FETCH_HEAD");
    crate::builds::mtime(&p)
}

pub fn valid_hash(hash: &str) -> bool {
    (4..=64).contains(&hash.len()) && hash.chars().all(|c| c.is_ascii_hexdigit())
}

fn cap(patch: String) -> (String, bool) {
    if patch.len() <= PATCH_LIMIT {
        return (patch, false);
    }
    let mut end = PATCH_LIMIT;
    while !patch.is_char_boundary(end) {
        end -= 1;
    }
    (patch[..end].to_string(), true)
}

/// Message, changed files and patch of one commit.
pub fn commit_diff(dir: &Path, hash: &str) -> Result<CommitDiff, GitError> {
    if !valid_hash(hash) {
        return Err(GitError("invalid commit id".into()));
    }
    let common = ["--no-ext-diff", "--no-textconv", "--no-show-signature", "-M", "--first-parent"];
    let message = run(dir, &["show", "-s", "--format=%B", "--no-show-signature", hash])?;
    let mut args = vec!["show", "--format=", "--raw", "--numstat", "-z"];
    args.extend(common);
    args.push(hash);
    let files = parse_raw_numstat(&run(dir, &args)?);
    let mut args = vec!["show", "--format=", "--patch"];
    args.extend(common);
    args.push(hash);
    let (patch, truncated) = cap(run(dir, &args)?);
    Ok(CommitDiff { hash: hash.into(), message: message.trim().into(), files, patch, truncated })
}

/// Parses `--raw --numstat -z` output: raw entries first, then numstat entries in the same order.
pub fn parse_raw_numstat(out: &str) -> Vec<DiffFile> {
    let mut files: Vec<DiffFile> = Vec::new();
    let mut tokens = out.split('\0').peekable();
    let mut stats: Vec<(Option<u32>, Option<u32>)> = Vec::new();
    while let Some(tok) = tokens.next() {
        let tok = tok.trim_start_matches('\n');
        if tok.is_empty() {
            continue;
        }
        if tok.starts_with(':') {
            let status = tok.split_whitespace().last().unwrap_or("M").to_string();
            let letter = status.chars().next().unwrap_or('M');
            let path = tokens.next().unwrap_or_default().to_string();
            let path = if matches!(letter, 'R' | 'C') {
                let new = tokens.next().unwrap_or_default().to_string();
                format!("{path} → {new}")
            } else {
                path
            };
            files.push(DiffFile { path, status: letter.to_string(), additions: None, deletions: None });
        } else {
            // numstat: "add\tdel\tpath" or "add\tdel\t" followed by two path tokens for renames.
            let mut p = tok.splitn(3, '\t');
            let add = p.next().and_then(|s| s.parse().ok());
            let del = p.next().and_then(|s| s.parse().ok());
            let path = p.next().unwrap_or_default();
            if path.is_empty() {
                tokens.next();
                tokens.next();
            }
            stats.push((add, del));
        }
    }
    for (f, (a, d)) in files.iter_mut().zip(stats) {
        f.additions = a;
        f.deletions = d;
    }
    files
}

/// Diff of one uncommitted file against `HEAD` (or the index in a repository without commits).
/// Untracked files are shown as wholly added.
pub fn file_diff(dir: &Path, rel: &str, untracked: bool) -> Result<TextDiff, GitError> {
    if untracked {
        let path = dir.join(rel);
        let bytes = std::fs::read(&path).map_err(|e| GitError(e.to_string()))?;
        if bytes.iter().take(8000).any(|b| *b == 0) {
            return Ok(TextDiff {
                patch: format!("Binary file {rel} ({} bytes)", bytes.len()),
                truncated: false,
            });
        }
        let text = String::from_utf8_lossy(&bytes);
        let mut patch = format!("new file {rel}\n@@ -0,0 +1,{} @@\n", text.lines().count());
        for line in text.lines() {
            patch.push('+');
            patch.push_str(line);
            patch.push('\n');
            if patch.len() > PATCH_LIMIT {
                break;
            }
        }
        let (patch, truncated) = cap(patch);
        return Ok(TextDiff { patch, truncated });
    }
    let has_head = run(dir, &["rev-parse", "--verify", "-q", "HEAD"]).is_ok();
    let base = if has_head { "HEAD" } else { "--cached" };
    let out = run(dir, &["diff", "--no-ext-diff", "--no-textconv", "-M", base, "--", rel])?;
    let (patch, truncated) = cap(out);
    Ok(TextDiff { patch, truncated })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn git(dir: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .current_dir(dir)
            .args(["-c", "user.name=Test", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"])
            .args(args)
            .output()
            .unwrap();
        assert!(ok.status.success(), "{}", String::from_utf8_lossy(&ok.stderr));
    }

    #[test]
    fn conventional_subjects() {
        assert_eq!(conventional("feat(ui): add list"), (Some("feat".into()), Some("ui".into()), false));
        assert_eq!(conventional("fix!: drop"), (Some("fix".into()), None, true));
        assert_eq!(conventional("Merge branch 'x': y"), (None, None, false));
        assert_eq!(conventional("Add helper"), (None, None, false));
    }

    #[test]
    fn status_v2() {
        let out = "# branch.oid abc\0# branch.head main\0# branch.upstream origin/main\0# branch.ab +2 -1\0\
1 .M N... 100644 100644 100644 a b src/a b.rs\0\
2 R. N... 100644 100644 100644 a b R100 new.rs\0old.rs\0\
? notes.txt\0";
        let (branch, up, ahead, behind, files) = parse_status(out);
        assert_eq!(branch.as_deref(), Some("main"));
        assert_eq!(up.as_deref(), Some("origin/main"));
        assert_eq!((ahead, behind), (2, 1));
        assert_eq!(files.len(), 3);
        assert_eq!(files[0].path, "src/a b.rs");
        assert_eq!(files[1].kind, "renamed");
        assert_eq!(files[1].orig_path.as_deref(), Some("old.rs"));
        let c = counts(&files);
        assert_eq!((c.staged, c.unstaged, c.untracked, c.total), (1, 1, 1, 3));
    }

    #[test]
    fn weekly_buckets() {
        let now = 100 * 86_400;
        let w = weekly(&[now, now - 86_400, now - 8 * 86_400, now - 200 * 86_400], now, 4);
        assert_eq!(w, vec![0, 0, 1, 2]);
    }

    #[test]
    fn urls() {
        assert_eq!(web_url("git@github.com:a/b.git").unwrap(), "https://github.com/a/b");
        assert_eq!(web_url("https://github.com/a/b.git").unwrap(), "https://github.com/a/b");
        assert_eq!(web_url("C:/repos/x"), None);
    }

    fn index_fingerprint(dir: &Path) -> (Vec<u8>, std::time::SystemTime) {
        let p = dir.join(".git").join("index");
        (fs::read(&p).unwrap(), fs::metadata(&p).unwrap().modified().unwrap())
    }

    #[test]
    fn real_repository_read_only() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        git(dir, &["init", "-q", "-b", "main"]);
        fs::write(dir.join("a.txt"), "one\n").unwrap();
        git(dir, &["add", "."]);
        git(dir, &["commit", "-q", "-m", "feat(core): first"]);
        fs::write(dir.join("a.txt"), "one\ntwo\n").unwrap();
        git(dir, &["commit", "-q", "-am", "fix: second"]);
        // Make the tracked file stat-dirty (same content, new mtime) so a status that refreshed the
        // index would rewrite it.
        std::thread::sleep(Duration::from_millis(1100));
        fs::write(dir.join("a.txt"), "one\ntwo\n").unwrap();
        fs::write(dir.join("new.txt"), "fresh\n").unwrap();
        let before = index_fingerprint(dir);

        let mut errors = Vec::new();
        let now =
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64;
        let (g, files) = summary(dir, now, &mut errors);
        assert!(errors.is_empty(), "{errors:?}");
        assert!(g.is_repo && !g.is_worktree);
        assert_eq!(g.branch.as_deref(), Some("main"));
        assert_eq!(g.commit_count, 2);
        assert_eq!(g.commits_30d, 2);
        assert_eq!(g.head.as_ref().unwrap().kind.as_deref(), Some("fix"));
        assert_eq!(files.len(), 1, "{files:?}");
        assert_eq!(files[0].kind, "untracked");

        let commits = log(dir, 10, None).unwrap();
        assert_eq!(commits[1].scope.as_deref(), Some("core"));
        let d = commit_diff(dir, &commits[0].hash).unwrap();
        assert_eq!(d.message, "fix: second");
        assert_eq!(d.files.len(), 1);
        assert_eq!(d.files[0].additions, Some(1));
        assert!(d.patch.contains("+two"));
        let u = file_diff(dir, "new.txt", true).unwrap();
        assert!(u.patch.contains("+fresh"));
        fs::write(dir.join("a.txt"), "changed\n").unwrap();
        let m = file_diff(dir, "a.txt", false).unwrap();
        assert!(m.patch.contains("+changed"));
        fs::write(dir.join("a.txt"), "one\ntwo\n").unwrap();
        assert!(commit_diff(dir, "not-a-hash").is_err());

        assert_eq!(index_fingerprint(dir), before, "reading must not rewrite .git/index");
    }

    #[test]
    fn empty_repository_and_plain_folder() {
        let tmp = tempfile::tempdir().unwrap();
        let mut errors = Vec::new();
        let (g, _) = summary(tmp.path(), 0, &mut errors);
        assert!(!g.is_repo);
        git(tmp.path(), &["init", "-q", "-b", "main"]);
        let (g, _) = summary(tmp.path(), 0, &mut errors);
        assert!(g.is_repo);
        assert!(g.head.is_none());
        assert_eq!(g.commit_count, 0);
        assert!(errors.is_empty(), "{errors:?}");
    }
}
