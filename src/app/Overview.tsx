import { CircleAlert, FolderSearch, Play, Rocket } from "lucide-react";
import { useState } from "react";
import { api } from "../core/api";
import { runnable, runSteps } from "../core/filter";
import { bytes, plural, relative, stamp } from "../core/format";
import type { Build, CommandGroup, ProjectDetail } from "../core/types";
import { runInAtlas } from "./sessions";
import { useStore } from "./store";
import { CopyButton, FlagChip, Markdown, Progress, TypeChip } from "./ui";

function Stat({ label, value, sub, tip }: { label: string; value: string; sub?: string; tip?: string }) {
  return (
    <div className="stat" data-tooltip={tip}>
      <span className="stat-label">{label}</span>
      <span className="stat-value truncate">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

function CommandRow({ id, group, primary }: { id: string; group: CommandGroup; primary?: boolean }) {
  const accent = primary && group.role === "run" ? "accent" : "";
  // A sequence ("build, then serve") gets one Run for all its steps; each step can still run alone.
  const steps = group.sequence ? runSteps(group) : [];
  return (
    <div className="cmd-group">
      <span className="cmd-head">
        <span className={`cmd-label role-${group.role}`}>{group.label || "Command"}</span>
        {steps.length > 0 && (
          <button
            type="button"
            className={`btn small cmd-run-all ${accent ? "primary" : "ghost"}`}
            aria-label="Run all steps in a terminal"
            data-tooltip="Run every step in order in the terminal below, stopping if one fails"
            onClick={() => void runInAtlas(id, steps)}
          >
            <Play size={12} aria-hidden /> Run all
          </button>
        )}
      </span>
      <span className="cmd-list">
        {group.commands.length === 0 && <span className="muted">none</span>}
        {group.commands.map((c, i) => (
          <span key={c} className="cmd">
            {group.sequence && i > 0 && <span className="cmd-then muted">then</span>}
            <code>{c}</code>
            <CopyButton text={c} />
            {runnable(c) && (
              <button
                type="button"
                className={`btn ghost icon small ${steps.length > 0 ? "" : accent}`}
                aria-label={`Run ${c} in a terminal`}
                data-tooltip={steps.length > 0 ? "Run only this step" : "Run in the terminal below"}
                onClick={() => void runInAtlas(id, [c], c)}
              >
                <Play size={13} />
              </button>
            )}
          </span>
        ))}
      </span>
    </div>
  );
}

function Commands({ d }: { d: ProjectDetail }) {
  const [showScripts, setShowScripts] = useState(false);
  const id = d.summary.id;
  if (!d.commands && d.scripts.length === 0) {
    return (
      <section className="box">
        <h3>Commands</h3>
        <p className="muted">No Commands section in AGENTS.md and no package scripts.</p>
      </section>
    );
  }
  return (
    <section className="box">
      <div className="box-head">
        <h3>Commands</h3>
        <span className="muted small-text">from AGENTS.md</span>
      </div>
      {d.commands?.notes.map((n) => (
        <Markdown key={n} className="cmd-note" text={n} />
      ))}
      <div className="cmds">
        {d.commands?.lines.map((line, i) => {
          const hasCommands = line.groups.some((g) => g.commands.length > 0);
          const plainText = line.text.replace(/`[^`]*`/g, "").replace(/[\s:;,.()-]/g, "");
          return (
            <div key={i} className="cmd-line">
              {line.groups.map((g, j) => (
                <CommandRow key={j} id={id} group={g} primary />
              ))}
              {(!hasCommands || plainText.length > 40) && <Markdown className="cmd-text" text={line.text} />}
            </div>
          );
        })}
      </div>
      {d.scripts.length > 0 && (
        <>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setShowScripts(!showScripts)}
            aria-expanded={showScripts}
          >
            {showScripts ? "Hide" : "Show"} {plural(d.scripts.length, "package script")}
          </button>
          {showScripts && (
            <div className="scripts">
              {d.scripts.map((s) => {
                const cmd = s.dir ? `pnpm --dir ${s.dir} run ${s.name}` : `pnpm run ${s.name}`;
                return (
                  <div key={s.dir + s.name} className="script">
                    <CommandRow
                      id={id}
                      group={{ label: (s.dir ? `${s.dir}/` : "") + s.name, role: "other", commands: [cmd] }}
                    />
                    <code className="script-body">{s.command}</code>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function BuildRow({
  id,
  root,
  b,
  codeTime,
}: {
  id: string;
  root: string;
  b: Build;
  codeTime: number | null;
}) {
  const act = useStore((s) => s.act);
  const stale =
    (b.kind === "shortcut" || b.kind === "release") &&
    b.modified != null &&
    codeTime != null &&
    codeTime > b.modified + 60;
  return (
    <div className="build">
      <span className={`badge mini build-kind k-${b.kind}`}>
        {b.kind === "shortcut" ? "release" : b.kind}
      </span>
      <span className="build-name truncate" data-tooltip={b.target ?? b.path}>
        {b.kind === "shortcut" ? `${b.name}.lnk` : b.name}
      </span>
      <span className="build-meta">
        {!b.exists ? (
          <span className="bad-text">target missing</span>
        ) : (
          <>
            <span data-tooltip={stamp(b.modified)}>built {relative(b.modified)}</span>
            {b.size != null && <span className="muted">{bytes(b.size)}</span>}
            {b.console && <span data-tooltip="A console program; run it from a terminal">command line</span>}
            {stale && (
              <span className="warn-text" data-tooltip={`Last code commit ${stamp(codeTime)}`}>
                older than code
              </span>
            )}
          </>
        )}
      </span>
      <span className="build-actions">
        {(b.launchable || (b.kind === "shortcut" && !b.exists)) && (
          <button
            type="button"
            className="btn small"
            disabled={!b.launchable}
            onClick={() => void act(`Started ${b.name}`, () => api.launchBuild(id, b.path))}
          >
            <Rocket size={14} aria-hidden /> Launch
          </button>
        )}
        <button
          type="button"
          className="btn ghost icon small"
          aria-label={`Show ${b.name} in Explorer`}
          data-tooltip="Show in Explorer"
          onClick={() => void act("", () => api.openFile(id, b.path.slice(root.length + 1), true))}
        >
          <FolderSearch size={14} />
        </button>
      </span>
    </div>
  );
}

function Builds({
  id,
  root,
  builds,
  codeTime,
}: {
  id: string;
  root: string;
  builds: Build[];
  codeTime: number | null;
}) {
  const [showOther, setShowOther] = useState(false);
  const main = builds.filter((b) => b.primary);
  const other = builds.filter((b) => !b.primary);
  const row = (b: Build) => <BuildRow key={b.path} id={id} root={root} b={b} codeTime={codeTime} />;
  return (
    <section className="box">
      <h3>Builds</h3>
      {main.length > 0 && <div className="builds">{main.map(row)}</div>}
      {other.length > 0 && (
        <>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setShowOther(!showOther)}
            aria-expanded={showOther}
            data-tooltip="Debug builds, command-line programs and executables no shortcut points to"
          >
            {showOther ? "Hide" : "Show"} {plural(other.length, main.length > 0 ? "other build" : "build")}
          </button>
          {showOther && <div className="builds">{other.map(row)}</div>}
        </>
      )}
    </section>
  );
}

export function Overview({ d }: { d: ProjectDetail }) {
  const p = d.summary;
  const g = p.git;
  const setTab = useStore((s) => s.setTab);
  const openCommit = useStore((s) => s.openCommit);
  const goal = d.handoff?.sections.find((s) => s.title.toLowerCase().startsWith("goal"));
  const next = d.handoff?.sections.find((s) => s.title.toLowerCase().startsWith("next"));
  const blockers = d.handoff?.sections.find((s) => s.title.toLowerCase().startsWith("blockers"));
  const plan = p.plan;
  const codeTime = g.lastCodeCommit ?? g.head?.time ?? null;

  return (
    <div className="overview">
      {p.description && <Markdown className="lede" text={p.description} />}
      {p.flags.length > 0 && (
        <div className="flags">
          {p.flags.map((f) => (
            <FlagChip key={f.kind} flag={f} />
          ))}
        </div>
      )}
      {p.errors.length > 0 && (
        <div className="notice danger" role="alert">
          <CircleAlert aria-hidden />
          <div>
            {p.errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </div>
        </div>
      )}

      <div className="stats">
        <Stat
          label="Last commit"
          value={g.head ? relative(g.head.time) : g.isRepo ? "none yet" : "no Git"}
          sub={g.head?.subject}
          tip={g.head ? stamp(g.head.time) : undefined}
        />
        <Stat label="Commits" value={String(g.commitCount)} sub={`${g.commits30d} in the last 30 days`} />
        <Stat
          label="Working tree"
          value={g.changes.total ? plural(g.changes.total, "change") : g.isRepo ? "clean" : "-"}
          sub={
            g.changes.total
              ? [
                  g.changes.staged && `${g.changes.staged} staged`,
                  g.changes.unstaged && `${g.changes.unstaged} unstaged`,
                  g.changes.untracked && `${g.changes.untracked} new`,
                ]
                  .filter(Boolean)
                  .join(", ")
              : g.branch
                ? `on ${g.branch}`
                : undefined
          }
        />
        <Stat
          label="Remote"
          value={
            !g.remoteUrl ? "none" : g.ahead || g.behind ? `${g.ahead} ahead, ${g.behind} behind` : "in step"
          }
          sub={
            g.remoteUrl ? `${g.upstream ?? "no upstream"}, fetched ${relative(d.lastFetch)}` : "local only"
          }
          tip={g.remoteUrl ?? undefined}
        />
        <div
          className="stat clickable pressable"
          onClick={() => setTab("plan")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setTab("plan")}
        >
          <span className="stat-label">Plan</span>
          <span className="stat-value truncate">
            {plan && plan.milestonesTotal
              ? `${plan.milestonesDone} of ${plan.milestonesTotal} milestones`
              : plan
                ? plural(plan.tasksOpen, "open task")
                : "no plan"}
          </span>
          {plan && plan.milestonesTotal > 0 && (
            <Progress done={plan.milestonesDone} total={plan.milestonesTotal} />
          )}
          {plan?.current && <span className="stat-sub">{plan.current}</span>}
        </div>
        <div
          className="stat clickable pressable"
          onClick={() => setTab("handoff")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setTab("handoff")}
        >
          <span className="stat-label">Handoff</span>
          <span className="stat-value truncate">{p.handoff?.updated ?? "none"}</span>
          {p.handoff && (
            <span className="stat-sub">
              <span className="ok-text">{p.handoff.verified} verified</span>
              {p.handoff.unverified > 0 && (
                <span className="warn-text">, {p.handoff.unverified} unverified</span>
              )}
            </span>
          )}
        </div>
      </div>

      <div className="two-col">
        <div className="col">
          {goal && (
            <section className="box">
              <h3>Goal</h3>
              <Markdown text={goal.body} from="docs/HANDOFF.md" onDoc={() => setTab("docs")} />
            </section>
          )}
          {next && (
            <section className="box">
              <h3>Next steps</h3>
              <Markdown text={next.body} from="docs/HANDOFF.md" />
            </section>
          )}
          {blockers && blockers.body.trim() && !/^-?\s*none\.?$/i.test(blockers.body.trim()) && (
            <section className="box">
              <h3>Blockers and open questions</h3>
              <Markdown text={blockers.body} from="docs/HANDOFF.md" />
            </section>
          )}
          {d.commits.length > 0 && (
            <section className="box">
              <div className="box-head">
                <h3>Recent commits</h3>
                <button type="button" className="btn ghost small" onClick={() => setTab("commits")}>
                  All commits
                </button>
              </div>
              <ul className="mini-commits">
                {d.commits.slice(0, 6).map((c) => (
                  <li key={c.hash}>
                    <button type="button" onClick={() => openCommit(p.id, c.hash)}>
                      <TypeChip kind={c.kind} breaking={c.breaking} />
                      <span className="subject truncate">
                        {c.kind ? c.subject.replace(/^[^:]+:\s*/, "") : c.subject}
                      </span>
                      <span className="when" data-tooltip={stamp(c.time)}>
                        {relative(c.time)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="col">
          <Commands d={d} />
          {p.builds.length > 0 && <Builds id={p.id} root={p.path} builds={p.builds} codeTime={codeTime} />}
          {p.index && (
            <section className="box">
              <h3>Index entry</h3>
              <dl className="facts">
                <dt>Status</dt>
                <dd>{p.index.status}</dd>
                <dt>Template</dt>
                <dd>{p.index.template}</dd>
                {(p.lastSynced || ["basic", "extended"].includes(p.index.template)) && (
                  <>
                    <dt>Last synced</dt>
                    <dd>{p.lastSynced ?? "Not recorded"}</dd>
                  </>
                )}
                <dt>Notes</dt>
                <dd>
                  <Markdown text={p.index.notes} />
                </dd>
              </dl>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
