// Programs running in Atlas's terminal. Each session keeps its own xterm terminal for as long as its
// tab exists, so output arrives while the panel is hidden and is still there when it is shown.
// The program runs in a PowerShell that stays open, so its tab has a prompt once it has ended.
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal } from "@xterm/xterm";
import { create } from "zustand";
import { api, errorText } from "../core/api";
import { localUrl, sessionKey } from "../core/apps";
import { displayName } from "../core/filter";
import { readColor } from "../theme-kit/appearance";
import { appearance } from "./appearance";
import { useStore } from "./store";

export interface Session {
  key: string;
  projectId: string;
  name: string;
  steps: string[];
  state: "running" | "stopping" | "ended";
  /** The exit code, or null while it runs and when it was interrupted. */
  exit: number | null;
  /** The last command was typed at the prompt, so how it ended says nothing about the program. */
  typed: boolean;
  /** A local address the program printed. */
  url: string | null;
}

interface Store {
  sessions: Session[];
  active: string | null;
  open: boolean;
  start: (projectId: string, name: string, steps: string[]) => Promise<void>;
  stop: (key: string) => void;
  /** Stops the program as Stop does, then runs it again. */
  restart: (key: string) => void;
  /** The shell's mark in the output: `C` when a typed command starts, `D;code` when one has ended. */
  mark: (key: string, data: string) => void;
  /** Removes a tab and ends its shell. */
  remove: (key: string) => void;
  show: (key: string) => void;
  setOpen: (open: boolean) => void;
}

interface Term {
  term: Terminal;
  fit: FitAddon;
  element: HTMLDivElement;
  /** The open shell, or null once it has ended. */
  run: string | null;
  /** Whether the shell has shown its prompt. */
  prompted: boolean;
  /** Output kept until an address is found, for one that arrives in two pieces. */
  tail: string;
  /** Restart was asked for: start again once the program has ended. */
  again: boolean;
}
let runs = 0;
const terms = new Map<string, Term>();
export const termOf = (key: string) => terms.get(key);

/** As in other terminals, a plain click is left for selecting text. */
function openLink(e: MouseEvent, url: string) {
  if (e.ctrlKey) void useStore.getState().act("", () => api.openUrl(url));
}

/** The terminal's font and colors from the page's tokens, since xterm needs their values. */
function terminalLook() {
  const color = (name: string) => readColor(`--app-term-${name}`);
  // Programs write errors in either red.
  const danger = readColor("--ui-danger");
  const probe = document.createElement("span");
  probe.style.font = "var(--ui-text-sm) var(--ui-font-mono)";
  document.body.append(probe);
  const { fontFamily, fontSize } = getComputedStyle(probe);
  const font = { fontFamily, fontSize: parseFloat(fontSize) };
  probe.remove();
  const scrollbarHover = readColor("--ui-scrollbar-thumb-hover");
  const theme = {
    background: color("bg"),
    foreground: color("text"),
    cursor: color("text"),
    selectionBackground: color("selection"),
    scrollbarSliderBackground: readColor("--ui-scrollbar-thumb"),
    scrollbarSliderHoverBackground: scrollbarHover,
    scrollbarSliderActiveBackground: scrollbarHover,
    brightBlack: color("bright-black"),
    blue: color("blue"),
    cyan: color("cyan"),
    red: danger,
    brightRed: danger,
    magenta: color("magenta"),
  };
  return { ...font, theme };
}

/** Fills the panel with as many rows and columns as fit; a hidden terminal waits until it is shown. */
export function fitTerm({ fit, element }: Term) {
  if (element.clientHeight > 0) fit.fit();
}

/** Open terminals follow the look: a new stylesheet, or another mode under the same one. */
export function followLook() {
  let last = appearance.snapshot();
  appearance.subscribe(() => {
    const now = appearance.snapshot();
    if (now.applied === last.applied && now.mode === last.mode) return;
    last = now;
    const look = terminalLook();
    for (const t of terms.values()) {
      t.term.options = look;
      fitTerm(t);
    }
  });
}

