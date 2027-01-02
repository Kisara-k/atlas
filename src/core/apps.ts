// What the Apps page shows: which projects can be opened, and how.
import { categoryOf, displayName, runSteps, visibleProjects } from "./filter";
import type { AppLook, AppTarget, Build, ProjectSummary } from "./types";

/** Categories that hold things to use. The others hold tools that are run with arguments. */
const CATEGORIES = ["Apps", "Games", "Services", "Standalone"];

/** The Apps page's icon size and the space on each side of an icon, in pixels. */
export interface AppGrid {
  size: number;
  padding: number;
}
export const GRID_LIMITS = { size: [32, 112], padding: [8, 56] } as const;
export const DEFAULT_GRID: AppGrid = { size: 56, padding: 36 };

export function normalizeGrid(raw: unknown): AppGrid {
  const g = (raw && typeof raw === "object" ? raw : {}) as Partial<AppGrid>;
  const pick = (key: keyof AppGrid) => {
    const [min, max] = GRID_LIMITS[key];
    const v = g[key];
    return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : DEFAULT_GRID[key];
  };
  return { size: pick("size"), padding: pick("padding") };
}

export interface AppEntry {
  key: string;
  projectId: string;
  name: string;
  /** A window of its own, or a program that runs in Atlas's terminal. */
  kind: "window" | "terminal";
  /** For a window: the build to start and what to recognise it by. */
  path?: string;
  target?: AppTarget;
  /** The build the shortcut points to does not exist. */
  missing?: boolean;
  /** For a terminal program: its commands, in order. */
  steps?: string[];
  /** What it is, in a few words. */
  about: string | null;
  /** When the build was made; for a terminal program, when its code last changed. */
  changed: number | null;
  /** The build is older than the code. */
  stale: boolean;
}

/** The part of a project's description that says what it is, without how it is built. */
export function shortAbout(description: string | null, stack: string[] = []): string | null {
  if (!description) return null;
  const sentence = description.replace(/`/g, "").split(/\.(?:\s|$)/)[0];
  const [head, ...rest] = sentence.split(/:\s+/);
  // "Tauri 2 + React desktop app: correction tracker, ..." says what it is after the colon.
  const technical = stack.some((s) => head.toLowerCase().includes(s.toLowerCase()));
  const text = (technical && rest.length > 0 ? rest.join(": ") : head)
    .replace(/\s*\([^)]*\)/g, "")
    .split(/;\s/)[0]
    .trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}

function words(folder: string): string {
  return folder
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** An app's name: its alias, else its only shortcut's, else the title of its page, else its folder's. */
export function projectTitle(id: string, alias?: string, builds: Build[] = [], look?: AppLook): string {
  const shortcuts = builds.filter((b) => b.primary && b.kind === "shortcut");
  return alias ?? (shortcuts.length === 1 ? shortcuts[0].name : (look?.title ?? words(id.split("/").pop()!)));
}

/** The look of one app: its program's own icon, else its project's. */
export function entryLook(e: AppEntry, look?: AppLook): AppLook | undefined {
  const program = e.target?.exe
    .split(/[\\/]/)
    .pop()!
    .toLowerCase()
    .replace(/\.exe$/, "");
  const own = program && look?.programIcons?.[program];
  return look && own ? { ...look, icon: own } : look;
}

export function sessionKey(projectId: string, steps: string[]): string {
  return `${projectId}:${steps.join(" && ")}`;
}

/** Atlas itself is left out. Each shortcut is an app; a project without a build runs its Run command. */
export function appEntries(
  projects: ProjectSummary[],
  aliases: Record<string, string>,
  looks: Record<string, AppLook>,
  hiddenCategories: string[],
): AppEntry[] {
  const out: AppEntry[] = [];
  for (const p of visibleProjects(projects, hiddenCategories)) {
    if (!p.exists || p.id === "Apps/atlas" || !CATEGORIES.includes(categoryOf(p.id))) continue;
    const about = shortAbout(p.description, p.stack);
    const alias = displayName(p, aliases);
    const own = alias === p.name ? null : alias;
    const builds = p.builds.filter(
      (b) => b.primary && (b.launchable || (b.kind === "shortcut" && !b.exists)),
    );
    for (const b of builds) {
      const name = b.kind === "shortcut" ? b.name : b.name.replace(/\.exe$/i, "");
      out.push({
        key: `${p.id}:${b.path}`,
        projectId: p.id,
        name: builds.length === 1 && own ? own : b.kind === "shortcut" ? name : words(name),
        kind: "window",
        path: b.path,
        target: { exe: b.target ?? b.path, title: builds.length > 1 ? name : null },
        missing: !b.launchable,
        about,
        changed: b.modified,
        stale: p.flags.some((f) => f.kind === "stale-build"),
      });
    }
    const steps = runSteps(p.primaryCommands.find((g) => g.role === "run"));
    if (builds.length === 0 && steps.length > 0) {
      out.push({
        key: sessionKey(p.id, steps),
        projectId: p.id,
        name: own ?? looks[p.id]?.title ?? words(p.name),
        kind: "terminal",
        steps,
        about,
        changed: p.git.lastCodeCommit ?? p.git.head?.time ?? null,
        stale: false,
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The local web address a program printed, if any. */
export function localUrl(output: string): string | null {
  // eslint-disable-next-line no-control-regex
  const plain = output.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
  const found = plain.match(
    /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?[^\s"'()<>]*(?=\s)/,
  );
  return found ? found[0].replace("0.0.0.0", "127.0.0.1").replace(/[.,;]$/, "") : null;
}
