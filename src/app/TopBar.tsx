import {
  Activity,
  FolderKanban,
  LayoutGrid,
  RefreshCw,
  Search,
  Settings,
  SquareTerminal,
  X,
} from "lucide-react";
import { useState } from "react";
import { relative } from "../core/format";
import { SettingsDialog } from "./SettingsDialog";
import { isRunning, useSessions } from "./sessions";
import { useStore } from "./store";
import { WindowControls } from "./WindowControls";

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
  const [settingsOpen, setSettingsOpen] = useState(false);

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

      <div className="segmented" role="tablist" aria-label="View">
        <button
          type="button"
          role="tab"
          aria-selected={view === "apps"}
          className={view === "apps" ? "on" : ""}
          onClick={() => setView("apps")}
        >
          <LayoutGrid size={15} aria-hidden /> Apps
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "projects"}
          className={view === "projects" ? "on" : ""}
          onClick={() => setView("projects")}
        >
          <FolderKanban size={15} aria-hidden /> Projects
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "activity"}
          className={view === "activity" ? "on" : ""}
          onClick={() => setView("activity")}
        >
          <Activity size={15} aria-hidden /> Activity
        </button>
      </div>

      {view === "projects" && (
        <label className="search">
          <Search size={15} aria-hidden />
          <input
            id="search"
            type="search"
            placeholder="Search projects"
            aria-label="Search projects"
            value={query}
            onChange={(e) => setFilters({ query: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && setFilters({ query: "" })}
          />
          {query ? (
            <button
              type="button"
              className="icon-btn small"
              aria-label="Clear search"
              data-tip="Clear search"
              onClick={() => setFilters({ query: "" })}
            >
              <X size={14} />
            </button>
          ) : (
            <kbd aria-hidden>/</kbd>
          )}
        </label>
      )}

      <div className="topbar-end" data-tauri-drag-region>
        {summary && (
          <span
            data-tauri-drag-region
            className={`scan-info ${error ? "bad" : ""}`}
            data-tip={error ? error : `Read ${summary.projects.length} projects in ${summary.elapsedMs} ms`}
          >
            {error ? "Reload failed" : `Read ${relative(summary.scannedAt)} in ${summary.elapsedMs} ms`}
          </span>
        )}
        {sessions.length > 0 && (
          <button
            type="button"
            className="btn quiet"
            aria-pressed={terminal}
            data-tip={terminal ? "Hide terminal" : "Show terminal"}
            onClick={() => useSessions.getState().setOpen(!terminal)}
          >
            <SquareTerminal size={15} aria-hidden /> Terminal
            {running > 0 && (
              <span className="run-count" aria-label={`${running} running`}>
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
          data-tip="Reload all projects (F5)"
        >
          <RefreshCw size={15} className={loading ? "spin" : ""} aria-hidden />
          {loading ? "Reading" : "Reload"}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Settings"
          data-tip="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={17} />
        </button>
        <WindowControls />
      </div>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </header>
  );
}
