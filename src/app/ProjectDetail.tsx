import {
  Code2,
  ExternalLink,
  FolderOpen,
  Pencil,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  SquareTerminal,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../core/api";
import { displayName, runSteps, statusOf, stepsText } from "../core/filter";
import type { ProjectDetail, ProjectSummary } from "../core/types";
import { ChangesTab, CommitsTab } from "./GitTabs";
import { Overview } from "./Overview";
import { useDisplayName, useStore, type Tab } from "./store";
import { DocsTab, HandoffTab, HistoryTab, PlanTab } from "./Tabs";
import { Empty, Spinner } from "./ui";

const NO_TAGS: string[] = [];

function TagEditor({ id }: { id: string }) {
  const tags = useStore((s) => s.settings.tags[id] ?? NO_TAGS);
  const setTags = useStore((s) => s.setTags);
  const allTags = useStore((s) => s.settings.tags);
  const tagFocus = useStore((s) => s.tagFocus);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!tagFocus) return;
    // After a closing menu has returned focus to its trigger.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [tagFocus]);
  const known = [...new Set(Object.values(allTags).flat())].filter((t) => !tags.includes(t)).sort();
  const add = () => {
    const t = draft.trim().replace(/^#/, "");
    if (t) setTags(id, [...tags, t]);
    setDraft("");
  };
  return (
    <div className="tags" aria-label="Personal tags">
      {tags.map((t) => (
        <span key={t} className="tag-chip">
          #{t}
          <button
            type="button"
            aria-label={`Remove tag ${t}`}
            data-tip="Remove tag"
            onClick={() =>
              setTags(
                id,
                tags.filter((x) => x !== t),
              )
            }
          >
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        ref={input}
        list="known-tags"
        className="tag-input"
        placeholder="+ tag"
        aria-label="Add a personal tag"
        value={draft}
        size={Math.max(5, draft.length + 1)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Escape") setDraft("");
        }}
        onBlur={add}
      />
      <datalist id="known-tags">
        {known.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </div>
  );
}

/** The project's displayed name; editing it sets an alias, and clearing it restores the folder name. */
function Title({ p }: { p: ProjectSummary }) {
  const name = useDisplayName(p);
  const setAlias = useStore((s) => s.setAlias);
  const aliasEdit = useStore((s) => s.aliasEdit);
  const editAlias = useStore((s) => s.editAlias);
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (aliasEdit !== p.id) return;
    editAlias(null);
    setDraft(name);
  }, [aliasEdit, p.id, name, editAlias]);
  const editing = draft !== null;
  // Opened from the row menu, the menu's close handler focuses the editor instead.
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const commit = () => {
    if (draft === null) return;
    if (draft.trim() !== name) setAlias(p.id, draft, p.name);
    setDraft(null);
  };

  if (draft !== null)
    return (
      <input
        ref={input}
        className="title-input"
        aria-label={`Alias for ${p.name}`}
        placeholder={p.name}
        value={draft}
        size={Math.max(8, draft.length + 1)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(null);
        }}
        onBlur={commit}
      />
    );
  return (
    <>
      <h2 onDoubleClick={() => setDraft(name)}>{name}</h2>
      <button
        type="button"
        className="icon-btn small title-edit"
        aria-label="Set alias"
        data-tip={name === p.name ? "Set alias" : `Set alias (folder: ${p.name})`}
        onClick={() => setDraft(name)}
      >
        <Pencil size={13} />
      </button>
    </>
  );
}

function Header({ p }: { p: ProjectSummary }) {
  const pins = useStore((s) => s.settings.pins);
  const togglePin = useStore((s) => s.togglePin);
  const act = useStore((s) => s.act);
  const loadDetail = useStore((s) => s.loadDetail);
  const loading = useStore((s) => s.details[p.id]?.loading);
  const pinned = pins.includes(p.id);
  const steps = runSteps(p.primaryCommands.find((g) => g.role === "run"));
  const run = steps.length > 0 ? stepsText(steps) : undefined;
  const status = statusOf(p);

  return (
    <div className="detail-head">
      <div className="title-row">
        <Title key={p.id} p={p} />
        <span className={`status s-${status}`}>{status}</span>
        <span className="path" data-tip={p.path}>
          {p.id}
        </span>
        <span className="spacer" />
        <button
          type="button"
          className="icon-btn"
          aria-label={pinned ? "Unpin" : "Pin to the top"}
          aria-pressed={pinned}
          data-tip={pinned ? "Unpin" : "Pin to the top"}
          onClick={() => togglePin(p.id)}
        >
          {pinned ? <PinOff size={16} /> : <Pin size={16} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Reload this project"
          data-tip="Reload this project"
          onClick={() => void loadDetail(p.id, true)}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? "spin" : ""} />
        </button>
      </div>
      {p.exists && (
        <div className="action-row">
          {run && (
            <button
              type="button"
              className="btn primary"
              data-tip={`Run ${run} in a new terminal`}
              onClick={() => void act(`Started ${run}`, () => api.runCommand(p.id, steps))}
            >
              <Play size={15} aria-hidden /> Run
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => void act("", () => api.openProject(p.id, "folder"))}
          >
            <FolderOpen size={15} aria-hidden /> Folder
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void act("", () => api.openProject(p.id, "editor"))}
          >
            <Code2 size={15} aria-hidden /> VS Code
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void act("", () => api.openProject(p.id, "terminal"))}
          >
            <SquareTerminal size={15} aria-hidden /> Terminal
          </button>
          {p.git.remoteUrl && (
            <button
              type="button"
              className="btn quiet"
              data-tip={p.git.remoteUrl}
              onClick={() => void act("", () => api.openRemote(p.id))}
            >
              <ExternalLink size={15} aria-hidden /> Remote
            </button>
          )}
          <TagEditor id={p.id} />
        </div>
      )}
    </div>
  );
}

