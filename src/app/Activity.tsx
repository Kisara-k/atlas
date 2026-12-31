import { useMemo, useState } from "react";
import { categoryOf, displayName } from "../core/filter";
import { dayKey, dayLabel, plural, stamp } from "../core/format";
import type { ActivityCommit } from "../core/types";
import { toneAt } from "../design/tones";
import { useStore } from "./store";
import { Empty, Spinner, TypeChip } from "./ui";

const DAY = 86400;
const WEEKS = 53;

function Calendar({
  counts,
  selected,
  onPick,
}: {
  counts: Map<string, number>;
  selected: string;
  onPick: (k: string) => void;
}) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const end = today.getTime() / 1000;
  // Columns are weeks starting Monday; the last column holds today.
  const weekday = (today.getDay() + 6) % 7;
  const start = end - (WEEKS - 1) * 7 * DAY - weekday * DAY;
  const max = Math.max(1, ...counts.values());
  const cells = [];
  const months: { col: number; label: string }[] = [];
  let lastMonth = -1;
  for (let w = 0; w < WEEKS; w++) {
    for (let dIdx = 0; dIdx < 7; dIdx++) {
      const t = start + (w * 7 + dIdx) * DAY;
      if (t > end + DAY / 2) continue;
      const key = dayKey(t);
      const n = counts.get(key) ?? 0;
      const level = n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4));
      const date = new Date(t * 1000);
      if (dIdx === 0 && date.getMonth() !== lastMonth) {
        lastMonth = date.getMonth();
        months.push({ col: w, label: date.toLocaleDateString("en-GB", { month: "short" }) });
      }
      cells.push(
        <button
          key={key}
          type="button"
          className={`day l${level} ${selected === key ? "picked" : ""}`}
          style={{ gridColumn: w + 1, gridRow: dIdx + 1 }}
          data-tooltip={`${plural(n, "commit")}, ${dayLabel(key)}`}
          aria-label={`${plural(n, "commit")} on ${key}`}
          onClick={() => onPick(selected === key ? "" : key)}
        />,
      );
    }
  }
  return (
    <div className="calendar-wrap">
      <div className="months" style={{ gridTemplateColumns: `repeat(${WEEKS}, 1fr)` }}>
        {months.map((m) => (
          <span key={m.col} style={{ gridColumn: m.col + 1 }}>
            {m.label}
          </span>
        ))}
      </div>
      <div className="commit-calendar" style={{ gridTemplateColumns: `repeat(${WEEKS}, 1fr)` }}>
        {cells}
      </div>
    </div>
  );
}

