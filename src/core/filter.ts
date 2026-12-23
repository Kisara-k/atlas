import type { CommandGroup, ProjectSummary } from "./types";

export type SortKey = "activity" | "name" | "category" | "changes" | "recent" | "plan";

export const SORTS: { key: SortKey; label: string }[] = [
  { key: "activity", label: "Last activity" },
  { key: "recent", label: "Commits, 30 days" },
  { key: "changes", label: "Uncommitted" },
  { key: "plan", label: "Open tasks" },
  { key: "name", label: "Name" },
  { key: "category", label: "Category" },
];

/** Attention filters: one flag kind or a group of kinds. */
export const ATTENTION: { key: string; label: string; kinds: string[] }[] = [
  { key: "any", label: "Needs attention", kinds: [] },
  { key: "dirty", label: "Uncommitted changes", kinds: ["dirty", "conflict"] },
  { key: "unpushed", label: "Unpushed or behind", kinds: ["unpushed", "behind", "no-upstream"] },
  { key: "no-remote", label: "No remote", kinds: ["no-remote"] },
  { key: "stale-build", label: "Stale or broken build", kinds: ["stale-build", "broken-shortcut"] },
  { key: "setup", label: "Setup gaps", kinds: ["todo-init", "no-agents", "no-git", "no-commits"] },
  { key: "index", label: "Index mismatch", kinds: ["unindexed", "missing"] },
  { key: "error", label: "Read errors", kinds: ["error"] },
];

/** Flag kinds that are informational and do not count as "needs attention". */
const QUIET = new Set(["no-remote", "worktree", "behind", "no-upstream", "no-agents"]);

export interface Filters {
  query: string;
  category: string; // "" = all
  status: string; // "" = all
  stack: string;
  /** Personal tags a project must all have. */
  tags: string[];
  /** Only projects without personal tags (ignores `tags`). */
  untagged: boolean;
  attention: string;
  sort: SortKey;
}

export const DEFAULT_FILTERS: Filters = {
  query: "",
  category: "",
  status: "",
  stack: "",
  tags: [],
  untagged: false,
  attention: "",
  sort: "activity",
};

/** Stored filters made valid; a single `tag` from earlier versions becomes `tags`. */
export function normalizeFilters(raw: unknown): Filters {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Filters> & { tag?: unknown };
  const { tag, ...rest } = r;
  const f: Filters = { ...DEFAULT_FILTERS, ...rest };
  f.tags = Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string") : [];
  if (typeof tag === "string" && tag && !f.tags.includes(tag)) f.tags.push(tag);
  f.untagged = r.untagged === true;
  return f;
}

/** Whether any filter other than the sort is set. */
export function isFiltered(f: Filters): boolean {
  return Boolean(f.category || f.status || f.stack || f.tags.length || f.untagged || f.attention || f.query);
}

/** Filters with every narrowing option cleared; the sort is kept. */
export function clearedFilters(f: Filters): Filters {
  return { ...DEFAULT_FILTERS, sort: f.sort };
}

/** Categories hidden until the user chooses otherwise. */
export const DEFAULT_HIDDEN = ["Experiments"];

/** Stored hidden categories made valid; an empty list is a choice and stays empty. */
export function normalizeHidden(raw: unknown): string[] {
  if (!Array.isArray(raw)) return DEFAULT_HIDDEN;
  return [...new Set(raw.filter((c): c is string => typeof c === "string"))];
}

/** The category folder in a project id: "Apps/atlas" -> "Apps". */
export function categoryOf(id: string): string {
  return id.split("/")[0];
}

export function visibleProjects(projects: ProjectSummary[], hidden: string[]): ProjectSummary[] {
  return projects.filter((p) => !hidden.includes(p.category));
}

export function statusOf(p: ProjectSummary): string {
  if (p.index?.status) return p.index.status.toLowerCase();
  return p.category === "Standalone" ? "standalone" : "unindexed";
}

/** The category folder as a singular, lowercase badge label: "Apps" -> "app". */
export function categoryLabel(category: string): string {
  const c = category.toLowerCase();
  return CATEGORY_LABELS[c] ?? c;
}

