import { ArrowDown, ArrowUp, GitBranch, Pin } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { COLUMNS, fitColumns, gridTemplate, moveColumnTo, type ColumnKey } from "../core/columns";
import { arrange, clearedFilters, facets, isFiltered, SORTS, statusOf, type SortKey } from "../core/filter";
import { plural, relative, stamp } from "../core/format";
import type { ProjectSummary } from "../core/types";
import { ColumnsMenu, HeaderMenu, menuKey, RowMenu, TagFilter } from "./ListMenus";
import { useDisplayName, useStore } from "./store";
import { Empty, Sparkline } from "./ui";

const NO_TAGS: string[] = [];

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

function TagsCell({ tags }: { tags: string[] }) {
  if (tags.length === 0) return <span className="muted">-</span>;
  const shown = tags.slice(0, 2);
  return (
    <span className="tags-cell" data-tip={tags.map((t) => `#${t}`).join("\n")}>
      {shown.map((t) => (
        <span key={t} className="tag-pill">
          #{t}
        </span>
      ))}
      {tags.length > shown.length && <span className="more">+{tags.length - shown.length}</span>}
    </span>
  );
}

function Cell({ k, p, tags }: { k: ColumnKey; p: ProjectSummary; tags: string[] }) {
  switch (k) {
    case "git":
      return (
        <span className="cell c-git">
          <GitState p={p} />
        </span>
      );
    case "tags":
      return (
        <span className="cell c-tags">
          <TagsCell tags={tags} />
        </span>
      );
    case "spark":
      return (
        <span className="cell c-spark">
          <Sparkline
            values={p.git.weekly}
            label={`${plural(p.git.commits30d, "commit")} in 30 days; weekly over 12 weeks`}
          />
        </span>
      );
    case "plan":
      return (
        <span className="cell c-plan">
          <PlanCell p={p} />
        </span>
      );
    case "time":
      return (
        <span className="cell c-time" data-tip={p.lastActivity ? stamp(p.lastActivity) : undefined}>
          {p.lastActivity ? relative(p.lastActivity) : "-"}
        </span>
      );
  }
}

function Row({
  p,
  selected,
  pinned,
  tags,
  columns,
  template,
}: {
  p: ProjectSummary;
  selected: boolean;
  pinned: boolean;
  tags: string[];
  columns: ColumnKey[];
  template: string;
}) {
  const select = useStore((s) => s.select);
  const status = statusOf(p);
  const attention = p.flags.filter((f) => f.level !== "info");
  const inlineTags = !columns.includes("tags");
  const name = useDisplayName(p);
  const aliased = name !== p.name;
  return (
    <li>
      <RowMenu p={p}>
        <button
          type="button"
          className={`row ${selected ? "selected" : ""} ${p.exists ? "" : "gone"}`}
          aria-current={selected ? "true" : undefined}
          aria-haspopup="menu"
          onClick={() => select(p.id)}
          onKeyDown={menuKey}
          data-id={p.id}
          style={{ gridTemplateColumns: template }}
        >
          <span className="cell main">
            <span className="line1">
              {pinned && <Pin size={12} className="pin" aria-label="Pinned" />}
              <span className="name" data-tip={aliased ? `Folder: ${p.name}` : undefined}>
                {name}
              </span>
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
              {inlineTags &&
                tags.map((t) => (
                  <span key={t} className="tag">
                    #{t}
                  </span>
                ))}
              <span className="desc">{p.description}</span>
            </span>
          </span>
          {columns.map((k) => (
            <Cell key={k} k={k} p={p} tags={tags} />
          ))}
        </button>
      </RowMenu>
    </li>
  );
}

