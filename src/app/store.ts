import { create } from "zustand";
import { api, errorText } from "../core/api";
import { DEFAULT_GRID, normalizeGrid, type AppGrid } from "../core/apps";
import { DEFAULT_LAYOUT, normalizeLayout, type ColumnLayout } from "../core/columns";
import {
  categoryOf,
  DEFAULT_FILTERS,
  DEFAULT_HIDDEN,
  displayName,
  normalizeFilters,
  normalizeHidden,
  type Filters,
} from "../core/filter";
import type { ActivityCommit, ProjectDetail, Settings, WorkspaceSummary } from "../core/types";
import { toast } from "../theme-kit/ui/toast";

export type View = "apps" | "projects" | "activity" | "appearance" | "settings";
export type Tab = "overview" | "plan" | "handoff" | "history" | "commits" | "changes" | "docs";

interface Ui {
  filters: Filters;
  view: View;
  selected: string | null;
  tab: Tab;
  columns: ColumnLayout;
  hiddenCategories: string[];
  hiddenApps: string[];
  appGrid: AppGrid;
}

interface DetailState {
  data?: ProjectDetail;
  loading: boolean;
  error?: string;
}

interface Store {
  summary: WorkspaceSummary | null;
  loading: boolean;
  error: string | null;
  settings: Settings;
  filters: Filters;
  view: View;
  selected: string | null;
  tab: Tab;
  columns: ColumnLayout;
  /** Categories left out of the project list and the activity view. */
  hiddenCategories: string[];
  /** Apps left out of the Apps page, by entry key. */
  hiddenApps: string[];
  appGrid: AppGrid;
  /** The app whose look the Appearance page shows. */
  themedApp: string | null;
  /** The project whose list row shows its tag field. */
  tagEdit: string | null;
  /** A project whose title should open for setting its alias, until the title takes it. */
  aliasEdit: string | null;
  /** A commit to show when the commits tab opens (from the activity feed). */
  focusCommit: string | null;
  details: Record<string, DetailState>;
  activity: ActivityCommit[] | null;
  activityError: string | null;

  init: () => Promise<void>;
  load: () => Promise<void>;
  loadDetail: (id: string, force?: boolean) => Promise<void>;
  loadActivity: () => Promise<void>;
  select: (id: string | null) => void;
  setTab: (tab: Tab) => void;
  setView: (view: View) => void;
  setFilters: (patch: Partial<Filters>) => void;
  setColumns: (columns: ColumnLayout) => void;
  toggleCategory: (category: string) => void;
  toggleApp: (key: string) => void;
  setAppGrid: (patch: Partial<AppGrid>) => void;
  /** Opens the tag field in a project's list row, or closes it with null. */
  editTags: (id: string | null) => void;
  /** Selects a project and opens its title for renaming. */
  editAlias: (id: string | null) => void;
  togglePin: (id: string) => void;
  /** Sets the display name; blank or the folder name itself removes the alias. */
  setAlias: (id: string, alias: string, folderName: string) => void;
  setTags: (id: string, tags: string[]) => void;
  saveSettings: (patch: Partial<Settings>) => Promise<string | null>;
  openCommit: (projectId: string, hash: string) => void;
  notify: (text: string, bad?: boolean) => void;
  act: (label: string, run: () => Promise<void>) => Promise<void>;
}

const EMPTY_SETTINGS: Settings = { workspaceRoot: "", pins: [], tags: {}, aliases: {}, ui: null };

function readUi(settings: Settings): Partial<Ui> {
  const ui = settings.ui as Partial<Ui> | null;
  if (!ui || typeof ui !== "object") return {};
  return {
    ...ui,
    filters: normalizeFilters(ui.filters),
    columns: normalizeLayout(ui.columns),
    hiddenCategories: normalizeHidden(ui.hiddenCategories),
  };
}

