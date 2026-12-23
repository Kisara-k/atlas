import { describe, expect, it } from "vitest";
import {
  arrange,
  DEFAULT_FILTERS,
  displayName,
  facets,
  matches,
  needsAttention,
  normalizeFilters,
  runnable,
  runSteps,
  stepsText,
  categoryLabel,
  DEFAULT_HIDDEN,
  normalizeHidden,
  visibleProjects,
  statusOf,
} from "./filter";
import { dayKey, parseDate, relative } from "./format";
import { sampleSummary } from "./sample";
import type { ProjectSummary } from "./types";

const projects = sampleSummary().projects;
const byId = (id: string) => projects.find((p) => p.id === id) as ProjectSummary;

describe("filters", () => {
  it("narrows by category, status, stack, tag and query", () => {
    const tags = { "Apps/harbor": ["daily"] };
    const ids = (f: Partial<typeof DEFAULT_FILTERS>) =>
      arrange(projects, { ...DEFAULT_FILTERS, ...f }, [], tags).map((p) => p.id);
    expect(ids({ category: "Standalone" })).toEqual(["Standalone/lantern"]);
    expect(ids({ stack: "Python" }).sort()).toEqual(["Apps/ledger", "Standalone/lantern"]);
    expect(ids({ tags: ["daily"] })).toEqual(["Apps/harbor"]);
    expect(ids({ status: "standalone" })).toEqual(["Standalone/lantern"]);
    expect(ids({ query: "gmail CLIENT" })).toEqual(["Apps/harbor"]);
    expect(ids({ attention: "dirty" })).toEqual(["Apps/harbor"]);
    expect(ids({ attention: "index" }).sort()).toEqual(["Apps/missing", "Experiments/sketch"]);
  });

  it("filters by several tags or untagged (AC12)", () => {
    const tags = { "Apps/harbor": ["daily", "mail"], "Apps/ledger": ["daily"] };
    const ids = (f: Partial<typeof DEFAULT_FILTERS>) =>
      arrange(projects, { ...DEFAULT_FILTERS, ...f }, [], tags)
        .map((p) => p.id)
        .sort();
    expect(ids({ tags: ["daily"] })).toEqual(["Apps/harbor", "Apps/ledger"]);
    expect(ids({ tags: ["daily", "mail"] })).toEqual(["Apps/harbor"]);
    const untagged = ids({ untagged: true });
    expect(untagged).not.toContain("Apps/harbor");
    expect(untagged).toHaveLength(projects.length - 2);
  });

  it("hides Experiments by default and keeps the stored choice (AC15)", () => {
    expect(normalizeHidden(undefined)).toEqual(["Experiments"]);
    expect(normalizeHidden([])).toEqual([]);
    expect(normalizeHidden(["Apps", 3, "Apps"])).toEqual(["Apps"]);
    const ids = visibleProjects(projects, DEFAULT_HIDDEN).map((p) => p.id);
    expect(ids).toHaveLength(projects.length - 1);
    expect(ids).not.toContain("Experiments/sketch");
    expect(visibleProjects(projects, [])).toHaveLength(projects.length);
  });

  it("migrates a stored single tag filter (AC12)", () => {
    expect(normalizeFilters({ tag: "daily", sort: "name" })).toEqual({
      ...DEFAULT_FILTERS,
      tags: ["daily"],
      sort: "name",
    });
    expect(normalizeFilters(null)).toEqual(DEFAULT_FILTERS);
    expect(normalizeFilters({ tags: ["a", 3], untagged: "yes" }).tags).toEqual(["a"]);
  });

  it("puts pins first and sorts by the chosen key", () => {
    const sorted = arrange(projects, { ...DEFAULT_FILTERS, sort: "name" }, ["Apps/ledger"], {});
    expect(sorted[0].id).toBe("Apps/ledger");
    const names = sorted.slice(1).map((p) => p.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const byActivity = arrange(projects, DEFAULT_FILTERS, [], {});
    expect(byActivity[0].id).toBe("Apps/harbor");
    expect(byActivity.at(-1)?.lastActivity).toBeNull();
  });

  it("shows, searches and sorts by an alias (AC14)", () => {
    const aliases = { "Apps/ledger": "Aardvark Books", "Apps/harbor": "  " };
    expect(displayName(byId("Apps/ledger"), aliases)).toBe("Aardvark Books");
    expect(displayName(byId("Apps/harbor"), aliases)).toBe("harbor"); // blank alias falls back
    const find = (query: string) =>
      arrange(projects, { ...DEFAULT_FILTERS, query }, [], {}, aliases).map((p) => p.id);
    expect(find("aardvark")).toEqual(["Apps/ledger"]);
    expect(find("ledger")).toEqual(["Apps/ledger"]); // the folder name still matches
    const sorted = arrange(projects, { ...DEFAULT_FILTERS, sort: "name" }, [], {}, aliases);
    expect(sorted[0].id).toBe("Apps/ledger");
  });

  it("derives status and attention", () => {
    expect(statusOf(byId("Experiments/sketch"))).toBe("unindexed");
    expect(statusOf(byId("Apps/ledger"))).toBe("paused");
    expect(categoryLabel("Apps")).toBe("app");
    expect(categoryLabel("Standalone")).toBe("standalone");
    expect(needsAttention(byId("Apps/harbor"))).toBe(true);
    expect(needsAttention(byId("Standalone/lantern"))).toBe(false); // only "No remote"
    const f = facets(projects, {});
    expect(f.categories[0]).toEqual(["Apps", 4]);
    expect(f.attention.find((a) => a.key === "any")?.count).toBeGreaterThan(0);
    expect(matches(byId("Apps/harbor"), { ...DEFAULT_FILTERS, query: "zzz" }, [])).toBe(false);
  });

  it("knows which commands can run as written", () => {
    expect(runnable("pnpm app:dev")).toBe(true);
    expect(runnable("uv run x <image>")).toBe(false);
    expect(runnable("scripts/*-check.ps1")).toBe(false);
    expect(runnable("uv run x api-key status|test")).toBe(false);
  });

  it("runs every step of a sequence, else the first runnable command", () => {
    const run = (commands: string[], sequence?: boolean) =>
      runSteps({ label: "Run", role: "run", commands, sequence });
    expect(run(["pnpm build", "uv run x serve"], true)).toEqual(["pnpm build", "uv run x serve"]);
    expect(run(["pnpm build", "uv run x serve"])).toEqual(["pnpm build"]);
    expect(run(["uv run x <file>", "pnpm dev"])).toEqual(["pnpm dev"]);
    expect(run(["pnpm build", "uv run x <file>"], true)).toEqual([]);
    expect(runSteps(undefined)).toEqual([]);
    expect(stepsText(["a", "b"])).toBe("a, then b");
  });
});

describe("format", () => {
  const now = 1_800_000_000;
  it("relative times", () => {
    expect(relative(null, now)).toBe("never");
    expect(relative(now - 10, now)).toBe("now");
    expect(relative(now - 600, now)).toBe("10 min ago");
    expect(relative(now - 3 * 3600, now)).toBe("3 h ago");
    expect(relative(now - 30 * 3600, now)).toBe("yesterday");
    expect(relative(now - 5 * 86400, now)).toBe("5 days ago");
  });
  it("dates", () => {
    const t = parseDate("2026-12-10") as number;
    expect(dayKey(t)).toBe("2026-12-10");
    expect(parseDate("soon")).toBeNull();
  });
});