function createTerm(key: string): Term {
  const term = new Terminal({
    ...terminalLook(),
    lineHeight: 1.2,
    scrollback: 5000,
    cursorBlink: false,
    // Links that a program marks itself; plain addresses are found by the add-on below.
    linkHandler: { activate: openLink },
    // A program picks its own colors; they stay readable in light and dark.
    minimumContrastRatio: 4.5,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon(openLink));
  const element = document.createElement("div");
  element.className = "term-host";
  term.open(element);
  const made: Term = { term, fit, element, run: null, prompted: false, tail: "", again: false };
  term.onData((data) => {
    if (made.run) void api.sessionWrite(made.run, data).catch(() => {});
  });
  term.onResize(({ cols, rows }) => {
    if (made.run) void api.sessionResize(made.run, cols, rows).catch(() => {});
  });
  term.parser.registerOscHandler(133, (data) => {
    useSessions.getState().mark(key, data);
    return true;
  });
  const copy = () => {
    void navigator.clipboard.writeText(term.getSelection());
    term.clearSelection();
  };
  // As in PowerShell's own window: a right click copies the selection, or pastes without one.
  // Capturing, since xterm would select the word under the pointer.
  element.addEventListener(
    "contextmenu",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (term.hasSelection()) copy();
      else
        void navigator.clipboard.readText().then(
          (text) => term.paste(text),
          () => {},
        );
      term.focus();
    },
    true,
  );
  // Ctrl+C copies when text is selected and interrupts otherwise; Ctrl+V pastes (the browser does it).
  // Ctrl with plus, minus and 0 zooms Atlas from here too, since a terminal has no code for them. Ctrl+_
  // (undo in many shells) has one, so xterm keeps it.
  term.attachCustomKeyEventHandler((e) => {
    if (!e.ctrlKey || e.altKey) return true;
    const k = e.key.toLowerCase();
    if (k === "v") return false;
    if (k === "c" && term.hasSelection()) {
      if (e.type === "keydown") {
        copy();
      }
      return false;
    }
    return true;
  });
  terms.set(key, made);
  return made;
}

/** Nothing reads input once the shell has ended, so the cursor goes too. */
function endInput(term: Terminal) {
  term.options.disableStdin = true;
  term.write("\x1b[?25l");
}

export const useSessions = create<Store>((set, get) => {
  const patch = (key: string, change: Partial<Session>) =>
    set((s) => ({ sessions: s.sessions.map((x) => (x.key === key ? { ...x, ...change } : x)) }));

  const ended = (key: string, exit: number | null) => {
    patch(key, { state: "ended", exit, url: null });
    const s = get().sessions.find((x) => x.key === key);
    // Later, as this can run while the terminal is still reading the output that said so.
    if (s && terms.get(key)?.again) window.setTimeout(() => void get().start(s.projectId, s.name, s.steps));
  };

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
      const t = terms.get(key) ?? createTerm(key);
      const { term } = t;
      if (t.run) void api.sessionClose(t.run).catch(() => {});
      const run = `${key} ${++runs}`;
      Object.assign(t, { run, prompted: false, tail: "", again: false });
      term.reset();
      term.options.disableStdin = false;
      const fresh: Session = {
        key,
        projectId,
        name,
        steps,
        state: "running",
        exit: null,
        typed: false,
        url: null,
      };
      set((s) => ({
        sessions: known ? s.sessions.map((x) => (x.key === key ? fresh : x)) : [...s.sessions, fresh],
        active: key,
        open: true,
      }));
      const decoder = new TextDecoder();
      try {
        await api.sessionStart(projectId, steps, run, [term.cols, term.rows], (message) => {
          // The last words of a shell that was replaced or whose tab was closed.
          if (t.run !== run) return;
          if (message instanceof ArrayBuffer) {
            term.write(new Uint8Array(message));
            const s = get().sessions.find((x) => x.key === key);
            if (s?.state === "running" && !s.url) {
              t.tail = (t.tail + decoder.decode(message, { stream: true })).slice(-4000);
              const url = localUrl(t.tail);
              if (url) patch(key, { url });
            }
          } else if (t.prompted && message.exit === 0) {
            // `exit` was typed.
            get().remove(key);
          } else {
            t.run = null;
            const stopped = get().sessions.find((s) => s.key === key)?.state === "stopping";
            endInput(term);
            ended(key, stopped ? null : message.exit);
          }
        });
      } catch (e) {
        if (t.run !== run) return;
        t.run = null;
        term.write(errorText(e));
        endInput(term);
        patch(key, { state: "ended", exit: 1 });
      }
    },
    stop: (key) => {
      patch(key, { state: "stopping", url: null });
      const run = terms.get(key)?.run;
      if (run) api.sessionStop(run).catch((e) => useStore.getState().notify(errorText(e), true));
    },
    restart: (key) => {
      const t = terms.get(key);
      if (t) t.again = true;
      get().stop(key);
    },
    mark: (key, data) => {
      const t = terms.get(key);
      const s = get().sessions.find((x) => x.key === key);
      if (!t || !s) return;
      const [what, code] = data.split(";");
      if (what === "C") {
        t.tail = "";
        patch(key, { state: "running", exit: null, typed: true, url: null });
      } else if (what === "D") {
        t.prompted = true;
        // An empty line at the prompt ends nothing.
        if (!isRunning(s)) return;
        ended(key, s.state === "stopping" || !code ? null : Number(code));
      }
    },
    remove: (key) => {
      const t = terms.get(key);
      if (t?.run) void api.sessionClose(t.run).catch(() => {});
      if (t) t.run = null;
      t?.term.dispose();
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
