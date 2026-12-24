import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inApp } from "../core/api";
import { Activity } from "./Activity";
import { Apps } from "./Apps";
import { CloseGuard } from "./CloseGuard";
import { ProjectDetailPane } from "./ProjectDetail";
import { ProjectList } from "./ProjectList";
import { useSessions } from "./sessions";
import { useStore } from "./store";
import { TerminalPanel } from "./TerminalPanel";
import { TopBar } from "./TopBar";
import { Empty, Spinner } from "./ui";

const REFRESH_AFTER_MS = 60_000;

export default function App() {
  const view = useStore((s) => s.view);
  const summary = useStore((s) => s.summary);
  const error = useStore((s) => s.error);
  const toast = useStore((s) => s.toast);
  const terminal = useSessions((s) => s.open);

  useEffect(() => {
    void useStore.getState().init();
  }, []);

  // Reload when the window regains focus after a while (R16).
  useEffect(() => {
    let blurredAt = 0;
    const onFocus = (focused: boolean) => {
      if (!focused) {
        blurredAt = Date.now();
      } else if (blurredAt && Date.now() - blurredAt > REFRESH_AFTER_MS) {
        blurredAt = 0;
        void useStore.getState().load();
      }
    };
    if (inApp) {
      const un = getCurrentWindow().onFocusChanged(({ payload }) => onFocus(payload));
      return () => void un.then((f) => f());
    }
    const f = () => onFocus(true);
    const b = () => onFocus(false);
    window.addEventListener("focus", f);
    window.addEventListener("blur", b);
    return () => {
      window.removeEventListener("focus", f);
      window.removeEventListener("blur", b);
    };
  }, []);

  // Keyboard: "/" focuses search, F5 or Ctrl+R reloads.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Keys pressed in a terminal belong to the program in it.
      if (e.target instanceof HTMLElement && e.target.closest(".xterm")) return;
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        document.getElementById("search")?.focus();
      } else if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r")) {
        e.preventDefault();
        void useStore.getState().load();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => useStore.setState({ toast: null }), toast.bad ? 6000 : 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className="workspace">
      <TopBar />
      {error && !summary && (
        <div className="glass fill center">
          <Empty title="The workspace could not be read">
            <p>{error}</p>
            <p>Set the workspace folder in Settings (gear icon, top right).</p>
          </Empty>
        </div>
      )}
      {!error && !summary && (
        <div className="glass fill center">
          <Spinner label="Reading the workspace" />
        </div>
      )}
      {summary && view === "projects" && (
        <main className="columns">
          <ProjectList />
          <ProjectDetailPane />
        </main>
      )}
      {summary && view === "apps" && <Apps />}
      {summary && view === "activity" && <Activity />}
      {terminal && <TerminalPanel />}
      <CloseGuard />
      {toast && (
        <div key={toast.id} className={`toast ${toast.bad ? "bad" : ""}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