export function Activity() {
  const all = useStore((s) => s.activity);
  const hidden = useStore((s) => s.hiddenCategories);
  const activity = useMemo(
    () => all && all.filter((a) => !hidden.includes(categoryOf(a.projectId))),
    [all, hidden],
  );
  const error = useStore((s) => s.activityError);
  const openCommit = useStore((s) => s.openCommit);
  const aliases = useStore((s) => s.settings.aliases);
  const [picked, setProject] = useState("");
  // A project whose category was hidden no longer narrows the view.
  const project = hidden.includes(categoryOf(picked)) ? "" : picked;
  const [day, setDay] = useState("");
  const [limit, setLimit] = useState(200);

  const scoped = useMemo(
    () => (activity ?? []).filter((a) => !project || a.projectId === project),
    [activity, project],
  );
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of scoped) {
      const k = dayKey(a.commit.time);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [scoped]);
  const projects = useMemo(() => {
    const m = new Map<string, { name: string; n: number; last: number }>();
    for (const a of activity ?? []) {
      const cur = m.get(a.projectId) ?? {
        name: displayName({ id: a.projectId, name: a.projectName }, aliases),
        n: 0,
        last: 0,
      };
      cur.n++;
      cur.last = Math.max(cur.last, a.commit.time);
      m.set(a.projectId, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].last - a[1].last);
  }, [activity, aliases]);

  const tone = (id: string) => toneAt(projects.findIndex(([p]) => p === id));

  if (error)
    return (
      <div className="card flush fill center">
        <Empty title="Activity could not be read">{error}</Empty>
      </div>
    );
  if (!activity)
    return (
      <div className="card flush fill center">
        <Spinner label="Reading commit history" />
      </div>
    );

  const feed = scoped.filter((a) => !day || dayKey(a.commit.time) === day);
  const shown = feed.slice(0, limit);
  const groups: [string, ActivityCommit[]][] = [];
  for (const a of shown) {
    const k = dayKey(a.commit.time);
    const last = groups[groups.length - 1];
    if (last && last[0] === k) last[1].push(a);
    else groups.push([k, [a]]);
  }
  const now = Date.now() / 1000;
  const week = scoped.filter((a) => now - a.commit.time < 7 * DAY).length;
  const month = scoped.filter((a) => now - a.commit.time < 30 * DAY).length;
  const activeDays = counts.size;

  return (
    <main className="activity">
      <section className="card flush panel calendar-panel">
        <div className="card-head">
          <h2>Commits over the last year</h2>
          <span className="spacer" />
          <span className="kpi">
            <b>{week}</b> this week
          </span>
          <span className="kpi">
            <b>{month}</b> in 30 days
          </span>
          <span className="kpi">
            <b>{scoped.length}</b> in a year, on {plural(activeDays, "day")}
          </span>
        </div>
        <Calendar counts={counts} selected={day} onPick={setDay} />
      </section>
      <div className="activity-body">
        <aside className="card flush panel project-filter" aria-label="Projects">
          <button type="button" className={`pf ${!project ? "selected" : ""}`} onClick={() => setProject("")}>
            <span className="pf-name truncate">All projects</span>
            <span className="count">{activity.length}</span>
          </button>
          {projects.map(([id, info]) => (
            <button
              key={id}
              type="button"
              className={`pf ${project === id ? "selected" : ""}`}
              onClick={() => setProject(project === id ? "" : id)}
            >
              <span className="dot" style={{ background: tone(id) }} />
              <span className="pf-name truncate">{info.name}</span>
              <span className="count">{info.n}</span>
            </button>
          ))}
        </aside>
        <section className="card flush panel feed" aria-label="Recent commits">
          {day && (
            <div className="feed-filter">
              Showing {dayLabel(day)}
              <button type="button" className="btn ghost small" onClick={() => setDay("")}>
                Show all days
              </button>
            </div>
          )}
          {groups.length === 0 && <Empty title="No commits">Nothing in this range.</Empty>}
          {groups.map(([k, items]) => (
            <div key={k} className="feed-day">
              <h3>
                {dayLabel(k)} <span className="muted">{plural(items.length, "commit")}</span>
              </h3>
              <ul>
                {items.map((a) => (
                  <li key={a.projectId + a.commit.hash}>
                    <button
                      type="button"
                      className="feed-item"
                      onClick={() => openCommit(a.projectId, a.commit.hash)}
                    >
                      <span className="time" data-tooltip={stamp(a.commit.time)}>
                        {new Date(a.commit.time * 1000).toLocaleTimeString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="proj truncate" style={{ color: tone(a.projectId) }}>
                        {displayName({ id: a.projectId, name: a.projectName }, aliases)}
                      </span>
                      {a.commit.kind ? (
                        <TypeChip kind={a.commit.kind} breaking={a.commit.breaking} />
                      ) : (
                        <span />
                      )}
                      <span className="subject truncate">
                        {a.commit.kind ? a.commit.subject.replace(/^[^:]+:\s*/, "") : a.commit.subject}
                      </span>
                      <span className="author muted">{a.commit.author}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {feed.length > limit && (
            <button type="button" className="btn more" onClick={() => setLimit(limit + 300)}>
              Show more ({feed.length - limit} left)
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
