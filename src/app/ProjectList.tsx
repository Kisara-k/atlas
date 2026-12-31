import { ArrowDown, ArrowUp, GitBranch, Pin } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import {
  COLUMNS,
  fitColumns,
  gridTemplate,
  moveColumnTo,
  type ColumnKey,
  type RowSpace,
} from "../core/columns";
import {
  arrange,
  categoryLabel,
  clearedFilters,
  facets,
  isFiltered,
  SORTS,
  visibleProjects,
  type SortKey,
} from "../core/filter";
import { plural, relative, stamp } from "../core/format";
import type { ProjectSummary } from "../core/types";
import { ToggleBar } from "../theme-kit/ui/ToggleBar";
import { CategoriesMenu } from "./CategoriesMenu";
import { ColumnsMenu, HeaderMenu, menuKey, RowMenu, TagFilter } from "./ListMenus";
import { countOptions, Select } from "./Select";
import { useDisplayName, useStore } from "./store";
import { Tags } from "./Tags";
import { Empty, Sparkline } from "./ui";

function GitState({ p }: { p: ProjectSummary }) {
  const g = p.git;
  if (!p.exists) return <span className="muted">Missing</span>;
  if (!g.isRepo) return <span className="muted">No Git</span>;
  return (
    <span className="git-state">
      <span className="branch" data-tooltip={g.upstream ? `Tracks ${g.upstream}` : "No upstream branch"}>
        <GitBranch size={13} aria-hidden />
        <span className="branch-name truncate">{g.branch ?? "detached"}</span>
      </span>
      {g.changes.total > 0 && (
        <span className="badge warn" data-tooltip={`${plural(g.changes.total, "uncommitted file")}`}>
          {g.changes.total}
        </span>
      )}
      {g.ahead > 0 && (
        <span className="ab" data-tooltip={`${plural(g.ahead, "commit")} not pushed`}>
          <ArrowUp size={12} aria-hidden />
          {g.ahead}
        </span>
      )}
      {g.behind > 0 && (
        <span
          className="ab"
          data-tooltip={`${plural(g.behind, "commit")} behind upstream (as of the last fetch)`}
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
    <span className="plan-cell" data-tooltip={tip}>
      {plan.milestonesTotal > 0 && (
        <span className="ms">
          {plan.milestonesDone}/{plan.milestonesTotal}
        </span>
      )}
      {plan.tasksOpen > 0 && <span className="open">{plan.tasksOpen} open</span>}
    </span>
  );
}

function RowTags({ id }: { id: string }) {
  const editTags = useStore((s) => s.editTags);
  const adding = useStore((s) => s.tagEdit === id);
  return (
    <Tags
      id={id}
      adding={adding}
      onAdding={(on) => {
        // When closing, another row may have opened its own field meanwhile.
        if (on) editTags(id);
        else if (useStore.getState().tagEdit === id) editTags(null);
      }}
    />
  );
}

function Cell({ k, p }: { k: ColumnKey; p: ProjectSummary }) {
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
          <RowTags id={p.id} />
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
        <span className="cell c-time" data-tooltip={p.lastActivity ? stamp(p.lastActivity) : undefined}>
          {p.lastActivity ? relative(p.lastActivity) : "-"}
        </span>
      );
  }
}

function Row({
  p,
  selected,
  pinned,
  columns,
  template,
}: {
  p: ProjectSummary;
  selected: boolean;
  pinned: boolean;
  columns: ColumnKey[];
  template: string;
}) {
  const select = useStore((s) => s.select);
  const attention = p.flags.filter((f) => f.level !== "info");
  const inlineTags = !columns.includes("tags");
  const name = useDisplayName(p);
  const aliased = name !== p.name;
  return (
    <li>
      {/* The name is the row's button, since the tags hold buttons of their own. */}
      <RowMenu p={p}>
        <div
          className={`project-row pressable ${selected ? "selected" : ""} ${p.exists ? "" : "gone"}`}
          onClick={() => select(p.id)}
          onKeyDown={menuKey}
          style={{ gridTemplateColumns: template }}
        >
          <span className="cell main">
            <span className="line1">
              {pinned && <Pin size={12} className="pin" aria-label="Pinned" />}
              <button
                type="button"
                className="name truncate"
                aria-current={selected ? "true" : undefined}
                aria-haspopup="menu"
                data-id={p.id}
                data-tooltip={aliased ? `Folder: ${p.name}` : undefined}
              >
                {name}
              </button>
              <span className="badge mini">{categoryLabel(p.category)}</span>
              {attention.length > 0 && (
                <span
                  className={`dot ${attention.some((f) => f.level === "bad") ? "danger" : "warn"}`}
                  data-tooltip={attention.map((f) => f.label).join("\n")}
                  aria-label={attention.map((f) => f.label).join(", ")}
                />
              )}
            </span>
            <span className="line2">
              {p.stack.slice(0, 3).map((s) => (
                <span key={s} className="badge mini">
                  {s}
                </span>
              ))}
              {inlineTags && <RowTags id={p.id} />}
              <span className="desc truncate">{p.description}</span>
            </span>
          </span>
          {columns.map((k) => (
            <Cell key={k} k={k} p={p} />
          ))}
        </div>
      </RowMenu>
    </li>
  );
}

