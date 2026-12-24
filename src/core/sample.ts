// Invented sample data so the front end runs in a plain browser (`pnpm dev`) and in tests.
// It never stands in for real data inside the desktop app.
import type {
  ActivityCommit,
  AppStatus,
  AppTarget,
  Commit,
  CommitDiff,
  ProjectDetail,
  ProjectSummary,
  TextDiff,
  WorkspaceSummary,
} from "./types";

const NOW = Math.floor(Date.now() / 1000);
const H = 3600;
const D = 86400;

const SUBJECTS = [
  "feat(ui): group the conversation list by day",
  "fix(sync): retry after a dropped connection",
  "docs: record the cache decision",
  "refactor(core): split the parser from the reader",
  "test: cover empty folders",
  "chore: update dependencies",
  "feat!: replace the settings file format",
  "Merge branch 'feature/search'",
  "style(list): tighter rows and muted dates",
  "perf(scan): read repositories in parallel",
];

function commits(seed: number, count: number, spanDays: number): Commit[] {
  return Array.from({ length: count }, (_, i) => {
    const subject = SUBJECTS[(i + seed) % SUBJECTS.length];
    const m = subject.match(/^([a-z]+)(?:\(([^)]+)\))?(!)?: /);
    return {
      hash: ((seed * 7919 + i * 104729) >>> 0).toString(16).padStart(8, "0").repeat(5),
      time: NOW - Math.round((i / Math.max(1, count - 1)) * spanDays * D) - seed * 1800 - 900,
      author: i % 4 === 3 ? "Agent" : "Owner",
      subject,
      kind: m?.[1] ?? null,
      scope: m?.[2] ?? null,
      breaking: Boolean(m?.[3]),
    };
  });
}

function weekly(list: Commit[]): number[] {
  const w = Array(12).fill(0);
  for (const c of list) {
    const age = Math.floor((NOW - c.time) / (7 * D));
    if (age < 12) w[11 - age]++;
  }
  return w;
}

interface Spec {
  id: string;
  description: string;
  stack: string[];
  status?: string;
  seed: number;
  count: number;
  span: number;
  changes?: number;
  ahead?: number;
  remote?: boolean;
  git?: boolean;
  exists?: boolean;
  flags?: ProjectSummary["flags"];
  builds?: boolean;
}

const SPECS: Spec[] = [
  {
    id: "Apps/harbor",
    description: "Multi-account Gmail client with a reusable `mail-core` crate.",
    stack: ["Tauri", "React", "TypeScript", "Rust"],
    status: "active",
    seed: 1,
    count: 46,
    span: 20,
    changes: 4,
    ahead: 2,
    builds: true,
    flags: [
      { kind: "dirty", label: "4 uncommitted", level: "warn" },
      { kind: "unpushed", label: "2 unpushed", level: "warn" },
      { kind: "stale-build", label: "Release build older than code", level: "warn" },
    ],
  },
  {
    id: "Apps/ledger",
    description: "Listening history archive and insights, with a local web viewer.",
    stack: ["React", "FastAPI", "Python", "uv"],
    status: "paused",
    seed: 2,
    count: 18,
    span: 70,
  },
  {
    id: "Apps/beacon",
    description:
      "A desktop companion with a long description that keeps going so the row has to truncate it cleanly at the end of the line.",
    stack: ["Slint", "Rust"],
    status: "active",
    seed: 3,
    count: 9,
    span: 40,
    remote: false,
    flags: [{ kind: "no-remote", label: "No remote", level: "info" }],
  },
  {
    id: "Apps/missing",
    description: "Listed in the index, but the folder is gone.",
    stack: [],
    status: "archived",
    seed: 4,
    count: 0,
    span: 0,
    exists: false,
    git: false,
    flags: [{ kind: "missing", label: "Folder missing", level: "bad" }],
  },
  {
    id: "Experiments/sketch",
    description: "",
    stack: [],
    seed: 5,
    count: 0,
    span: 0,
    git: false,
    flags: [
      { kind: "unindexed", label: "Not in PROJECTS.md", level: "warn" },
      { kind: "no-agents", label: "No AGENTS.md", level: "info" },
      { kind: "no-git", label: "Not a Git repository", level: "bad" },
    ],
  },
  {
    id: "Standalone/lantern",
    description: "Translate text in images and keep the layout.",
    stack: ["Python", "uv"],
    seed: 6,
    count: 31,
    span: 9,
    remote: false,
    flags: [{ kind: "no-remote", label: "No remote", level: "info" }],
  },
];

