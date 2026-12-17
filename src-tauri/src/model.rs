//! Data sent to the front end. Mirrored in `src/core/types.ts`; keep both in step.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IndexRow {
    pub name: String,
    pub category: String,
    pub path: String,
    pub template: String,
    pub status: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Flag {
    /// Stable key used by filters, e.g. `dirty`, `unpushed`.
    pub kind: String,
    /// Short text shown on the chip.
    pub label: String,
    /// `warn`, `info` or `bad`.
    pub level: String,
}

impl Flag {
    pub fn new(kind: &str, label: impl Into<String>, level: &str) -> Self {
        Self { kind: kind.into(), label: label.into(), level: level.into() }
    }
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub time: i64,
    pub author: String,
    pub subject: String,
    /// Conventional Commit type (`feat`, `fix`, ...), when the subject follows the format.
    pub kind: Option<String>,
    pub scope: Option<String>,
    pub breaking: bool,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChangeCounts {
    pub staged: u32,
    pub unstaged: u32,
    pub untracked: u32,
    pub conflicted: u32,
    pub total: u32,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitSummary {
    pub is_repo: bool,
    pub is_worktree: bool,
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub remote_url: Option<String>,
    pub changes: ChangeCounts,
    pub head: Option<Commit>,
    pub commit_count: u32,
    /// Commits per week, oldest first, the last entry is the current week (12 entries).
    pub weekly: Vec<u32>,
    pub commits_30d: u32,
    /// Time of the last commit that touched something other than documentation.
    pub last_code_commit: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlanSummary {
    pub tasks_done: u32,
    pub tasks_open: u32,
    pub milestones_done: u32,
    pub milestones_total: u32,
    /// Id and goal of the first active milestone.
    pub current: Option<String>,
    pub updated: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HandoffSummary {
    pub updated: Option<String>,
    pub verified: u32,
    pub unverified: u32,
    pub other: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Build {
    /// `shortcut`, `release`, `debug` or `apk`.
    pub kind: String,
    pub name: String,
    /// Absolute path of the shortcut or file.
    pub path: String,
    /// Resolved target for shortcuts.
    pub target: Option<String>,
    pub exists: bool,
    pub modified: Option<i64>,
    pub size: Option<u64>,
    /// The executable (or the shortcut's target) is a console program, not a windowed app.
    pub console: bool,
    /// Atlas offers Launch: an existing windowed executable or shortcut (never an APK).
    pub launchable: bool,
    /// Shown in the main build list; the rest (debug, console, executables no shortcut points
    /// to) are listed as other builds.
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    /// Workspace-relative path with forward slashes, e.g. `Apps/chronicle`.
    pub id: String,
    pub name: String,
    pub category: String,
    pub path: String,
    pub exists: bool,
    pub index: Option<IndexRow>,
    pub description: Option<String>,
    pub stack: Vec<String>,
    pub git: GitSummary,
    pub plan: Option<PlanSummary>,
    pub handoff: Option<HandoffSummary>,
    pub history_count: u32,
    /// `last_synced` date from `.template-sync.json`, written when the project is synced.
    pub last_synced: Option<String>,
    pub builds: Vec<Build>,
    pub primary_commands: Vec<CommandGroup>,
    pub flags: Vec<Flag>,
    pub errors: Vec<String>,
    /// Most recent of last commit and handoff date, as Unix seconds.
    pub last_activity: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSummary {
    pub root: String,
    pub projects: Vec<ProjectSummary>,
    pub elapsed_ms: u64,
    pub scanned_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommandGroup {
    pub label: String,
    /// `install`, `run`, `build`, `lint`, `test`, `verify` or `other`.
    pub role: String,
    pub commands: Vec<String>,
    /// The commands are steps of one action, written as "`a`, then `b`" or "`a` and `b`", and
    /// run in order; otherwise they are alternatives or separate examples.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub sequence: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommandLine {
    /// The bullet as written, Markdown.
    pub text: String,
    pub groups: Vec<CommandGroup>,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Commands {
    /// Plain lines of the section that are not bullets (e.g. "From the repository root.").
    pub notes: Vec<String>,
    pub lines: Vec<CommandLine>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Section {
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StateItem {
    /// `verified`, `unverified`, `reported`, `proposed`, `unknown` or `other`.
    pub status: String,
    /// The bracketed label as written, e.g. `verified, 2026-12-10`.
    pub label: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Handoff {
    pub updated: Option<String>,
    pub branch: Option<String>,
    pub sections: Vec<Section>,
    pub state: Vec<StateItem>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Milestone {
    pub id: String,
    pub goal: String,
    pub covers: String,
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: Option<String>,
    pub title: String,
    /// Text after the title (needs, done when, verify), Markdown.
    pub detail: String,
    pub done: bool,
    /// Heading the task is under.
    pub section: String,
    /// Workspace-relative path of the file the task is in, e.g. `docs/PLAN.md`.
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub status: Option<String>,
    pub updated: Option<String>,
    pub milestones: Vec<Milestone>,
    pub tasks: Vec<Task>,
    pub sections: Vec<Section>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub date: String,
    pub kind: String,
    pub title: String,
    /// Project-relative path of the record.
    pub path: String,
    pub summary: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub orig_path: Option<String>,
    /// Index (staged) status letter, `.` when unchanged.
    pub staged: String,
    /// Work tree status letter, `.` when unchanged.
    pub unstaged: String,
    /// `modified`, `added`, `deleted`, `renamed`, `untracked`, `conflicted`.
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocRef {
    pub path: String,
    pub title: String,
    pub modified: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Script {
    pub name: String,
    pub command: String,
    /// Folder of the package.json, relative to the project, empty for the root.
    pub dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDetail {
    pub summary: ProjectSummary,
    pub commands: Option<Commands>,
    pub scripts: Vec<Script>,
    pub handoff: Option<Handoff>,
    pub plan: Option<Plan>,
    pub history: Vec<HistoryEntry>,
    pub commits: Vec<Commit>,
    pub changes: Vec<FileChange>,
    pub docs: Vec<DocRef>,
    /// Time of the last `git fetch`, so ahead and behind counts can be judged.
    pub last_fetch: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffFile {
    pub path: String,
    pub status: String,
    pub additions: Option<u32>,
    pub deletions: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDiff {
    pub hash: String,
    pub message: String,
    pub files: Vec<DiffFile>,
    pub patch: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextDiff {
    pub patch: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityCommit {
    pub project_id: String,
    pub project_name: String,
    pub commit: Commit,
}
