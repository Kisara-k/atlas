// Mirrors src-tauri/src/model.rs. Keep both in step.
import type { AppearanceState } from "../theme-kit/appearance";

export interface IndexRow {
  name: string;
  category: string;
  path: string;
  template: string;
  status: string;
  notes: string;
}

export type FlagLevel = "warn" | "info" | "bad";

export interface Flag {
  kind: string;
  label: string;
  level: FlagLevel;
}

export interface Commit {
  hash: string;
  time: number;
  author: string;
  subject: string;
  kind: string | null;
  scope: string | null;
  breaking: boolean;
}

export interface ChangeCounts {
  staged: number;
  unstaged: number;
  untracked: number;
  conflicted: number;
  total: number;
}

export interface GitSummary {
  isRepo: boolean;
  isWorktree: boolean;
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  remoteUrl: string | null;
  changes: ChangeCounts;
  head: Commit | null;
  commitCount: number;
  weekly: number[];
  commits30d: number;
  lastCodeCommit: number | null;
}

export interface PlanSummary {
  tasksDone: number;
  tasksOpen: number;
  milestonesDone: number;
  milestonesTotal: number;
  current: string | null;
  updated: string | null;
}

export interface HandoffSummary {
  updated: string | null;
  verified: number;
  unverified: number;
  other: number;
}

export interface Build {
  kind: "shortcut" | "release" | "debug" | "apk";
  name: string;
  path: string;
  target: string | null;
  exists: boolean;
  modified: number | null;
  size: number | null;
  /** A console program, not a windowed app. */
  console: boolean;
  /** Launch is offered: an existing windowed executable or shortcut, never an APK. */
  launchable: boolean;
  /** In the main list; the rest are shown as other builds. */
  primary: boolean;
}

export interface CommandGroup {
  label: string;
  role: "install" | "run" | "build" | "lint" | "test" | "verify" | "other";
  commands: string[];
  /** The commands are ordered steps of one action ("`a`, then `b`"); absent means false. */
  sequence?: boolean;
}

export interface CommandLine {
  text: string;
  groups: CommandGroup[];
}

export interface Commands {
  notes: string[];
  lines: CommandLine[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  category: string;
  path: string;
  exists: boolean;
  index: IndexRow | null;
  description: string | null;
  stack: string[];
  git: GitSummary;
  plan: PlanSummary | null;
  handoff: HandoffSummary | null;
  historyCount: number;
  lastSynced: string | null;
  builds: Build[];
  primaryCommands: CommandGroup[];
  flags: Flag[];
  errors: string[];
  lastActivity: number | null;
}

export interface WorkspaceSummary {
  root: string;
  projects: ProjectSummary[];
  elapsedMs: number;
  scannedAt: number;
}

export interface Section {
  title: string;
  body: string;
}

export interface StateItem {
  status: "verified" | "unverified" | "reported" | "proposed" | "unknown" | "other";
  label: string;
  text: string;
}

export interface Handoff {
  updated: string | null;
  branch: string | null;
  sections: Section[];
  state: StateItem[];
}

export interface Milestone {
  id: string;
  goal: string;
  covers: string;
  status: string;
  detail: string;
}

export interface Task {
  id: string | null;
  title: string;
  detail: string;
  done: boolean;
  section: string;
  source: string;
}

export interface Plan {
  status: string | null;
  updated: string | null;
  milestones: Milestone[];
  tasks: Task[];
  sections: Section[];
}

export interface HistoryEntry {
  date: string;
  kind: string;
  title: string;
  path: string;
  summary: string;
  tags: string[];
}

export interface FileChange {
  path: string;
  origPath: string | null;
  staged: string;
  unstaged: string;
  kind: "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted";
}

export interface DocRef {
  path: string;
  title: string;
  modified: number | null;
}

export interface Script {
  name: string;
  command: string;
  dir: string;
}

export interface ProjectDetail {
  summary: ProjectSummary;
  commands: Commands | null;
  scripts: Script[];
  handoff: Handoff | null;
  plan: Plan | null;
  history: HistoryEntry[];
  commits: Commit[];
  changes: FileChange[];
  docs: DocRef[];
  lastFetch: number | null;
}

export interface DiffFile {
  path: string;
  status: string;
  additions: number | null;
  deletions: number | null;
}

export interface CommitDiff {
  hash: string;
  message: string;
  files: DiffFile[];
  patch: string;
  truncated: boolean;
}

export interface TextDiff {
  patch: string;
  truncated: boolean;
}

export interface ActivityCommit {
  projectId: string;
  projectName: string;
  commit: Commit;
}

export interface AppTarget {
  exe: string;
  /** Set when a project has several apps: only windows with this title are this one's. */
  title: string | null;
}

export interface AppStatus {
  state: "off" | "background" | "open";
  /** Closing its window leaves it in the notification area. */
  tray: boolean;
  quits: boolean;
  quitNote: string | null;
}

export interface AppLook {
  icon: string | null;
  /** Icons of programs that have their own, by lowercase file name without `.exe`. */
  programIcons?: Record<string, string>;
  title: string | null;
}

/** An app whose look can be set in Atlas. Without `app` its theme-kit.json cannot be used, and `error` says why. */
export interface ThemedApp {
  app: string | null;
  /** Its project; null for Atlas when its own project is not in the workspace. */
  project: string | null;
  state: AppearanceState | null;
  error: string | null;
}

export interface Settings {
  workspaceRoot: string;
  pins: string[];
  tags: Record<string, string[]>;
  /** Display names per project id, shown instead of the folder name. */
  aliases: Record<string, string>;
  ui: unknown;
}
