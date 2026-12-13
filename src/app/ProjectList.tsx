import { ArrowDown, ArrowUp, GitBranch, Pin } from "lucide-react";
import { useMemo, useRef, type KeyboardEvent } from "react";
import { arrange, facets, SORTS, statusOf, type SortKey } from "../core/filter";
import { plural, relative, stamp } from "../core/format";
import type { ProjectSummary } from "../core/types";
import { useStore } from "./store";
import { Empty, Sparkline } from "./ui";

function Select({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, number][];
  all: string;
}) {
  return (
    <label className={`select ${value ? "set" : ""}`}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">{all}</option>
        {options.map(([v, n]) => (
          <option key={v} value={v}>
            {v} ({n})
          </option>
        ))}
      </select>
    </label>
  );
}

function GitState({ p }: { p: ProjectSummary }) {
  const g = p.git;
  if (!p.exists) return <span className="muted">Missing</span>;
  if (!g.isRepo) return <span className="muted">No Git</span>;
  return (
    <span className="git-state">
      <span className="branch" data-tip={g.upstream ? `Tracks ${g.upstream}` : "No upstream branch"}>
        <GitBranch size={13} aria-hidden />
        <span className="branch-name">{g.branch ?? "detached"}</span>
      </span>
      {g.changes.total > 0 && (
        <span className="badge warn" data-tip={`${plural(g.changes.total, "uncommitted file")}`}>
          {g.changes.total}
        </span>
      )}
      {g.ahead > 0 && (
        <span className="ab" data-tip={`${plural(g.ahead, "commit")} not pushed`}>
          <ArrowUp size={12} aria-hidden />
          {g.ahead}
        </span>
      )}
      {g.behind > 0 && (
        <span
          className="ab"
          data-tip={`${plural(g.behind, "commit")} behind upstream (as of the last fetch)`}
        >
          <ArrowDown size={12} aria-hidden />
          {g.behind}
        </span>
      )}
    </span>
  );
}

function PlanCell({ p }: { p: ProjectSummary }) {
  const plan = p.plan;
  if (!plan || (plan.milestonesTotal === 0 && plan.tasksOpen === 0 && plan.tasksDone === 0)) {
    return <span className="muted">-</span>;
  }
  const tip = [
    plan.milestonesTotal ? `${plan.milestonesDone} of ${plan.milestonesTotal} milestones done` : "",
    plan.current ? `Current: ${plan.current}` : "",
    `${plural(plan.tasksOpen, "open task")}`,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <span className="plan-cell" data-tip={tip}>
      {plan.milestonesTotal > 0 && (
        <span className="ms">
          {plan.milestonesDone}/{plan.milestonesTotal}
        </span>
      )}
      {plan.tasksOpen > 0 && <span className="open">{plan.tasksOpen} open</span>}
    </span>
  );
}

function Row({
  p,
  selected,
  pinned,
  tags,
}: {
  p: ProjectSummary;
  selected: boolean;
  pinned: boolean;
  tags: string[];
}) {
  const select = useStore((s) => s.select);
  const status = statusOf(p);
  const attention = p.flags.filter((f) => f.level !== "info");
  return (
    <li>
      <button
        type="button"
        className={`row ${selected ? "selected" : ""} ${p.exists ? "" : "gone"}`}
        aria-current={selected ? "true" : undefined}
        onClick={() => select(p.id)}
        data-id={p.id}
      >
        <span className="cell main">
          <span className="line1">
            {pinned && <Pin size={12} className="pin" aria-label="Pinned" />}
            <span className="name">{p.name}</span>
            <span className={`status s-${status}`}>{status}</span>
            {attention.length > 0 && (
              <span
                className={`dot ${attention.some((f) => f.level === "bad") ? "bad" : "warn"}`}
                data-tip={attention.map((f) => f.label).join("\n")}
                aria-label={attention.map((f) => f.label).join(", ")}
              />
            )}
          </span>
          <span className="line2">
            <span className="cat">{p.category}</span>
            {p.stack.slice(0, 3).map((s) => (
              <span key={s} className="stack">
                {s}
              </span>
            ))}
            {tags.map((t) => (
              <span key={t} className="tag">
                #{t}
              </span>
            ))}
            <span className="desc">{p.description}</span>
          </span>
        </span>
        <span className="cell c-git">
          <GitState p={p} />
        </span>
        <span className="cell c-spark">
          <Sparkline
            values={p.git.weekly}
            label={`${plural(p.git.commits30d, "commit")} in 30 days; weekly over 12 weeks`}
          />
        </span>
        <span className="cell c-plan">
          <PlanCell p={p} />
        </span>
        <span className="cell c-time" data-tip={p.lastActivity ? stamp(p.lastActivity) : undefined}>
          {p.lastActivity ? relative(p.lastActivity) : "-"}
        </span>
      </button>
    </li>
  );
}