/** Drops a category filter and a selection that point into a hidden category. */
function withoutHidden(s: Pick<Ui, "filters" | "selected" | "hiddenCategories">) {
  const { filters, selected, hiddenCategories: hidden } = s;
  return {
    hiddenCategories: hidden,
    filters: hidden.includes(filters.category) ? { ...filters, category: "" } : filters,
    selected: selected && hidden.includes(categoryOf(selected)) ? null : selected,
  };
}

/** A project's displayed name: its alias, else its folder name. */
export const useDisplayName = (p: { id: string; name: string }) =>
  useStore((s) => displayName(p, s.settings.aliases));

let saveTimer = 0;

export const useStore = create<Store>((set, get) => {
  // Persist view state shortly after it changes.
  const persist = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const { filters, view, selected, tab, columns, hiddenCategories, hiddenApps, appGrid, settings } =
        get();
      // Atlas opens on the page last worked in, not in its settings.
      const last = (settings.ui as Partial<Ui> | null)?.view ?? "projects";
      const page = view === "settings" ? last : view;
      const ui: Ui = { filters, view: page, selected, tab, columns, hiddenCategories, hiddenApps, appGrid };
      const next = { ...settings, ui };
      set({ settings: next });
      api.saveSettings(next).catch(() => {});
    }, 400);
  };

  return {
    summary: null,
    loading: false,
    error: null,
    settings: EMPTY_SETTINGS,
    filters: DEFAULT_FILTERS,
    view: "projects",
    selected: null,
    tab: "overview",
    columns: DEFAULT_LAYOUT,
    hiddenCategories: DEFAULT_HIDDEN,
    hiddenApps: [],
    appGrid: DEFAULT_GRID,
    themedApp: null,
    tagEdit: null,
    aliasEdit: null,
    focusCommit: null,
    details: {},
    activity: null,
    activityError: null,

    init: async () => {
      try {
        const settings = { ...EMPTY_SETTINGS, ...(await api.getSettings()) };
        const ui = readUi(settings);
        set({
          settings,
          ...withoutHidden({
            filters: ui.filters ?? DEFAULT_FILTERS,
            selected: ui.selected ?? null,
            hiddenCategories: ui.hiddenCategories ?? DEFAULT_HIDDEN,
          }),
          view: ui.view ?? "projects",
          tab: ui.tab ?? "overview",
          columns: ui.columns ?? DEFAULT_LAYOUT,
          hiddenApps: Array.isArray(ui.hiddenApps) ? ui.hiddenApps : [],
          appGrid: normalizeGrid(ui.appGrid),
        });
      } catch {
        // Defaults are fine.
      }
      await get().load();
    },

    load: async () => {
      if (get().loading) return;
      set({ loading: true });
      try {
        const summary = await api.summary();
        const { selected } = get();
        const keep = selected && summary.projects.some((p) => p.id === selected);
        set({
          summary,
          error: null,
          loading: false,
          selected: keep ? selected : null,
          // Details and activity are reloaded lazily after a refresh.
          details: {},
          activity: get().view === "activity" ? get().activity : null,
        });
        const sel = get().selected;
        if (sel) void get().loadDetail(sel);
        if (get().view === "activity") void get().loadActivity();
      } catch (e) {
        set({ error: errorText(e), loading: false });
      }
    },

    loadDetail: async (id, force = false) => {
      const cur = get().details[id];
      if (!force && (cur?.loading || cur?.data)) return;
      set((s) => ({ details: { ...s.details, [id]: { ...cur, loading: true, error: undefined } } }));
      try {
        const data = await api.detail(id);
        set((s) => ({ details: { ...s.details, [id]: { data, loading: false } } }));
      } catch (e) {
        set((s) => ({ details: { ...s.details, [id]: { loading: false, error: errorText(e) } } }));
      }
    },

    loadActivity: async () => {
      try {
        set({ activity: await api.activity(), activityError: null });
      } catch (e) {
        set({ activityError: errorText(e) });
      }
    },

    select: (id) => {
      set({ selected: id, focusCommit: null });
      if (id) void get().loadDetail(id);
      persist();
    },
    setTab: (tab) => {
      set({ tab });
      persist();
    },
    setView: (view) => {
      set({ view });
      if (view === "activity" && !get().activity) void get().loadActivity();
      persist();
    },
    setFilters: (patch) => {
      set((s) => ({ filters: { ...s.filters, ...patch } }));
      persist();
    },
    setColumns: (columns) => {
      set({ columns });
      persist();
    },
    toggleCategory: (category) => {
      set((s) => {
        const hidden = s.hiddenCategories;
        const next = hidden.includes(category) ? hidden.filter((c) => c !== category) : [...hidden, category];
        return withoutHidden({ ...s, hiddenCategories: next });
      });
      persist();
    },
    toggleApp: (key) => {
      set((s) => ({
        hiddenApps: s.hiddenApps.includes(key)
          ? s.hiddenApps.filter((k) => k !== key)
          : [...s.hiddenApps, key],
      }));
      persist();
    },
    setAppGrid: (patch) => {
      set((s) => ({ appGrid: { ...s.appGrid, ...patch } }));
      persist();
    },
    editTags: (id) => set({ tagEdit: id }),
    editAlias: (id) => {
      set({ aliasEdit: id });
      if (id) {
        set({ view: "projects" });
        get().select(id);
      }
    },
    setAlias: (id, alias, folderName) => {
      const before = get().settings.aliases[id];
      const clean = alias.trim();
      const after = clean && clean !== folderName ? clean : undefined;
      if (after === before) return;
      const put = (name: string | undefined) => {
        const next = { ...get().settings.aliases };
        if (name) next[id] = name;
        else delete next[id];
        return get().saveSettings({ aliases: next });
      };
      void put(after).then((problem) => {
        if (problem) return toast(problem, "error");
        return toast(after ? `Renamed to ${after}` : "Name reset", "success", {
          undo: async () => {
            if (get().settings.aliases[id] !== after) throw new Error("This was renamed again since.");
            const failed = await put(before);
            if (failed) throw new Error(failed);
          },
        });
      });
    },
    togglePin: (id) => {
      const { settings } = get();
      const pins = settings.pins.includes(id)
        ? settings.pins.filter((p) => p !== id)
        : [...settings.pins, id];
      void get().saveSettings({ pins });
    },
    setTags: (id, tags) => {
      const before = get().settings.tags[id] ?? [];
      const clean = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
      const removed = before.filter((t) => !clean.includes(t));
      const put = (list: string[]) => {
        const next = { ...get().settings.tags };
        if (list.length) next[id] = list;
        else delete next[id];
        return get().saveSettings({ tags: next });
      };
      void put(clean).then((problem) => {
        if (problem) return toast(problem, "error");
        if (!removed.length) return;
        return toast(
          removed.length === 1 ? `Tag "${removed[0]}" removed` : `${removed.length} tags removed`,
          "success",
          {
            // Back in their places, beside any tag added since.
            undo: async () => {
              const now = get().settings.tags[id] ?? [];
              const back = before.filter((t) => removed.includes(t) || now.includes(t));
              const failed = await put([...back, ...now.filter((t) => !back.includes(t))]);
              if (failed) throw new Error(failed);
            },
          },
        );
      });
    },
    saveSettings: async (patch) => {
      const prev = get().settings;
      const next = { ...prev, ...patch };
      set({ settings: next });
      try {
        set({ settings: await api.saveSettings(next) });
        return null;
      } catch (e) {
        set({ settings: prev });
        return errorText(e);
      }
    },
    openCommit: (projectId, hash) => {
      set({ view: "projects", selected: projectId, tab: "commits", focusCommit: hash });
      void get().loadDetail(projectId);
      persist();
    },
    notify: (text, bad = false) => void toast(text, bad ? "error" : "success"),
    act: async (label, run) => {
      try {
        await run();
        if (label) get().notify(label);
      } catch (e) {
        get().notify(errorText(e), true);
      }
    },
  };
});

/** Every personal tag in use, sorted. */
export function useKnownTags(): string[] {
  const tags = useStore((s) => s.settings.tags);
  return [...new Set(Object.values(tags).flat())].sort((a, b) => a.localeCompare(b));
}
