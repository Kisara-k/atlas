import {
  Activity,
  FolderKanban,
  LayoutGrid,
  Palette,
  RefreshCw,
  Search,
  Settings,
  SquareTerminal,
  X,
  type LucideIcon,
} from "lucide-react";
import { relative } from "../core/format";
import { isRunning, useSessions } from "./sessions";
import { useStore, type View } from "./store";
import { WindowControls } from "./WindowControls";

const VIEWS: { key: View; label: string; Icon: LucideIcon }[] = [
  { key: "apps", label: "Apps", Icon: LayoutGrid },
  { key: "projects", label: "Projects", Icon: FolderKanban },
  { key: "activity", label: "Activity", Icon: Activity },
  { key: "appearance", label: "Appearance", Icon: Palette },
];

export function TopBar() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const query = useStore((s) => s.filters.query);
  const setFilters = useStore((s) => s.setFilters);
  const loading = useStore((s) => s.loading);
  const summary = useStore((s) => s.summary);
  const error = useStore((s) => s.error);
  const load = useStore((s) => s.load);
  const sessions = useSessions((s) => s.sessions);
  const terminal = useSessions((s) => s.open);
  const running = sessions.filter(isRunning).length;

  return (
    <header className="topbar glass" data-tauri-drag-region>
      <div className="brand" data-tauri-drag-region>
        <span className="brand-mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="20" height="20">
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M12 3v18M3 12h18" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
            <circle cx="15.5" cy="8.5" r="2.2" fill="currentColor" />
          </svg>
        </span>
        <h1 data-tauri-drag-region>Atlas</h1>
      </div>

      <nav className="views glide" aria-label="View">
        {VIEWS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            aria-current={view === key ? "page" : undefined}
            data-tooltip={label}
            onClick={() => setView(key)}
          >
            <Icon size={15} aria-hidden /> <span className="bar-label">{label}</span>
          </button>
        ))}
      </nav>

      {view === "projects" && (
        <div className="search">
          <Search size={15} aria-hidden />
          <input
            id="search"
            type="search"
            className="input"
            placeholder="Search projects"
            aria-label="Search projects"
            value={query}
            onChange={(e) => setFilters({ query: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && setFilters({ query: "" })}
          />
          {query ? (
            <button
              type="button"
              className="btn ghost icon small"
              aria-label="Clear search"
              data-tooltip="Clear search"
              onClick={() => setFilters({ query: "" })}
            >
              <X size={14} />
            </button>
          ) : (
            <kbd aria-hidden>/</kbd>
          )}
        </div>
      )}

      <div className="topbar-end" data-tauri-drag-region>
        {summary && (
          <span
            data-tauri-drag-region
            className={`scan-info ${error ? "bad" : ""}`}
            data-tooltip={
              error ? error : `Read ${summary.projects.length} projects in ${summary.elapsedMs} ms`
            }
          >
            {error ? "Reload failed" : `Read ${relative(summary.scannedAt)} in ${summary.elapsedMs} ms`}
          </span>
        )}
        {sessions.length > 0 && (
          <button
            type="button"
            className="btn ghost"
            aria-pressed={terminal}
            data-tooltip={terminal ? "Hide terminal" : "Show terminal"}
            onClick={() => useSessions.getState().setOpen(!terminal)}
          >
            <SquareTerminal size={15} aria-hidden /> <span className="bar-label">Terminal</span>
            {running > 0 && (
              <span className="badge good" aria-label={`${running} running`}>
                {running}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => void load()}
          disabled={loading}
          data-tooltip="Reload all projects (F5)"
        >
          <RefreshCw size={15} className={loading ? "spin" : ""} aria-hidden />
          <span className="bar-label">{loading ? "Reading" : "Reload"}</span>
        </button>
        <button
          type="button"
          className="btn ghost icon"
          aria-label="Settings"
          data-tooltip="Settings"
          aria-current={view === "settings" ? "page" : undefined}
          onClick={() => setView("settings")}
        >
          <Settings size={17} />
        </button>
        <WindowControls />
      </div>
    </header>
  );
}
