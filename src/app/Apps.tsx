import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  ArrowDownRight,
  ArrowUpLeft,
  AppWindow,
  ArrowUpRight,
  ChevronRight,
  ExternalLink,
  Expand,
  Eye,
  EyeOff,
  Play,
  ZoomIn,
  Power,
  Square,
  SquareTerminal,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api, errorText } from "../core/api";
import { appEntries, GRID_LIMITS, type AppEntry, type AppGrid } from "../core/apps";
import { categoryOf } from "../core/filter";
import { plural, relative } from "../core/format";
import type { AppLook, AppStatus } from "../core/types";
import { toneAt } from "../design/tones";
import { Item, menuKey } from "./ListMenus";
import { isRunning, useSessions, type Session } from "./sessions";
import { useStore } from "./store";
import { Empty } from "./ui";

const POLL_MS = 1500;
const PATIENCE_MS = 20_000;

type Wait = { action: "show" | "close" | "quit"; since: number };

function useLooks(ids: string[]): Record<string, AppLook> {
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

/** Every app of the workspace as an icon: click to open or show it, with what is running marked. */
export function Apps() {
  const projects = useStore((s) => s.summary!.projects);
  const aliases = useStore((s) => s.settings.aliases);
  const hiddenCategories = useStore((s) => s.hiddenCategories);
  const hiddenApps = useStore((s) => s.hiddenApps);
  const grid = useStore((s) => s.appGrid);
  const toggleApp = useStore((s) => s.toggleApp);
  const sessions = useSessions((s) => s.sessions);
  const looks = useLooks(useMemo(() => projects.filter((p) => p.exists).map((p) => p.id), [projects]));
  const [showHidden, setShowHidden] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, AppStatus>>({});
  const [waits, setWaits] = useState<Record<string, Wait>>({});

  const all = useMemo(
    () => appEntries(projects, aliases, looks, hiddenCategories),
    [projects, aliases, looks, hiddenCategories],
  );
  const hiddenCount = all.filter((e) => hiddenApps.includes(e.key)).length;
  const entries = showHidden ? all : all.filter((e) => !hiddenApps.includes(e.key));
  const windows = useMemo(() => all.filter((e) => e.kind === "window"), [all]);

  const read = useCallback(async () => {
    try {
      const found = await api.appStatuses(windows.map((e) => e.target!));
      setStatuses(Object.fromEntries(windows.map((e, i) => [e.key, found[i]])));
    } catch {
      // The next read tries again.
    }
  }, [windows]);

  // Reads only while the page can be seen.
  useEffect(() => {
    const look = () => !document.hidden && void read();
    look();
    const timer = window.setInterval(look, POLL_MS);
    window.addEventListener("focus", look);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", look);
    };
  }, [read]);

  // A wait ends when the app has done what was asked, or has taken too long.
  const waiting = useRef(waits);
  useEffect(() => {
    waiting.current = waits;
  }, [waits]);
  useEffect(() => {
    const open = Object.entries(waiting.current);
    if (open.length === 0) return;
    const left = open.filter(([key, w]) => {
      const state = statuses[key]?.state ?? "off";
      const done =
        w.action === "show" ? state === "open" : w.action === "quit" ? state === "off" : state !== "open";
      if (done) return false;
      if (Date.now() - w.since < PATIENCE_MS) return true;
      const name = windows.find((e) => e.key === key)?.name ?? "The app";
      useStore
        .getState()
        .notify(w.action === "show" ? `${name} has not opened a window.` : `${name} is still open.`, true);
      return false;
    });
    if (left.length !== open.length) setWaits(Object.fromEntries(left));
  }, [statuses, windows]);

  const ask = async (e: AppEntry, action: Wait["action"]) => {
    const already = action === "show" && statuses[e.key]?.state === "open";
    if (!already) setWaits((w) => ({ ...w, [e.key]: { action, since: Date.now() } }));
    try {
      await api.appAction(e.projectId, e.path!, e.target!.title, action);
      void read();
    } catch (error) {
      setWaits((w) => Object.fromEntries(Object.entries(w).filter(([key]) => key !== e.key)));
      useStore.getState().notify(errorText(error), true);
    }
  };

  const groups = useMemo(() => {
    const by = new Map<string, AppEntry[]>();
    for (const e of entries) {
      const c = categoryOf(e.projectId);
      by.set(c, [...(by.get(c) ?? []), e]);
    }
    return [...by].sort(([a], [b]) => a.localeCompare(b));
  }, [entries]);

  return (
    <main
      className="apps glass fill"
      aria-label="Apps"
      style={{ "--app-size": `${grid.size}px`, "--app-pad": `${grid.padding}px` } as CSSProperties}
    >
      <div className="apps-scroll">
        {entries.length === 0 && (
          <Empty title="No apps to show">
            <p>A project appears here once it has a build shortcut or a Run command in its AGENTS.md.</p>
          </Empty>
        )}
        {groups.map(([category, list]) => (
          <section key={category} className="app-group" aria-label={category}>
            {groups.length > 1 && <h2>{category}</h2>}
            <ul className="app-grid">
              {list.map((e) => (
                <Tile
                  key={e.key}
                  e={e}
                  look={looks[e.projectId]}
                  status={statuses[e.key]}
                  wait={waits[e.key]}
                  session={sessions.find((s) => s.key === e.key)}
                  hidden={hiddenApps.includes(e.key)}
                  onAsk={(action) => void ask(e, action)}
                  onHide={() => toggleApp(e.key)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <footer className="apps-foot">
        {hiddenCount > 0 && (
          <button type="button" className="btn small quiet" onClick={() => setShowHidden(!showHidden)}>
            {showHidden ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
            {showHidden ? "Leave out hidden apps" : `Show ${plural(hiddenCount, "hidden app")}`}
          </button>
        )}
        <span className="grid-sliders">
          <GridSlider of="size" label="Icon size" icon={<ZoomIn size={13} aria-hidden />} />
          <GridSlider of="padding" label="Padding" icon={<Expand size={13} aria-hidden />} />
        </span>
      </footer>
    </main>
  );
}

/** One quiet slider of the page's footer. */
function GridSlider({ of, label, icon }: { of: keyof AppGrid; label: string; icon: ReactNode }) {
  const value = useStore((s) => s.appGrid[of]);
  const setAppGrid = useStore((s) => s.setAppGrid);
  const [min, max] = GRID_LIMITS[of];
  return (
    <label className="grid-slider" data-tip={label}>
      {icon}
      <input
        type="range"
        min={min}
        max={max}
        step={2}
        value={value}
        style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        aria-label={label}
        aria-valuetext={`${value} pixels`}
        onChange={(e) => setAppGrid({ [of]: Number(e.target.value) })}
      />
    </label>
  );
}

interface TipProps {
  e: AppEntry;
  /** What a click does. */
  does: string;
  /** Show the commands a click runs instead. */
  commands: boolean;
  /** What quitting it also stops. */
  note?: string | null;
}

/** An app's hover box: what a click runs, what the app is, then the action and its age. */
function AppTip({ e, does, commands, note }: TipProps) {
  return (
    <>
      {commands && (
        <div className="tip-code">
          {e.steps!.map((step, i) => {
            const [program, ...args] = step.split(" ");
            return (
              <div key={i}>
                <b>{program}</b> {args.join(" ")}
              </div>
            );
          })}
        </div>
      )}
      {e.about && <p className="tip-about">{e.about}</p>}
      {note && <p className="tip-note">{note}</p>}
      <div className="tip-foot">
        <span className={e.missing ? "tip-warn" : "tip-action"}>{commands ? "Run" : does}</span>
        {e.changed && (
          <span className={e.stale ? "tip-warn" : "tip-age"}>
            {e.kind === "terminal" ? "Changed" : "Built"} {relative(e.changed)}
            {e.stale && ", outdated"}
          </span>
        )}
      </div>
    </>
  );
}

interface TileProps {
  e: AppEntry;
  look?: AppLook;
  status?: AppStatus;
  wait?: Wait;
  session?: Session;
  hidden: boolean;
  onAsk: (action: Wait["action"]) => void;
  onHide: () => void;
}

function Tile({ e, look, status, wait, session, hidden, onAsk, onHide }: TileProps) {
  const act = useStore((s) => s.act);
  const select = useStore((s) => s.select);
  const setView = useStore((s) => s.setView);
  const { start, stop, show } = useSessions.getState();

  const terminal = e.kind === "terminal";
  const running = terminal ? !!session && isRunning(session) : (status?.state ?? "off") !== "off";
  const open = terminal ? running : status?.state === "open";
  const failed = terminal && session?.state === "ended" && !!session.exit && !session.typed;
  const quits = terminal ? running : running && !!status?.quits;
  const toTray = open && !terminal && !!status?.tray;
  const inTray = running && !open && !!status?.tray;
  const busy = wait
    ? wait.action === "show"
      ? "Opening"
      : wait.action === "close" && status?.tray
        ? "To tray"
        : "Closing"
    : session?.state === "stopping"
      ? "Stopping"
      : "";

  const label =
    busy ||
    (e.missing && !running
      ? "Not built"
      : failed
        ? "Stopped with an error"
        : open
          ? terminal
            ? "Running"
            : "Open"
          : running
            ? "In background"
            : "");

  const main = () => {
    if (!terminal) {
      onAsk("show");
    } else if (session && running) {
      show(session.key);
      if (session.url) void act("", () => api.openUrl(session.url!));
    } else {
      void start(e.projectId, e.name, e.steps!);
    }
  };
  const quit = () => (terminal ? stop(e.key) : onAsk("quit"));
  const verb = terminal ? "Stop" : "Quit";
  const does = e.missing
    ? "Build it from its project page first"
    : terminal
      ? running
        ? session?.url
          ? `Open ${session.url}`
          : "Show its terminal"
        : e.steps!.join("\n")
      : open
        ? "Bring to the front"
        : running
          ? "Open its window"
          : "Open";
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <li
          className={`app-tile ${running ? "running" : ""} ${hidden ? "is-hidden" : ""}`}
          onKeyDown={menuKey}
        >
          <button
            type="button"
            className="app-main"
            data-tip=""
            aria-label={`${e.name}${label ? `, ${label}` : ""}. ${does}`}
            aria-busy={!!busy}
            disabled={e.missing && !running}
            onClick={main}
          >
            {look?.icon ? (
              <img className="app-icon" src={look.icon} alt="" draggable={false} />
            ) : (
              <span className="app-icon app-letter" style={{ color: toneAt(e.name.length) }} aria-hidden>
                {e.name.charAt(0)}
              </span>
            )}
            <span className="app-name">{e.name}</span>
            <span className={`app-state ${failed && !busy ? "bad-text" : ""}`}>
              {label && (
                <span
                  className={`run-dot ${busy ? "stopping" : failed ? "ended failed" : open ? "running" : running ? "background" : "ended"}`}
                  aria-hidden
                />
              )}
              {label}
            </span>
          </button>
          <div className="tip-source" hidden>
            <AppTip
              e={e}
              does={does}
              commands={terminal && !running}
              note={running ? status?.quitNote : null}
            />
          </div>
          {(toTray || inTray) && !busy && (
            <button
              type="button"
              className="app-quit app-tray"
              aria-label={inTray ? `Restore ${e.name} from tray` : `Minimize ${e.name} to tray`}
              data-tip={inTray ? "Restore from tray" : "Minimize to tray"}
              onClick={() => onAsk(inTray ? "show" : "close")}
            >
              {inTray ? <ArrowUpLeft size={12} /> : <ArrowDownRight size={12} />}
            </button>
          )}
          {quits && !busy && (
            <button type="button" className="app-quit" aria-label={`${verb} ${e.name}`} onClick={quit}>
              <X size={12} />
            </button>
          )}
        </li>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="menu" collisionPadding={8} loop>
          <ContextMenu.Label className="menu-title">{e.name}</ContextMenu.Label>
          {terminal ? (
            <>
              {!running && (
                <Item icon={<Play size={14} />} onSelect={main}>
                  Run
                </Item>
              )}
              {session?.url && (
                <Item
                  icon={<ExternalLink size={14} />}
                  onSelect={() => void act("", () => api.openUrl(session.url!))}
                >
                  Open page
                </Item>
              )}
              {session && (
                <Item icon={<SquareTerminal size={14} />} onSelect={() => show(session.key)}>
                  Show terminal
                </Item>
              )}
            </>
          ) : (
            <>
              <Item icon={<ArrowUpRight size={14} />} disabled={e.missing} onSelect={() => onAsk("show")}>
                {open ? "Bring to the front" : inTray ? "Restore from tray" : "Open"}
              </Item>
              {open && (
                <Item icon={<AppWindow size={14} />} onSelect={() => onAsk("close")}>
                  {toTray ? "Minimize to tray" : "Close window"}
                </Item>
              )}
            </>
          )}
          {quits && (
            <Item icon={terminal ? <Square size={13} /> : <Power size={14} />} onSelect={quit}>
              {verb}
            </Item>
          )}
          <ContextMenu.Separator className="menu-sep" />
          <Item
            icon={<ChevronRight size={14} />}
            onSelect={() => {
              select(e.projectId);
              setView("projects");
            }}
          >
            Open project details
          </Item>
          <Item icon={hidden ? <Eye size={14} /> : <EyeOff size={14} />} onSelect={onHide}>
            {hidden ? "Show on this page" : "Hide from this page"}
          </Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