/** Header cells; each optional column can be dragged onto another to reorder. */
function ListHead({
  ref,
  count,
  columns,
  template,
}: {
  ref: Ref<HTMLDivElement>;
  count: string;
  columns: ColumnKey[];
  template: string;
}) {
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
        ref={ref}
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
            data-tooltip={drag ? undefined : "Drag to reorder; right-click for column options"}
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

/** The room in a row, measured on the list's header, which has the rows' padding and gaps. Density and text
 * size change the header's own size, so they are noticed as a new width is. */
function useRowSpace() {
  const ref = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<RowSpace | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const style = getComputedStyle(el);
      setSpace({
        width: e.contentRect.width,
        gap: parseFloat(style.columnGap),
        textScale: Number(style.getPropertyValue("--ui-text-scale")),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, space] as const;
}

export function ProjectList() {
  const summary = useStore((s) => s.summary)!;
  const hidden = useStore((s) => s.hiddenCategories);
  const projects = useMemo(() => visibleProjects(summary.projects, hidden), [summary, hidden]);
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const settings = useStore((s) => s.settings);
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const listRef = useRef<HTMLUListElement>(null);
  const layout = useStore((s) => s.columns);
  const [headRef, space] = useRowSpace();
  const columns = useMemo(() => (space ? fitColumns(layout, space) : []), [layout, space]);
  const template = gridTemplate(columns);

  const list = useMemo(
    () => arrange(projects, filters, settings.pins, settings.tags, settings.aliases),
    [projects, filters, settings.pins, settings.tags, settings.aliases],
  );
  const f = useMemo(() => facets(projects, settings.tags), [projects, settings.tags]);
  const filtered = isFiltered(filters);

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return; // the tag field's own arrows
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
    <section className="panel list-panel card flush" aria-label="Projects">
      <div className="filters">
        <div className="category-bar">
          <ToggleBar
            aria-label="Category"
            value={filters.category}
            onChange={(c) => setFilters({ category: filters.category === c ? "" : c })}
            options={[
              { value: "", label: `All ${projects.length}` },
              ...f.categories.map(([c, n]) => ({ value: c, label: `${c} ${n}` })),
            ]}
          />
          <CategoriesMenu projects={summary.projects} />
        </div>
        <div className="filter-row">
          <Select
            label="Attention"
            all="Any state"
            value={filters.attention}
            onChange={(v) => setFilters({ attention: v })}
            options={f.attention
              .filter((a) => a.count > 0 || a.key === filters.attention)
              .map((a) => ({ value: a.key, label: a.label, count: a.count }))}
          />
          <Select
            label="Status"
            all="Any status"
            value={filters.status}
            onChange={(v) => setFilters({ status: v })}
            options={countOptions(f.statuses)}
          />
          <Select
            label="Stack"
            all="Any stack"
            value={filters.stack}
            onChange={(v) => setFilters({ stack: v })}
            options={countOptions(f.stacks)}
          />
          {(f.tags.length > 0 || filters.tags.length > 0 || filters.untagged) && (
            <TagFilter counts={f.tags} />
          )}
          <span className="muted sort-label" aria-hidden>
            Sort
          </span>
          <Select
            label="Sort by"
            value={filters.sort}
            onChange={(v) => setFilters({ sort: v as SortKey })}
            options={SORTS.map((s) => ({ value: s.key, label: s.label }))}
          />
          <ColumnsMenu fitted={columns} />
          {filtered && (
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setFilters(clearedFilters(filters))}
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
      <ListHead
        ref={headRef}
        count={
          list.length === projects.length
            ? plural(list.length, "project")
            : `${list.length} of ${projects.length}`
        }
        columns={columns}
        template={template}
      />
      {list.length === 0 ? (
        projects.length === 0 && summary.projects.length > 0 ? (
          <Empty title="Every category is hidden">Show one from the eye menu above.</Empty>
        ) : (
          <Empty title="No project matches">Change or clear the filters.</Empty>
        )
      ) : (
        <ul className="rows" ref={listRef} onKeyDown={onKey}>
          {list.map((p) => (
            <Row
              key={p.id}
              p={p}
              selected={p.id === selected}
              pinned={settings.pins.includes(p.id)}
              columns={columns}
              template={template}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