const TABS: { key: Tab; label: string; count?: (d: ProjectDetail) => number | null }[] = [
  { key: "overview", label: "Overview" },
  { key: "plan", label: "Plan", count: (d) => d.plan?.tasks.filter((t) => !t.done).length ?? null },
  { key: "handoff", label: "Handoff" },
  { key: "history", label: "Decisions", count: (d) => d.history.length },
  { key: "commits", label: "Commits", count: (d) => d.summary.git.commitCount },
  { key: "changes", label: "Changes", count: (d) => d.changes.length },
  { key: "docs", label: "Docs", count: (d) => d.docs.length },
];

/**
 * A row that scrolls sideways without a visible scrollbar: marks which edges have hidden tabs (for
 * the fade), turns the mouse wheel into sideways scrolling, and keeps the selected tab in view.
 */
function useTabOverflow(selected: string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      el.toggleAttribute("data-more-start", el.scrollLeft > 1);
      el.toggleAttribute("data-more-end", el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    el.addEventListener("wheel", wheel, { passive: false });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
      el.removeEventListener("wheel", wheel);
    };
  });
  useEffect(() => {
    ref.current
      ?.querySelector<HTMLElement>(`[data-tab="${selected}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);
  return ref;
}

export function ProjectDetailPane() {
  const selected = useStore((s) => s.selected);
  const summary = useStore((s) => s.summary);
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const state = useStore((s) => (selected ? s.details[selected] : undefined));
  const loadDetail = useStore((s) => s.loadDetail);
  const p = summary?.projects.find((x) => x.id === selected);
  const aliases = useStore((s) => s.settings.aliases);
  const tabsRef = useTabOverflow(tab);

  useEffect(() => {
    if (selected) void loadDetail(selected);
  }, [selected, loadDetail]);

  if (!p) {
    return (
      <section className="panel detail-panel glass center" aria-label="Project">
        <Empty title="Select a project">
          Pick a project on the left to see its plan, handoff, history, commits and commands.
        </Empty>
      </section>
    );
  }
  const d = state?.data;
  return (
    <section className="panel detail-panel glass" aria-label={displayName(p, aliases)}>
      <Header p={d?.summary ?? p} />
      {!p.exists ? (
        <div className="tab-body">
          <Empty title="The folder is missing">
            PROJECTS.md lists <code>{p.index?.path}</code>, but there is no such folder. Notes:{" "}
            {p.index?.notes || "none"}.
          </Empty>
        </div>
      ) : (
        <>
          <div className="tabs" role="tablist" aria-label="Project views" ref={tabsRef}>
            {TABS.map((t) => {
              const n = d && t.count ? t.count(d) : null;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  data-tab={t.key}
                  className={tab === t.key ? "on" : ""}
                  onClick={() => setTab(t.key)}
                >
                  {t.label}
                  {n != null && n > 0 && <span className="count">{n}</span>}
                </button>
              );
            })}
          </div>
          <div className="tab-body" role="tabpanel">
            {state?.error && <Empty title="This project could not be read">{state.error}</Empty>}
            {!d && !state?.error && <Spinner label="Reading the project" />}
            {d && tab === "overview" && <Overview d={d} />}
            {d && tab === "plan" && <PlanTab d={d} />}
            {d && tab === "handoff" && <HandoffTab d={d} />}
            {d && tab === "history" && <HistoryTab d={d} />}
            {d && tab === "commits" && <CommitsTab d={d} />}
            {d && tab === "changes" && <ChangesTab d={d} />}
            {d && tab === "docs" && <DocsTab d={d} />}
          </div>
        </>
      )}
    </section>
  );
}
