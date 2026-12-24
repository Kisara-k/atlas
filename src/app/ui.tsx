import { Check, Copy, LoaderCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api } from "../core/api";
import type { AppLook, Flag } from "../core/types";
import { toneAt } from "../design/tones";
import { useStore } from "./store";

/** The icons and names of these projects, by project id. */
export function useLooks(ids: string[]): Record<string, AppLook> {
  const [looks, setLooks] = useState<Record<string, AppLook>>({});
  const list = ids.join("\n");
  useEffect(() => {
    let live = true;
    const wanted = list.split("\n").filter(Boolean);
    api
      .appLooks(wanted)
      .then((found) => live && setLooks(Object.fromEntries(wanted.map((id, i) => [id, found[i]]))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [list]);
  return looks;
}

/** An app's icon, or its first letter; `--app-size` around it sets the size. */
export function AppIcon({ look, name }: { look?: AppLook; name: string }) {
  if (look?.icon) return <img className="app-icon" src={look.icon} alt="" draggable={false} />;
  return (
    <span className="app-icon app-letter" style={{ color: toneAt(name.length) }} aria-hidden>
      {name.charAt(0)}
    </span>
  );
}

export function Chip({ children, tone, tip }: { children: ReactNode; tone?: string; tip?: string }) {
  return (
    <span className={`badge ${tone ?? ""}`} data-tooltip={tip}>
      {children}
    </span>
  );
}

export function FlagChip({ flag }: { flag: Flag }) {
  return <span className={`badge ${flag.level === "bad" ? "danger" : flag.level}`}>{flag.label}</span>;
}

/** Conventional Commit type as a small colored label. */
export function TypeChip({ kind, breaking }: { kind: string | null; breaking?: boolean }) {
  if (!kind) return null;
  return (
    <span
      className={`badge mini type-label t-${kind}`}
      data-tooltip={breaking ? "Breaking change" : undefined}
    >
      {kind}
      {breaking ? "!" : ""}
    </span>
  );
}

/** Weekly commit bars, oldest left. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <span className="spark" role="img" aria-label={`${total} commits in 12 weeks`} data-tooltip={label}>
      {values.map((v, i) => (
        <span
          key={i}
          className={v ? "bar on" : "bar"}
          style={{ height: `${v ? 18 + (v / max) * 82 : 10}%` }}
        />
      ))}
    </span>
  );
}

export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <span className="progress" role="img" aria-label={`${done} of ${total}`}>
      <span style={{ width: `${pct}%` }} />
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="spinner" role="status">
      <LoaderCircle size={16} className="spin" aria-hidden />
      {label && <span>{label}</span>}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <div className="empty-text">{children}</div>}
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost icon small"
      aria-label={label ?? `Copy ${text}`}
      data-tooltip={done ? "Copied" : "Copy"}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        window.setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}

/** Resolves a relative link inside a document to a project-relative path. */
export function resolveLink(from: string, href: string): string {
  const base = from.split("/").slice(0, -1);
  for (const part of href.split("#")[0].split("/")) {
    if (part === "..") base.pop();
    else if (part && part !== ".") base.push(part);
  }
  return base.join("/");
}

/**
 * Markdown without raw HTML. Web links open in the browser; links to other Markdown files of the
 * project call `onDoc` with the resolved path.
 */
export function Markdown({
  text,
  from = "",
  onDoc,
  className,
}: {
  text: string;
  from?: string;
  onDoc?: (path: string) => void;
  className?: string;
}) {
  const act = useStore((s) => s.act);
  return (
    <div className={`md ${className ?? ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const h = href ?? "";
            const web = /^https?:\/\//.test(h);
            const doc = !web && /\.md(#.*)?$/i.test(h) && !!onDoc;
            return (
              <a
                href={h}
                className={web || doc ? "" : "dead-link"}
                onClick={(e) => {
                  e.preventDefault();
                  if (web) void act("", () => api.openUrl(h));
                  else if (doc) onDoc?.(resolveLink(from, h));
                }}
                data-tooltip={web ? h : doc ? `Open ${resolveLink(from, h)}` : undefined}
              >
                {children}
              </a>
            );
          },
          img: ({ alt }) => <span className="md-img">[image{alt ? `: ${alt}` : ""}]</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

/** Unified diff with line colours, hunk headers and file headers. */
export function DiffView({ patch, truncated }: { patch: string; truncated?: boolean }) {
  if (!patch.trim()) return <Empty title="No textual changes" />;
  const lines = patch.split("\n");
  return (
    <div className="diff" role="region" aria-label="Diff">
      <pre>
        {lines.map((l, i) => {
          let cls = "";
          if (l.startsWith("diff --git") || l.startsWith("new file") || l.startsWith("Binary"))
            cls = "d-file";
          else if (l.startsWith("+++") || l.startsWith("---") || l.startsWith("index ")) cls = "d-meta";
          else if (l.startsWith("@@")) cls = "d-hunk";
          else if (l.startsWith("+")) cls = "d-add";
          else if (l.startsWith("-")) cls = "d-del";
          return (
            <span key={i} className={`d-line ${cls}`}>
              {l || " "}
              {"\n"}
            </span>
          );
        })}
      </pre>
      {truncated && <p className="diff-cut">The diff is cut off here; open it in Git for the rest.</p>}
    </div>
  );
}