function summary(s: Spec): ProjectSummary {
  const [category, name] = s.id.split("/");
  const list = commits(s.seed, s.count, s.span);
  const isRepo = s.git !== false;
  const exists = s.exists !== false;
  return {
    id: s.id,
    name,
    category,
    path: `C:\\Workspace\\${category}\\${name}`,
    exists,
    index: s.status
      ? { name, category, path: s.id, template: "extended", status: s.status, notes: s.description }
      : null,
    description: s.description || null,
    stack: s.stack,
    git: {
      isRepo,
      isWorktree: false,
      branch: isRepo ? "main" : null,
      upstream: isRepo && s.remote !== false ? "origin/main" : null,
      ahead: s.ahead ?? 0,
      behind: 0,
      remoteUrl: isRepo && s.remote !== false ? `https://example.com/owner/${name}.git` : null,
      changes: {
        staged: 1,
        unstaged: Math.max(0, (s.changes ?? 0) - 2),
        untracked: s.changes ? 1 : 0,
        conflicted: 0,
        total: s.changes ?? 0,
      },
      head: list[0] ?? null,
      commitCount: list.length * 3,
      weekly: weekly(list),
      commits30d: list.filter((c) => NOW - c.time < 30 * D).length,
      lastCodeCommit: list[0]?.time ?? null,
    },
    plan: isRepo
      ? {
          tasksDone: s.seed,
          tasksOpen: 6 - s.seed,
          milestonesDone: 1,
          milestonesTotal: 3,
          current: "M2 Search and filters",
          updated: "2026-12-10",
        }
      : null,
    handoff: isRepo ? { updated: "2026-12-11", verified: 5, unverified: 2, other: 1 } : null,
    historyCount: isRepo ? 4 : 0,
    lastSynced: isRepo ? "2026-12-09" : null,
    builds: s.builds
      ? [
          {
            kind: "shortcut",
            name: name[0].toUpperCase() + name.slice(1),
            path: `C:\\Workspace\\${s.id}\\${name}.lnk`,
            target: `C:\\Workspace\\${s.id}\\target\\release\\${name}.exe`,
            exists: true,
            modified: NOW - 3 * D,
            size: 9_400_000,
            console: false,
            launchable: true,
            primary: true,
          },
          {
            kind: "debug",
            name: `${name}.exe`,
            path: `C:\\Workspace\\${s.id}\\target\\debug\\${name}.exe`,
            target: null,
            exists: true,
            modified: NOW - 5 * H,
            size: 48_000_000,
            console: false,
            launchable: true,
            primary: false,
          },
          {
            kind: "release",
            name: `${name}-cli.exe`,
            path: `C:\\Workspace\\${s.id}\\target\\release\\${name}-cli.exe`,
            target: null,
            exists: true,
            modified: NOW - 3 * D,
            size: 6_100_000,
            console: true,
            launchable: false,
            primary: false,
          },
        ]
      : [],
    primaryCommands: isRepo
      ? [
          { label: "Install", role: "install", commands: ["pnpm install"] },
          { label: "Run", role: "run", commands: ["pnpm app:dev"] },
          { label: "Build", role: "build", commands: ["pnpm app:build"] },
          { label: "Verify", role: "verify", commands: ["pnpm verify"] },
        ]
      : [],
    flags: s.flags ?? [],
    errors: [],
    lastActivity: s.changes ? NOW - 20 * 60 : (list[0]?.time ?? null),
  };
}

export function sampleSummary(): WorkspaceSummary {
  return { root: "C:\\Workspace", projects: SPECS.map(summary), elapsedMs: 12, scannedAt: NOW };
}

const HANDOFF = `## Goal
Deliver the search and filter milestone, then measure the cold start.

## State
- [verified] \`pnpm verify\` passes: 48 front-end tests, 120 Rust tests.
- [verified, 2026-12-10] Search across all accounts in the release build.
- [unverified] Sign-in expiry banner against a real expired token.
- [reported] Owner saw a flicker when switching folders quickly.

## Next steps
1. Debounce the folder switch.
2. Measure cold start with 5 accounts.

## Gotchas
- The dev profile uses its own data folder.`;