/** Header cells; each optional column can be dragged onto another to reorder. */
function ListHead({ count, columns, template }: { count: string; columns: ColumnKey[]; template: string }) {
  const layout = useStore((s) => s.columns);
  const setColumns = useStore((s) => s.setColumns);
  const [menuFor, setMenuFor] = useState<ColumnKey | null>(null);
  // Pointer-driven reorder: Tauri's webview takes native drag and drop on Windows.
  const press = useRef<{ key: ColumnKey; x: number; id: number } | null>(null);
  const [drag, setDrag] = useState<ColumnKey | null>(null);
  const [drop, setDrop] = useState<{ key: ColumnKey; side: "before" | "after" } | null>(null);

  const targetAt = (x: number, y: number) => {
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>(".list-head [data-col]");
    const key = cell?.dataset.col as ColumnKey | undefined;
    if (!cell || !key) return null;
    const r = cell.getBoundingClientRect();
    return { key, side: x < r.left + r.width / 2 ? ("before" as const) : ("after" as const) };
  };
  const end = () => {
    press.current = null;
    setDrag(null);
    setDrop(null);
  };

  return (
    <HeaderMenu column={menuFor} fitted={columns}>
      <div
        className={`list-head ${drag ? "reordering" : ""}`}
        style={{ gridTemplateColumns: template }}
        onContextMenu={(e) => {
          const key = (e.target as HTMLElement).closest<HTMLElement>("[data-col]")?.dataset.col;
          setMenuFor((key as ColumnKey) ?? null);
        }}
      >
        <span className="cell main">{count}</span>
        {columns.map((k) => (
          <span
            key={k}
            data-col={k}
            className={[
              "cell head-cell",
              `c-${k}`,
              drag === k ? "dragging" : "",
              drop?.key === k ? `drop-${drop.side}` : "",
            ].join(" ")}
            data-tip={drag ? undefined : "Drag to reorder; right-click for column options"}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              press.current = { key: k, x: e.clientX, id: e.pointerId };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const p = press.current;
              if (!p || p.id !== e.pointerId) return;
              if (!drag && Math.abs(e.clientX - p.x) < 5) return;
              if (!drag) setDrag(p.key);
              const t = targetAt(e.clientX, e.clientY);
              const next = t && t.key !== p.key ? t : null;
              if (next?.key !== drop?.key || next?.side !== drop?.side) setDrop(next);
            }}
            onPointerUp={(e) => {
              const p = press.current;
              if (p && drag && drop) setColumns(moveColumnTo(layout, p.key, drop.key, drop.side));
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                e.currentTarget.releasePointerCapture(e.pointerId);
              end();
            }}
            onPointerCancel={end}
            onLostPointerCapture={() => press.current && end()}
          >
            {COLUMNS[k].label}
          </span>
        ))}
      </div>
    </HeaderMenu>
  );
}

/** The list panel's width, measured. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function ProjectList() {
  const summary = useStore((s) => s.summary)!;
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const settings = useStore((s) => s.settings);
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const listRef = useRef<HTMLUListElement>(null);
  const layout = useStore((s) => s.columns);
  const [panelRef, width] = useWidth<HTMLElement>();
  const columns = useMemo(() => (width ? fitColumns(layout, width) : []), [layout, width]);
  const template = gridTemplate(columns);

  const list = useMemo(
    () => arrange(summary.projects, filters, settings.pins, settings.tags, settings.aliases),
    [summary, filters, settings.pins, settings.tags, settings.aliases],
  );
  const f = useMemo(() => facets(summary.projects, settings.tags), [summary, settings.tags]);
  const filtered = isFiltered(filters);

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
    <section className="panel list-panel glass" aria-label="Projects" ref={panelRef}>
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
          {(f.tags.length > 0 || filters.tags.length > 0 || filters.untagged) && (
            <TagFilter counts={f.tags} />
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
          <ColumnsMenu fitted={columns} />
          {filtered && (
            <button
              type="button"
              className="btn quiet small"
              onClick={() => setFilters(clearedFilters(filters))}
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
      <ListHead
        count={
          list.length === summary.projects.length
            ? plural(list.length, "project")
            : `${list.length} of ${summary.projects.length}`
        }
        columns={columns}
        template={template}
      />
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
              tags={settings.tags[p.id] ?? NO_TAGS}
              columns={columns}
              template={template}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