const CATEGORY_LABELS: Record<string, string> = {
  apps: "app",
  games: "game",
  experiments: "experiment",
  services: "service",
  generators: "generator",
  libraries: "library",
};

export function needsAttention(p: ProjectSummary): boolean {
  return p.flags.some((f) => !QUIET.has(f.kind));
}

/** The name to show: the project's alias when it has one, else its folder name. */
export function displayName(p: { id: string; name: string }, aliases: Record<string, string>): string {
  return aliases[p.id]?.trim() || p.name;
}

/** Matches the filters; `alias` is searched as well as the folder name. */
export function matches(p: ProjectSummary, f: Filters, tags: string[], alias = ""): boolean {
  if (f.category && p.category !== f.category) return false;
  if (f.status && statusOf(p) !== f.status) return false;
  if (f.stack && !p.stack.includes(f.stack)) return false;
  if (f.untagged) {
    if (tags.length > 0) return false;
  } else if (!f.tags.every((t) => tags.includes(t))) return false;
  if (f.attention) {
    const group = ATTENTION.find((a) => a.key === f.attention);
    if (group?.key === "any") {
      if (!needsAttention(p)) return false;
    } else if (group && !p.flags.some((fl) => group.kinds.includes(fl.kind))) return false;
  }
  const q = f.query.trim().toLowerCase();
  if (q) {
    const hay = [alias, p.name, p.id, p.description ?? "", p.index?.notes ?? "", ...p.stack, ...tags]
      .join(" ")
      .toLowerCase();
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

function compare(a: ProjectSummary, b: ProjectSummary, key: SortKey): number {
  switch (key) {
    case "activity":
      return (b.lastActivity ?? -1) - (a.lastActivity ?? -1);
    case "recent":
      return b.git.commits30d - a.git.commits30d;
    case "changes":
      return b.git.changes.total - a.git.changes.total;
    case "plan":
      return (b.plan?.tasksOpen ?? -1) - (a.plan?.tasksOpen ?? -1);
    case "category":
      return a.category.localeCompare(b.category);
    case "name":
      return 0;
  }
}

/** Filters and sorts; pinned projects come first, ties break by displayed name. */
export function arrange(
  projects: ProjectSummary[],
  f: Filters,
  pins: string[],
  tags: Record<string, string[]>,
  aliases: Record<string, string> = {},
): ProjectSummary[] {
  const pinned = new Set(pins);
  const name = (p: ProjectSummary) => displayName(p, aliases);
  return projects
    .filter((p) => matches(p, f, tags[p.id] ?? [], aliases[p.id]))
    .sort((a, b) => {
      const pa = pinned.has(a.id) ? 0 : 1;
      const pb = pinned.has(b.id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return compare(a, b, f.sort) || name(a).localeCompare(name(b), undefined, { sensitivity: "base" });
    });
}

/** Distinct values with counts, for the filter menus. */
export function facets(projects: ProjectSummary[], tags: Record<string, string[]>) {
  const count = (values: string[]) => {
    const m = new Map<string, number>();
    for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  return {
    categories: count(projects.map((p) => p.category)),
    statuses: count(projects.map(statusOf)),
    stacks: count(projects.flatMap((p) => p.stack)),
    tags: count(projects.flatMap((p) => tags[p.id] ?? [])),
    attention: ATTENTION.map((a) => ({
      ...a,
      count: projects.filter((p) =>
        a.key === "any" ? needsAttention(p) : p.flags.some((f) => a.kinds.includes(f.kind)),
      ).length,
    })),
  };
}

/** A command can be run as written: no placeholders, globs or option lists. */
export function runnable(command: string): boolean {
  return !/[<>*[\]|]|TODO\(init\)/.test(command);
}

/**
 * What a group's Run action starts: every step of a sequence ("build, then serve"), else its first
 * runnable command. Empty when nothing can run as written.
 */
export function runSteps(group: CommandGroup | undefined): string[] {
  if (!group) return [];
  if (group.sequence) return group.commands.every(runnable) ? group.commands : [];
  const first = group.commands.find(runnable);
  return first ? [first] : [];
}

/** Steps as one line for tooltips and messages. */
export function stepsText(steps: string[]): string {
  return steps.join(", then ");
}
