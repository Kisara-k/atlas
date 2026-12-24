// The only module that talks to the Rust back end. Outside the desktop app (plain `pnpm dev` in a
// browser) it answers from invented sample data so the interface can be developed and checked.
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { tauriBackend, type Backend, type Unsubscribe } from "../theme-kit/appearance";
import * as sample from "./sample";
import type {
  ActivityCommit,
  AppLook,
  AppStatus,
  AppTarget,
  CommitDiff,
  ProjectDetail,
  Settings,
  TextDiff,
  ThemedApp,
  WorkspaceSummary,
} from "./types";

export const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let sampleSettings: Settings = {
  workspaceRoot: "",
  pins: ["Apps/beacon"],
  tags: {
    "Apps/harbor": ["daily", "mail", "tauri"],
    "Apps/ledger": ["daily", "finance"],
    "Apps/beacon": ["desktop"],
  },
  aliases: { "Apps/ledger": "Household Ledger" },
  ui: null,
};

const delay = <T>(value: T, ms = 120) => new Promise<T>((r) => setTimeout(() => r(value), ms));

export const api = {
  summary: (): Promise<WorkspaceSummary> =>
    inApp ? invoke("workspace_summary") : delay(sample.sampleSummary(), 250),
  detail: (id: string): Promise<ProjectDetail> =>
    inApp ? invoke("project_detail", { id }) : delay(sample.sampleDetail(id)),
  commitDiff: (id: string, hash: string): Promise<CommitDiff> =>
    inApp ? invoke("commit_diff", { id, hash }) : delay(sample.sampleCommitDiff(hash)),
  fileDiff: (id: string, path: string, untracked: boolean): Promise<TextDiff> =>
    inApp ? invoke("file_diff", { id, path, untracked }) : delay(sample.sampleFileDiff()),
  readDoc: (id: string, path: string): Promise<string> =>
    inApp ? invoke("read_doc", { id, path }) : delay(sample.sampleDoc(path)),
  activity: (): Promise<ActivityCommit[]> =>
    inApp ? invoke("activity") : delay(sample.sampleActivity(), 200),
  getSettings: (): Promise<Settings> => (inApp ? invoke("get_settings") : delay(sampleSettings, 0)),
  saveSettings: (settings: Settings): Promise<Settings> =>
    inApp ? invoke("save_settings", { settings }) : delay((sampleSettings = settings), 0),
  workspaceRoot: (): Promise<string> => (inApp ? invoke("workspace_root") : delay("C:\\Workspace", 0)),
  openProject: (id: string, withApp: "folder" | "editor" | "terminal"): Promise<void> =>
    inApp ? invoke("open_project", { id, with: withApp }) : delay(undefined),
  openFile: (id: string, path: string, reveal: boolean): Promise<void> =>
    inApp ? invoke("open_file", { id, path, reveal }) : delay(undefined),
  /** Runs the commands in order in one new terminal, stopping at the first that fails. */
  runCommand: (id: string, commands: string[]): Promise<void> =>
    inApp ? invoke("run_command", { id, commands }) : delay(undefined),
  launchBuild: (id: string, path: string): Promise<void> =>
    inApp ? invoke("launch_build", { id, path }) : delay(undefined),
  /** Runs the commands in Atlas's terminal. `on` gets the output, then the exit code. */
  sessionStart: (
    id: string,
    commands: string[],
    session: string,
    size: [number, number],
    on: (message: ArrayBuffer | { exit: number }) => void,
  ): Promise<void> => {
    if (!inApp) return sample.sampleSession(session, commands, on);
    const out = new Channel<ArrayBuffer | { exit: number }>();
    out.onmessage = on;
    return invoke("session_start", { id, commands, session, size, out });
  },
  sessionWrite: (session: string, data: string): Promise<void> =>
    inApp ? invoke("session_write", { session, data }) : delay(undefined),
  sessionResize: (session: string, cols: number, rows: number): Promise<void> =>
    inApp ? invoke("session_resize", { session, size: [cols, rows] }) : delay(undefined),
  sessionStop: (session: string): Promise<void> =>
    inApp ? invoke("session_stop", { session }) : sample.sampleStop(session),
  sessionClose: (session: string): Promise<void> =>
    inApp ? invoke("session_close", { session }) : delay(sample.sampleClose(session)),
  appStatuses: (targets: AppTarget[]): Promise<AppStatus[]> =>
    inApp ? invoke("app_statuses", { targets }) : delay(sample.sampleStatuses(targets)),
  appLooks: (ids: string[]): Promise<AppLook[]> =>
    inApp ? invoke("app_looks", { ids }) : delay(ids.map(() => ({ icon: null, title: null }))),
  appAction: (
    id: string,
    path: string,
    title: string | null,
    action: "show" | "close" | "quit",
  ): Promise<void> =>
    inApp ? invoke("app_action", { id, path, title, action }) : delay(sample.sampleAction(id, action)),
  themedApps: async (): Promise<ThemedApp[]> =>
    inApp ? invoke("themed_apps") : (await sampleThemes()).sampleThemedApps(),
  /** Calls back with an app's id after every change of its look, whoever made it. */
  onThemeVersion: (listener: (app: string, version: string) => void): Unsubscribe => {
    const stop = inApp
      ? listen<{ app: string; version: string }>("theme-version", ({ payload }) =>
          listener(payload.app, payload.version),
        )
      : sampleThemes().then((s) => s.onSampleVersion(listener));
    return () => void stop.then((end) => end());
  },
  openRemote: (id: string): Promise<void> => (inApp ? invoke("open_remote", { id }) : delay(undefined)),
  openUrl: (url: string): Promise<void> =>
    inApp ? invoke("open_url", { url }) : delay(void window.open(url, "_blank", "noopener")),
};

const sampleThemes = () => import("./sampleThemes");

/** theme-kit's operations for one app: Atlas's own or another that `themedApps` found. */
export function themeBackend(app: string): Backend {
  if (inApp)
    return tauriBackend(invoke, listen, {
      command: "app_theme",
      extra: { app },
      accept: (payload) => {
        const change = payload as { app: string; version: string };
        return change.app === app ? change.version : null;
      },
    });
  return {
    call: async (op, args) => (await sampleThemes()).sampleTheme(app, op, args),
    onVersion: (listener) => api.onThemeVersion((changed, version) => changed === app && listener(version)),
  };
}

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
