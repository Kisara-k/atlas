// The only module that talks to the Rust back end. Outside the desktop app (plain `pnpm dev` in a
// browser) it answers from invented sample data so the interface can be developed and checked.
import { invoke } from "@tauri-apps/api/core";
import * as sample from "./sample";
import type {
  ActivityCommit,
  CommitDiff,
  ProjectDetail,
  Settings,
  TextDiff,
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
  openRemote: (id: string): Promise<void> => (inApp ? invoke("open_remote", { id }) : delay(undefined)),
  openUrl: (url: string): Promise<void> =>
    inApp ? invoke("open_url", { url }) : delay(void window.open(url, "_blank", "noopener")),
};

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
