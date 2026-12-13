import { CheckCircle2, Circle, ExternalLink, FileText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "../core/api";
import { relative, stamp } from "../core/format";
import type { ProjectDetail, Task } from "../core/types";
import { useStore } from "./store";
import { Chip, Empty, Markdown, Spinner } from "./ui";

function milestoneTone(status: string): string {
  const w = status.toLowerCase().split(/\W/)[0];
  return w === "done" || w === "complete" ? "ok" : w === "active" ? "accent" : "";
}

/** A document loaded on demand and rendered, with links to other documents followed in place. */
function DocReader({ id, path, onDoc }: { id: string; path: string; onDoc: (p: string) => void }) {
  const [state, setState] = useState<{ path: string; text?: string; error?: string }>({ path });
  const act = useStore((s) => s.act);
  useEffect(() => {
    let live = true;
    api
      .readDoc(id, path)
      .then((text) => live && setState({ path, text }))
      .catch((e) => live && setState({ path, error: errorText(e) }));
    return () => {
      live = false;
    };
  }, [id, path]);
  const current = state.path === path ? state : { path };
  return (
    <article className="reader">
      <div className="reader-head">
        <FileText size={14} aria-hidden />
        <span className="reader-path">{path}</span>
        <span className="spacer" />
        <button
          type="button"
          className="btn quiet small"
          onClick={() => void act("", () => api.openFile(id, path, false))}
        >
          <ExternalLink size={13} aria-hidden /> Open
        </button>
      </div>
      {current.error && <Empty title="The document could not be read">{current.error}</Empty>}
      {!current.text && !current.error && <Spinner />}
      {current.text != null && <Markdown text={stripFrontMatter(current.text)} from={path} onDoc={onDoc} />}
    </article>
  );
}

function stripFrontMatter(text: string): string {
  if (!text.startsWith("---\n")) return text;
  const end = text.indexOf("\n---", 4);
  return end < 0 ? text : text.slice(end + 4);
}

export function PlanTab({ d }: { d: ProjectDetail }) {
  const plan = d.plan;
  const [showDone, setShowDone] = useState(true);
  const groups = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of plan?.tasks ?? []) {
      if (!showDone && t.done) continue;
      const key = `${t.section}|${t.source}`;
      m.set(key, [...(m.get(key) ?? []), t]);
    }
    return [...m.entries()];
  }, [plan, showDone]);
  if (!plan) return <Empty title="No plan">This project has no docs/PLAN.md.</Empty>;
  const other = plan.sections.filter((s) => {
    const t = s.title.toLowerCase();
    return (
      !t.startsWith("milestones") && !s.body.includes("- [ ]") && !s.body.includes("- [x]") && s.body.trim()
    );
  });
  const done = plan.tasks.filter((t) => t.done).length;
  return (
    <div className="stack-gap">
      <div className="meta-line">
        {plan.status && <Chip tone={plan.status === "active" ? "accent" : ""}>{plan.status}</Chip>}
        {plan.updated && <span className="muted">updated {plan.updated}</span>}
      </div>
      {plan.milestones.length > 0 && (
        <section className="card">
          <h3>Milestones</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Goal</th>
                <th>Covers</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {plan.milestones.map((m) => (
                <tr key={m.id}>
                  <td className="mono">{m.id}</td>
                  <td>
                    <Markdown className="inline" text={m.goal} />
                  </td>
                  <td className="muted small">{m.covers}</td>
                  <td>
                    <Chip tone={milestoneTone(m.status)} tip={m.status}>
                      {m.status.split(/\s\(/)[0]}
                    </Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="card">
        <div className="card-head">
          <h3>Tasks</h3>
          <span className="muted small">
            {plan.tasks.length - done} open, {done} done
          </span>
          <span className="spacer" />
          {done > 0 && (
            <button type="button" className="btn quiet small" onClick={() => setShowDone(!showDone)}>
              {showDone ? "Hide done" : "Show done"}
            </button>
          )}
        </div>
        {plan.tasks.length === 0 && (
          <p className="muted">
            No task checkboxes in the plan. Finished work is recorded in the handoff and history.
          </p>
        )}
        {groups.map(([key, tasks]) => {
          const [section, source] = key.split("|");
          return (
            <div key={key} className="task-group">
              <p className="task-section">
                {section || "Tasks"}
                {source !== "docs/PLAN.md" && <span className="muted"> in {source}</span>}
              </p>
              <ul className="tasks">
                {tasks.map((t, i) => (
                  <li key={i} className={t.done ? "done" : ""}>
                    {t.done ? (
                      <CheckCircle2 size={15} className="ok-text" aria-label="Done" />
                    ) : (
                      <Circle size={15} aria-label="Open" />
                    )}
                    <span className="task-body">
                      <span className="task-title">
                        {t.id && <span className="mono task-id">{t.id}</span>}
                        <Markdown className="inline" text={t.title} />
                      </span>
                      {t.detail && <Markdown className="task-detail" text={t.detail} />}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
      {other.map((s) => (
        <section key={s.title} className="card">
          <h3>{s.title}</h3>
          <Markdown text={s.body} from="docs/PLAN.md" />
        </section>
      ))}
    </div>
  );
}

const STATE_ORDER = ["unverified", "reported", "proposed", "unknown", "other", "verified"];

export function HandoffTab({ d }: { d: ProjectDetail }) {
  const h = d.handoff;
  if (!h) return <Empty title="No handoff">This project has no docs/HANDOFF.md.</Empty>;
  const state = [...h.state].sort((a, b) => STATE_ORDER.indexOf(a.status) - STATE_ORDER.indexOf(b.status));
  const rest = h.sections.filter((s) => !s.title.toLowerCase().startsWith("state") && s.body.trim());
  return (
    <div className="stack-gap">
      <div className="meta-line">
        {h.updated && <span>Updated {h.updated}</span>}
        {h.branch && <Chip>{h.branch}</Chip>}
      </div>
      {state.length > 0 && (
        <section className="card">
          <h3>State</h3>
          <ul className="state-items">
            {state.map((s, i) => (
              <li key={i}>
                <span className={`state-chip st-${s.status}`} data-tip={s.label || undefined}>
                  {s.status === "other" ? s.label || "note" : s.status}
                </span>
                <Markdown className="state-text" text={s.text} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {rest.map((s) => (
        <section key={s.title} className="card">
          <h3>{s.title}</h3>
          <Markdown text={s.body} from="docs/HANDOFF.md" />
        </section>
      ))}
    </div>
  );
}

export function HistoryTab({ d }: { d: ProjectDetail }) {
  const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState("");
  const kinds = [...new Set(d.history.map((h) => h.kind))];
  if (d.history.length === 0)
    return <Empty title="No history records">docs/history/INDEX.md lists no records.</Empty>;
  const list = [...d.history].reverse().filter((h) => !kind || h.kind === kind);
  return (
    <div className="split">
      <div className="split-list">
        {kinds.length > 1 && (
          <div className="segmented small" role="group" aria-label="Kind">
            <button type="button" className={!kind ? "on" : ""} onClick={() => setKind("")}>
              All
            </button>
            {kinds.map((k) => (
              <button key={k} type="button" className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
                {k}
              </button>
            ))}
          </div>
        )}
        <ul className="records">
          {list.map((h) => (
            <li key={h.path || h.title}>
              <button
                type="button"
                className={`record ${open === h.path ? "selected" : ""}`}
                onClick={() => setOpen(h.path)}
                disabled={!h.path}
              >
                <span className="record-top">
                  <span className="mono muted">{h.date}</span>
                  <span className={`kind-chip kd-${h.kind}`}>{h.kind}</span>
                </span>
                <span className="record-title">{h.title}</span>
                <span className="record-summary">{h.summary}</span>
                {h.tags.length > 0 && (
                  <span className="record-tags">
                    {h.tags.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="split-view">
        {open ? (
          <DocReader id={d.summary.id} path={open} onDoc={setOpen} />
        ) : (
          <Empty title="Select a record">
            Its full text, with context, alternatives and consequences, opens here.
          </Empty>
        )}
      </div>
    </div>
  );
}

export function DocsTab({ d }: { d: ProjectDetail }) {
  const [open, setOpen] = useState<string | null>(
    d.docs.find((x) => x.path === "README.md")?.path ?? d.docs[0]?.path ?? null,
  );
  if (d.docs.length === 0) return <Empty title="No Markdown documents" />;
  let lastDir = "";
  return (
    <div className="split">
      <ul className="split-list doc-list">
        {d.docs.map((doc) => {
          const dir = doc.path.includes("/") ? doc.path.slice(0, doc.path.lastIndexOf("/")) : "";
          const head = dir !== lastDir ? dir : null;
          lastDir = dir;
          return (
            <li key={doc.path}>
              {head && <p className="doc-dir">{head}/</p>}
              <button
                type="button"
                className={`doc ${open === doc.path ? "selected" : ""}`}
                onClick={() => setOpen(doc.path)}
                data-tip={`${doc.path}\nchanged ${stamp(doc.modified)}`}
              >
                <span className="doc-title">{doc.title}</span>
                <span className="doc-meta">
                  {doc.path.split("/").pop()} <span className="muted">{relative(doc.modified)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="split-view">{open && <DocReader id={d.summary.id} path={open} onDoc={setOpen} />}</div>
    </div>
  );
}