export function sampleDetail(id: string): ProjectDetail {
  const spec = SPECS.find((s) => s.id === id) ?? SPECS[0];
  const s = summary(spec);
  const repo = s.git.isRepo;
  return {
    summary: s,
    commands: repo
      ? {
          notes: ["From the repository root; prerequisites in `docs/DEVELOPMENT.md`."],
          lines: [
            {
              text: "Install: `pnpm install`",
              groups: [{ label: "Install", role: "install", commands: ["pnpm install"] }],
            },
            {
              text: "Run: `pnpm app:dev`; front end on sample data: `pnpm dev`",
              groups: [
                { label: "Run", role: "run", commands: ["pnpm app:dev"] },
                { label: "front end on sample data", role: "other", commands: ["pnpm dev"] },
              ],
            },
            {
              text: "Build: `pnpm app:build`",
              groups: [{ label: "Build", role: "build", commands: ["pnpm app:build"] }],
            },
            {
              text: "Lint/format: `pnpm lint`, `pnpm format`",
              groups: [{ label: "Lint/format", role: "lint", commands: ["pnpm lint", "pnpm format"] }],
            },
            {
              text: "Run one file: `uv run app <file>`",
              groups: [{ label: "Run one file", role: "run", commands: ["uv run app <file>"] }],
            },
            {
              text: "Serve: `pnpm --dir frontend build`, then `uv run app serve`",
              groups: [
                {
                  label: "Serve",
                  role: "run",
                  commands: ["pnpm --dir frontend build", "uv run app serve"],
                  sequence: true,
                },
              ],
            },
            {
              text: "Verify: `pnpm verify`",
              groups: [{ label: "Verify", role: "verify", commands: ["pnpm verify"] }],
            },
          ],
        }
      : null,
    scripts: repo
      ? [
          { name: "dev", command: "vite", dir: "" },
          { name: "app:dev", command: "tauri dev", dir: "" },
          { name: "verify", command: "pnpm typecheck && pnpm lint && pnpm test", dir: "" },
        ]
      : [],
    handoff: repo
      ? {
          updated: "2026-12-11",
          branch: "main",
          sections: HANDOFF.split(/^## /m)
            .filter(Boolean)
            .map((b) => {
              const [title, ...rest] = b.split("\n");
              return { title, body: rest.join("\n").trim() };
            }),
          state: [
            {
              status: "verified",
              label: "verified",
              text: "`pnpm verify` passes: 48 front-end tests, 120 Rust tests.",
            },
            {
              status: "verified",
              label: "verified, 2026-12-10",
              text: "Search across all accounts in the release build.",
            },
            {
              status: "unverified",
              label: "unverified",
              text: "Sign-in expiry banner against a real expired token.",
            },
            {
              status: "reported",
              label: "reported",
              text: "Owner saw a flicker when switching folders quickly.",
            },
          ],
        }
      : null,
    plan: repo
      ? {
          status: "active",
          updated: "2026-12-10",
          milestones: [
            { id: "M1", goal: "Read mail from one account", covers: "R1-R6", status: "done", detail: "none" },
            {
              id: "M2",
              goal: "Search and filters",
              covers: "R7-R9, AC5",
              status: "active",
              detail: "[plans/m2.md](plans/m2.md)",
            },
            { id: "M3", goal: "Agent access over MCP", covers: "R10", status: "planned", detail: "none" },
          ],
          tasks: [
            {
              id: "T1",
              title: "Index messages",
              detail: "needs: -; done when: search returns in 50 ms",
              done: true,
              section: "Current milestone: M2",
              source: "docs/PLAN.md",
            },
            {
              id: "T2",
              title: "Filter chips",
              detail: "needs: T1; verify: `pnpm test`",
              done: false,
              section: "Current milestone: M2",
              source: "docs/PLAN.md",
            },
            {
              id: "T3",
              title: "Saved searches",
              detail: "needs: T2",
              done: false,
              section: "Tasks",
              source: "docs/plans/m2.md",
            },
          ],
          sections: [{ title: "Open questions", body: "- Should drafts be searchable?" }],
        }
      : null,
    history: repo
      ? [
          {
            date: "2026-12-08",
            kind: "decision",
            title: "Tauri shell over a core crate",
            path: "docs/history/records/a.md",
            summary:
              "The window is a thin Tauri shell; mail logic lives in a core crate that an MCP server can reuse.",
            tags: ["architecture", "tauri"],
          },
          {
            date: "2026-12-09",
            kind: "decision",
            title: "Cache by history id",
            path: "docs/history/records/b.md",
            summary: "Incremental sync uses the history id; a full resync happens only when it expires.",
            tags: ["sync", "cache"],
          },
          {
            date: "2026-12-10",
            kind: "incident",
            title: "Token refresh loop",
            path: "docs/history/records/c.md",
            summary: "An expired refresh token caused a retry loop; now shown as a banner.",
            tags: ["auth"],
          },
          {
            date: "2026-12-11",
            kind: "finding",
            title: "WebView2 font rendering",
            path: "docs/history/records/d.md",
            summary: "Segoe UI Variable renders lighter in WebView2; weights adjusted.",
            tags: ["ui"],
          },
        ]
      : [],
    commits: commits(spec.seed, spec.count, spec.span),
    changes: spec.changes
      ? [
          { path: "src/app/ThreadList.tsx", origPath: null, staged: ".", unstaged: "M", kind: "modified" },
          { path: "src/core/search.ts", origPath: null, staged: "A", unstaged: ".", kind: "added" },
          { path: "src/core/old-search.ts", origPath: null, staged: ".", unstaged: "D", kind: "deleted" },
          { path: "notes/scratch.md", origPath: null, staged: ".", unstaged: "?", kind: "untracked" },
        ]
      : [],
    docs: repo
      ? [
          { path: "README.md", title: "Harbor", modified: NOW - 2 * D },
          { path: "AGENTS.md", title: "harbor", modified: NOW - 2 * D },
          { path: "docs/SPEC.md", title: "Specification", modified: NOW - 4 * D },
          { path: "docs/PLAN.md", title: "Plan", modified: NOW - D },
          { path: "docs/HANDOFF.md", title: "Handoff", modified: NOW - 3 * H },
        ]
      : [],
    lastFetch: repo ? NOW - 2 * D : null,
  };
}

export function sampleActivity(): ActivityCommit[] {
  return SPECS.flatMap((s) =>
    commits(s.seed, s.count * 3, s.span * 4).map((commit) => ({
      projectId: s.id,
      projectName: s.id.split("/")[1],
      commit,
    })),
  ).sort((a, b) => b.commit.time - a.commit.time);
}

export const SAMPLE_PATCH = `diff --git a/src/core/search.ts b/src/core/search.ts
index 3b18e51..a9c2f04 100644
--- a/src/core/search.ts
+++ b/src/core/search.ts
@@ -12,9 +12,12 @@ export function search(index: Index, query: string): Hit[] {
   const words = query.trim().toLowerCase().split(/\\s+/);
-  return index.items.filter((item) => words.every((w) => item.text.includes(w)));
+  if (words.length === 0) return [];
+  const hits = index.items.filter((item) => words.every((w) => item.text.includes(w)));
+  hits.sort((a, b) => b.time - a.time);
+  return hits.slice(0, LIMIT);
 }

 export const LIMIT = 200;`;

export function sampleCommitDiff(hash: string): CommitDiff {
  return {
    hash,
    message:
      "feat(ui): group the conversation list by day\n\nRows are grouped under day headings; the date column becomes a time.",
    files: [
      { path: "src/core/search.ts", status: "M", additions: 4, deletions: 1 },
      { path: "src/app/ThreadList.tsx", status: "M", additions: 31, deletions: 12 },
      { path: "docs/old.md → docs/new.md", status: "R", additions: 0, deletions: 0 },
    ],
    patch: SAMPLE_PATCH,
    truncated: false,
  };
}

export function sampleFileDiff(): TextDiff {
  return { patch: SAMPLE_PATCH, truncated: false };
}

export function sampleDoc(path: string): string {
  return `# ${path}\n\nSample document shown in the browser preview.\n\n## Section\n\n- A list item with \`code\`\n- [A link](https://example.com)\n\n| Column | Value |\n|---|---|\n| One | 1 |\n\n\`\`\`ts\nconst x = 1;\n\`\`\`\n`;
}

const appStates = new Map<string, AppStatus["state"]>();

/** The sample's apps react a moment after they are asked, as real ones do. */
export function sampleStatuses(targets: AppTarget[]): AppStatus[] {
  return targets.map((t) => {
    const id = [...appStates.keys()].find((k) => t.exe.includes(k));
    return { state: id ? appStates.get(id)! : "off", tray: true, quits: true, quitNote: null };
  });
}

export function sampleAction(id: string, action: "show" | "close" | "quit"): void {
  window.setTimeout(
    () => appStates.set(id, action === "show" ? "open" : action === "close" ? "background" : "off"),
    900,
  );
}

type Listener = (message: ArrayBuffer | { exit: number }) => void;
const sampleSessions = new Map<string, Listener>();

export async function sampleSession(session: string, commands: string[], on: Listener): Promise<void> {
  const say = (text: string) => on(new TextEncoder().encode(text).buffer as ArrayBuffer);
  sampleSessions.set(session, on);
  say(`\x1b[90m> ${commands.join(", then ")}\x1b[0m\r\n`);
  window.setTimeout(() => say("Ready at \x1b[36mhttp://127.0.0.1:8765\x1b[0m \r\n"), 700);
}

export async function sampleStop(session: string): Promise<void> {
  const text = "^C\r\n\x1b]133;D;\x07PS C:\\Sample> ";
  window.setTimeout(
    () => sampleSessions.get(session)?.(new TextEncoder().encode(text).buffer as ArrayBuffer),
    500,
  );
}

export function sampleClose(session: string): void {
  sampleSessions.delete(session);
}
