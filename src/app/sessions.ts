// Programs running in Atlas's terminal. Each session keeps its own xterm terminal for as long as its
// tab exists, so output arrives while the panel is hidden and is still there when it is shown.
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { create } from "zustand";
import { api, errorText } from "../core/api";
import { localUrl, sessionKey } from "../core/apps";
import { displayName } from "../core/filter";
import { useStore } from "./store";

export interface Session {
  key: string;
  projectId: string;
  name: string;
  steps: string[];
  state: "running" | "stopping" | "ended";
  /** The exit code, or null while it runs and when it was stopped from here. */
  exit: number | null;
  /** A local address the program printed. */
  url: string | null;
}

interface Store {
  sessions: Session[];
  active: string | null;
  open: boolean;
  start: (projectId: string, name: string, steps: string[]) => Promise<void>;
  stop: (key: string) => void;
  /** Removes an ended session's tab. */
  remove: (key: string) => void;
  show: (key: string) => void;
  setOpen: (open: boolean) => void;
}

interface Term {
  term: Terminal;
  fit: FitAddon;
  element: HTMLDivElement;
}
const terms = new Map<string, Term>();
export const termOf = (key: string) => terms.get(key);

function createTerm(key: string): Term {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const term = new Terminal({
    fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, monospace',
    fontSize: 12.5,
    lineHeight: 1.2,
    scrollback: 5000,
    cursorBlink: false,
    theme: {
      background: color("--term-bg"),
      foreground: color("--term-text"),
      cursor: color("--term-text"),
      selectionBackground: "#ffffff33",
      // The defaults are too dark to read on this background.
      brightBlack: "#8d9791",
      blue: "#7fb2f5",
      cyan: "#6fd3cf",
      red: "#ff8fa3",
      magenta: "#d3a4f0",
    },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const element = document.createElement("div");
  element.className = "term-host";
  term.open(element);
  term.onData((data) => void api.sessionWrite(key, data).catch(() => {}));
  term.onResize(({ cols, rows }) => void api.sessionResize(key, cols, rows).catch(() => {}));
  // Ctrl+C copies when text is selected and interrupts otherwise; Ctrl+V pastes (the browser does it).
  term.attachCustomKeyEventHandler((e) => {
    if (!e.ctrlKey || e.altKey) return true;
    const k = e.key.toLowerCase();
    if (k === "v") return false;
    if (k === "c" && term.hasSelection()) {
      if (e.type === "keydown") {
        void navigator.clipboard.writeText(term.getSelection());
        term.clearSelection();
      }
      return false;
    }
    return true;
  });
  const made = { term, fit, element };
  terms.set(key, made);
  return made;
}

/** Nothing reads input once a program has ended, so the cursor goes too. */
function endInput(term: Terminal) {
  term.options.disableStdin = true;
  term.write("\x1b[?25l");
}

export const useSessions = create<Store>((set, get) => {
  const patch = (key: string, change: Partial<Session>) =>
    set((s) => ({ sessions: s.sessions.map((x) => (x.key === key ? { ...x, ...change } : x)) }));

  return {
    sessions: [],
    active: null,
    open: false,

    start: async (projectId, name, steps) => {
      const key = sessionKey(projectId, steps);
      const known = get().sessions.find((s) => s.key === key);
      if (known && known.state !== "ended") {
        get().show(key);
        return;
      }
      const { term } = terms.get(key) ?? createTerm(key);
      term.reset();
      term.options.disableStdin = false;
      const fresh: Session = { key, projectId, name, steps, state: "running", exit: null, url: null };
      set((s) => ({
        sessions: known ? s.sessions.map((x) => (x.key === key ? fresh : x)) : [...s.sessions, fresh],
        active: key,
        open: true,
      }));
      // Kept until an address is found, for one that arrives in two pieces.
      let tail = "";
      const decoder = new TextDecoder();
      try {
        await api.sessionStart(projectId, steps, key, [term.cols, term.rows], (message) => {
          if (message instanceof ArrayBuffer) {
            term.write(new Uint8Array(message));
            if (!get().sessions.find((s) => s.key === key)?.url) {
              tail = (tail + decoder.decode(message, { stream: true })).slice(-4000);
              const url = localUrl(tail);
              if (url) patch(key, { url });
            }
          } else {
            const stopped = get().sessions.find((s) => s.key === key)?.state === "stopping";
            endInput(term);
            patch(key, { state: "ended", exit: stopped ? null : message.exit, url: null });
          }
        });
      } catch (e) {
        term.write(errorText(e));
        endInput(term);
        patch(key, { state: "ended", exit: 1 });
      }
    },
    stop: (key) => {
      patch(key, { state: "stopping", url: null });
      api.sessionStop(key).catch((e) => useStore.getState().notify(errorText(e), true));
    },
    remove: (key) => {
      terms.get(key)?.term.dispose();
      terms.delete(key);
      set((s) => {
        const at = s.sessions.findIndex((x) => x.key === key);
        const sessions = s.sessions.filter((x) => x.key !== key);
        const next = sessions[Math.min(at, sessions.length - 1)]?.key ?? null;
        return { sessions, active: s.active === key ? next : s.active, open: s.open && sessions.length > 0 };
      });
    },
    show: (key) => set({ active: key, open: true }),
    setOpen: (open) => set({ open }),
  };
});

export const isRunning = (s: Session) => s.state !== "ended";

/**
 * Runs a project's command in Atlas; `what` names one that is not the project's Run command. Atlas's own commands get a window of their own, since building
 * Atlas means closing it.
 */
export async function runInAtlas(projectId: string, steps: string[], what?: string) {
  if (projectId === "Apps/atlas") {
    await useStore.getState().act("Started in a new terminal", () => api.runCommand(projectId, steps));
  } else {
    const project = displayName(
      { id: projectId, name: projectId.split("/")[1] },
      useStore.getState().settings.aliases,
    );
    await useSessions.getState().start(projectId, what ? `${project}: ${what}` : project, steps);
  }
}
