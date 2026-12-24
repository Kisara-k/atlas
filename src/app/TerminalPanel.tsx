import "@xterm/xterm/css/xterm.css";
import { ChevronDown, ExternalLink, Play, RotateCw, Square, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { api } from "../core/api";
import { stepsText } from "../core/filter";
import { isRunning, termOf, useSessions, type Session } from "./sessions";
import { useStore } from "./store";

const MIN = 140;

function stateText(s: Session): string {
  if (s.state === "running") return "Running";
  if (s.state === "stopping") return "Stopping";
  if (s.exit === null) return "Stopped";
  return s.exit === 0 ? "Finished" : `Ended with code ${s.exit}`;
}

/** The terminals of programs started in Atlas, below whichever page is open. */
export function TerminalPanel() {
  const sessions = useSessions((s) => s.sessions);
  const activeKey = useSessions((s) => s.active);
  const { start, stop, restart, remove, show, setOpen } = useSessions.getState();
  const act = useStore((s) => s.act);
  const host = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(() => Math.round(window.innerHeight * 0.36));
  const active = sessions.find((s) => s.key === activeKey) ?? sessions[0];
  const key = active?.key;

  // Puts the selected session's terminal into the panel and keeps it fitted to the panel's size.
  useEffect(() => {
    const el = host.current;
    const t = key ? termOf(key) : undefined;
    if (!el || !t) return;
    el.replaceChildren(t.element);
    const fit = () => el.clientHeight > 0 && t.fit.fit();
    fit();
    t.term.focus();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    return () => seen.disconnect();
  }, [key]);

  if (!active) return null;
  const max = () => Math.max(MIN, window.innerHeight - 290);
  const resize = (to: number) => setHeight(Math.min(max(), Math.max(MIN, to)));

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const [y, from] = [e.clientY, height];
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (m: globalThis.PointerEvent) => resize(from + y - m.clientY);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", () => handle.removeEventListener("pointermove", move), {
      once: true,
    });
  };
  const nudge = (e: KeyboardEvent) => {
    const by = e.key === "ArrowUp" ? 24 : e.key === "ArrowDown" ? -24 : 0;
    if (!by) return;
    e.preventDefault();
    resize(height + by);
  };

  return (
    <section className="terminal glass" style={{ height }} aria-label="Terminal">
      <div
        className="terminal-grip"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Terminal height"
        aria-valuenow={height}
        tabIndex={0}
        onPointerDown={drag}
        onKeyDown={nudge}
      />
      <header className="terminal-head">
        <div className="terminal-tabs" role="tablist" aria-label="Programs">
          {sessions.map((s) => (
            <span key={s.key} className={`terminal-tab ${s === active ? "on" : ""}`}>
              <button
                type="button"
                role="tab"
                aria-selected={s === active}
                data-tooltip={stepsText(s.steps)}
                onClick={() => show(s.key)}
              >
                <span className={`run-dot ${s.state} ${s.exit ? "failed" : ""}`} aria-hidden />
                <span className="terminal-name">{s.name}</span>
                <span className="muted small-text">{stateText(s)}</span>
              </button>
              {!isRunning(s) && (
                <button
                  type="button"
                  className="terminal-x"
                  aria-label={`Close the ${s.name} tab`}
                  data-tooltip="Close tab"
                  onClick={() => remove(s.key)}
                >
                  <X size={13} />
                </button>
              )}
            </span>
          ))}
        </div>
        <span className="terminal-actions">
          {active.url && (
            <button
              type="button"
              className="btn small primary"
              data-tooltip={active.url}
              onClick={() => void act("", () => api.openUrl(active.url!))}
            >
              <ExternalLink size={13} aria-hidden /> Open page
            </button>
          )}
          {isRunning(active) ? (
            <>
              <button
                type="button"
                className="btn small"
                disabled={active.state === "stopping"}
                onClick={() => restart(active.key)}
              >
                <RotateCw size={13} aria-hidden /> Restart
              </button>
              <button
                type="button"
                className="btn small"
                disabled={active.state === "stopping"}
                onClick={() => stop(active.key)}
              >
                <Square size={12} aria-hidden /> Stop
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn small"
              onClick={() => void start(active.projectId, active.name, active.steps)}
            >
              <Play size={13} aria-hidden /> Run again
            </button>
          )}
          <button
            type="button"
            className="btn ghost icon"
            aria-label="Hide terminal"
            data-tooltip="Hide terminal. Programs keep running."
            onClick={() => setOpen(false)}
          >
            <ChevronDown size={17} />
          </button>
        </span>
      </header>
      <div className="terminal-body" ref={host} />
    </section>
  );
}
