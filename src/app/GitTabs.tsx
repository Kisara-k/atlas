import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "../core/api";
import { relative, stamp } from "../core/format";
import type { CommitDiff, FileChange, ProjectDetail, TextDiff } from "../core/types";
import { useStore } from "./store";
import { CopyButton, DiffView, Empty, Spinner, TypeChip } from "./ui";

function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: string }>({ key: null });
  useEffect(() => {
    if (!key) return;
    let live = true;
    setState({ key });
    load()
      .then((data) => live && setState({ key, data }))
      .catch((e) => live && setState({ key, error: errorText(e) }));
    return () => {
      live = false;
    };
    // `load` changes with `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { key };
}

export function CommitsTab({ d }: { d: ProjectDetail }) {
  const focus = useStore((s) => s.focusCommit);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [open, setOpen] = useState<string | null>(focus ?? d.commits[0]?.hash ?? null);
  const id = d.summary.id;
  const diff = useLoad<CommitDiff>(open, () => api.commitDiff(id, open!));

  useEffect(() => {
    if (focus) {
      setOpen(focus);
      document.querySelector(`[data-hash="${focus}"]`)?.scrollIntoView({ block: "center" });
    }
  }, [focus]);

  const kinds = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of d.commits) if (c.kind) m.set(c.kind, (m.get(c.kind) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [d.commits]);
  const q = query.trim().toLowerCase();
  const list = d.commits.filter(
    (c) =>
      (!kind || c.kind === kind) &&
      (!q ||
        c.subject.toLowerCase().includes(q) ||
        c.hash.startsWith(q) ||
        c.author.toLowerCase().includes(q)),
  );
  if (d.commits.length === 0) return <Empty title="No commits yet" />;

  const selected = d.commits.find((c) => c.hash === open);
  return (
    <div className="split">
      <div className="split-list">
        <div className="list-tools">
          <input
            type="search"
            className="input"
            placeholder="Filter commits"
            aria-label="Filter commits"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {kinds.length > 0 && (
            <label className={`select ${kind ? "set" : ""}`}>
              <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Commit type">
                <option value="">All types</option>
                {kinds.map(([k, n]) => (
                  <option key={k} value={k}>
                    {k} ({n})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <ul className="commits">
          {list.map((c) => (
            <li key={c.hash}>
              <button
                type="button"
                data-hash={c.hash}
                className={`commit ${open === c.hash ? "selected" : ""}`}
                onClick={() => setOpen(c.hash)}
              >
                <span className="commit-top">
                  <TypeChip kind={c.kind} breaking={c.breaking} />
                  {c.scope && <span className="scope">{c.scope}</span>}
                  <span className="spacer" />
                  <span className="when" data-tip={stamp(c.time)}>
                    {relative(c.time)}
                  </span>
                </span>
                <span className="subject">{c.kind ? c.subject.replace(/^[^:]+:\s*/, "") : c.subject}</span>
                <span className="commit-meta">
                  <span className="mono">{c.hash.slice(0, 7)}</span> {c.author}
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 && <Empty title="No commit matches" />}
        </ul>
        {d.commits.length >= 400 && <p className="muted small pad">Showing the latest 400 commits.</p>}
      </div>
      <div className="split-view">
        {!selected && <Empty title="Select a commit" />}
        {selected && (
          <div className="commit-view">
            <div className="commit-head">
              <span className="mono">{selected.hash.slice(0, 10)}</span>
              <CopyButton text={selected.hash} label="Copy commit id" />
              <span className="muted">
                {selected.author}, {stamp(selected.time)}
              </span>
            </div>
            {diff.error && <Empty title="The diff could not be read">{diff.error}</Empty>}
            {!diff.data && !diff.error && <Spinner />}
            {diff.data && (
              <>
                <pre className="message">{diff.data.message}</pre>
                <ul className="files">
                  {diff.data.files.map((f) => (
                    <li key={f.path}>
                      <span className={`fs fs-${f.status}`}>{f.status}</span>
                      <span className="file-path">{f.path}</span>
                      <span className="numstat">
                        {f.additions != null ? (
                          <>
                            <span className="add">+{f.additions}</span>{" "}
                            <span className="del">-{f.deletions}</span>
                          </>
                        ) : (
                          <span className="muted">binary</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <DiffView patch={diff.data.patch} truncated={diff.data.truncated} />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const KIND_LETTER: Record<FileChange["kind"], string> = {
  modified: "M",
  added: "A",
  deleted: "D",
  renamed: "R",
  untracked: "?",
  conflicted: "U",
};

export function ChangesTab({ d }: { d: ProjectDetail }) {
  const [open, setOpen] = useState<string | null>(d.changes[0]?.path ?? null);
  const id = d.summary.id;
  const file = d.changes.find((c) => c.path === open);
  const diff = useLoad<TextDiff>(open, () =>
    file?.kind === "deleted" && file.unstaged === "D" && file.staged === "."
      ? api.fileDiff(id, open!, false)
      : api.fileDiff(id, open!, file?.kind === "untracked"),
  );
  if (!d.summary.git.isRepo) return <Empty title="Not a Git repository" />;
  if (d.changes.length === 0) return <Empty title="Working tree clean">Nothing uncommitted.</Empty>;
  return (
    <div className="split">
      <ul className="split-list files changes">
        {d.changes.map((c) => (
          <li key={c.path}>
            <button
              type="button"
              className={`change ${open === c.path ? "selected" : ""}`}
              onClick={() => setOpen(c.path)}
            >
              <span className={`fs fs-${KIND_LETTER[c.kind]}`} data-tip={c.kind}>
                {KIND_LETTER[c.kind]}
              </span>
              <span className="file-path" data-tip={c.origPath ? `from ${c.origPath}` : undefined}>
                {c.path}
              </span>
              {c.staged !== "." && c.kind !== "untracked" && <span className="staged">staged</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="split-view">
        {diff.error && <Empty title="The diff could not be read">{diff.error}</Empty>}
        {!diff.data && !diff.error && open && <Spinner />}
        {diff.data && <DiffView patch={diff.data.patch} truncated={diff.data.truncated} />}
      </div>
    </div>
  );
}