export function ProjectList() {
  const summary = useStore((s) => s.summary)!;
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const settings = useStore((s) => s.settings);
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const listRef = useRef<HTMLUListElement>(null);

  const list = useMemo(
    () => arrange(summary.projects, filters, settings.pins, settings.tags),
    [summary, filters, settings.pins, settings.tags],
  );
  const f = useMemo(() => facets(summary.projects, settings.tags), [summary, settings.tags]);
  const filtered =
    filters.category || filters.status || filters.stack || filters.tag || filters.attention || filters.query;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = list.findIndex((p) => p.id === selected);
    const next = list[Math.min(list.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      select(next.id);
      listRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus();
    }
  };

  return (
    <section className="panel list-panel glass" aria-label="Projects">
      <div className="filters">
        <div className="segmented small" role="group" aria-label="Category">
          <button
            type="button"
            className={!filters.category ? "on" : ""}
            onClick={() => setFilters({ category: "" })}
          >
            All <span className="count">{summary.projects.length}</span>
          </button>
          {f.categories.map(([c, n]) => (
            <button
              key={c}
              type="button"
              className={filters.category === c ? "on" : ""}
              onClick={() => setFilters({ category: filters.category === c ? "" : c })}
            >
              {c} <span className="count">{n}</span>
            </button>
          ))}
        </div>
        <div className="filter-row">
          <label className={`select ${filters.attention ? "set" : ""}`}>
            <span className="sr-only">Attention</span>
            <select
              value={filters.attention}
              onChange={(e) => setFilters({ attention: e.target.value })}
              aria-label="Attention"
            >
              <option value="">Any state</option>
              {f.attention
                .filter((a) => a.count > 0 || a.key === filters.attention)
                .map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.label} ({a.count})
                  </option>
                ))}
            </select>
          </label>
          <Select
            label="Status"
            all="Any status"
            value={filters.status}
            onChange={(v) => setFilters({ status: v })}
            options={f.statuses}
          />
          <Select
            label="Stack"
            all="Any stack"
            value={filters.stack}
            onChange={(v) => setFilters({ stack: v })}
            options={f.stacks}
          />
          {f.tags.length > 0 && (
            <Select
              label="Tag"
              all="Any tag"
              value={filters.tag}
              onChange={(v) => setFilters({ tag: v })}
              options={f.tags}
            />
          )}
          <label className="select sort">
            <span className="sort-label">Sort</span>
            <select
              value={filters.sort}
              onChange={(e) => setFilters({ sort: e.target.value as SortKey })}
              aria-label="Sort by"
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <button
              type="button"
              className="btn quiet small"
              onClick={() =>
                setFilters({ category: "", status: "", stack: "", tag: "", attention: "", query: "" })
              }
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
      <div className="list-head" aria-hidden>
        <span className="cell main">
          {list.length === summary.projects.length
            ? plural(list.length, "project")
            : `${list.length} of ${summary.projects.length}`}
        </span>
        <span className="cell c-git">Git</span>
        <span className="cell c-spark">12 weeks</span>
        <span className="cell c-plan">Plan</span>
        <span className="cell c-time">Active</span>
      </div>
      {list.length === 0 ? (
        <Empty title="No project matches">Change or clear the filters.</Empty>
      ) : (
        <ul className="rows" ref={listRef} onKeyDown={onKey}>
          {list.map((p) => (
            <Row
              key={p.id}
              p={p}
              selected={p.id === selected}
              pinned={settings.pins.includes(p.id)}
              tags={settings.tags[p.id] ?? []}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
