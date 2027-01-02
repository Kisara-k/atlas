// Invented apps for the Appearance page in a plain browser. Colors come from sample-themes.json, which
// the Rust kit wrote (`write_sample_themes` in theme.rs), so a color picked here changes the setting
// only; corners, borders, mode, contrast, transparency, density, text and presets work as in the app.
// A browser zooms the page itself, so only two of the other apps offer Zoom.
import {
  DENSITY,
  edgeColor,
  type AppearanceSettings,
  type AppearanceState,
  type ColorSetting,
  type HexColor,
  type NumberSetting,
} from "../theme-kit/appearance";
import type { ThemedApp } from "./types";
import looks from "./sample-themes.json";

type LookId = keyof typeof looks;
interface Preset {
  id: string;
  name: string;
  built_in: boolean;
  look: LookId;
  settings: AppearanceSettings;
}
interface App {
  project: string | null;
  look: LookId;
  defaults: AppearanceSettings;
  settings: AppearanceSettings;
  preset: string | null;
  synced: boolean;
  own: ColorSetting[];
  palette: HexColor[];
  zoom: boolean;
}

const settingsOf = (look: LookId) => looks[look].settings as AppearanceSettings;
const app = (project: string | null, look: LookId, preset: LookId | null, more: Partial<App> = {}): App => ({
  project,
  look,
  defaults: settingsOf(look),
  settings: settingsOf(look),
  preset,
  synced: false,
  own: [],
  palette: [],
  zoom: false,
  ...more,
});

let presets: Preset[] = [
  {
    id: "glass-green",
    name: "Glass Green",
    built_in: true,
    look: "glass-green",
    settings: settingsOf("glass-green"),
  },
  { id: "graphite", name: "Graphite", built_in: true, look: "graphite", settings: settingsOf("graphite") },
  { id: "tempo", name: "Tempo", built_in: true, look: "tempo", settings: settingsOf("tempo") },
  {
    id: "evening",
    name: "Evening",
    built_in: false,
    look: "tempo",
    settings: { ...settingsOf("tempo"), radius: 4 },
  },
];
const originals = new Map(presets.map((p) => [p.id, { ...p }]));
const edited = new Set<string>();
const apps = new Map<string, App>([
  ["dev.local.atlas", app(null, "atlas", null)],
  ["beacon", app("Apps/beacon", "graphite", "graphite", { synced: true, zoom: true })],
  [
    "harbor",
    app("Apps/harbor", "tempo", "tempo", {
      settings: { ...settingsOf("tempo"), radius: 2, mode: "light" },
      zoom: true,
    }),
  ],
  ["ledger", app("Apps/ledger", "glass-green", null)],
]);

const listeners = new Set<(app: string, version: string) => void>();
export function onSampleVersion(listener: (app: string, version: string) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function sampleThemedApps(): ThemedApp[] {
  const found = [...apps].map(([id, a]) => ({ app: id, project: a.project, state: stateOf(a), error: null }));
  const error = 'theme-kit.json: "app" must be the name of the app\'s settings folder';
  return [...found, { app: null, project: "Apps/broken-manifest", state: null, error }];
}

const presetOf = (a: App) => presets.find((p) => p.id === a.preset);

function effective(s: AppearanceSettings): Record<NumberSetting, number> {
  const or = (value: number | "linked", above: number) => (value === "linked" ? above : value);
  const field_corners = or(s.field_corners, s.radius);
  const field_border = s.contrast === "more" ? 100 : or(s.field_border, s.panel_border);
  return {
    radius: s.radius,
    field_corners,
    button_corners: or(s.button_corners, field_corners),
    panel_border: s.panel_border,
    field_border,
    button_border: or(s.button_border, field_border),
  };
}

/** These settings, with the colors the app keeps to itself. */
const withOwn = (a: App, settings: AppearanceSettings) => ({
  ...settings,
  ...Object.fromEntries(a.own.map((key) => [key, a.settings[key]])),
});

const same = (a: AppearanceSettings, b: AppearanceSettings) =>
  (Object.keys(a) as (keyof AppearanceSettings)[]).every((key) => a[key] === b[key]);

function stateOf(a: App): AppearanceState {
  const preset = presetOf(a);
  const state = {
    settings: a.settings,
    effective: effective(a.settings),
    preset: preset?.id ?? null,
    synced: !!preset && a.synced,
    own_colors: a.own,
    modified: !(preset && a.synced) && !same(a.settings, preset ? withOwn(a, preset.settings) : a.defaults),
    presets: presets.map(({ id, name, built_in, settings }) => ({
      id,
      name,
      built_in,
      edited: built_in && edited.has(id),
      accent: settings.accent,
      surface: settings.surface,
    })),
    palette: a.palette,
    transparency_available: true,
    zoom_available: a.zoom,
    warnings: [],
    paths: { settings: "C:\\Sample\\appearance.toml", presets: "C:\\Sample\\presets" },
  };
  return { ...state, version: JSON.stringify([state, a.look]) };
}

/** The stylesheet the kit writes, from the prepared colors. */
function cssOf(a: App): string {
  const s = a.settings;
  const e = effective(s);
  const level =
    s.contrast === "more" ? "more solid" : s.transparency === "off" ? "standard solid" : "standard glass";
  const colors = looks[a.look].colors as Record<string, Record<string, string>>;
  const block = (mode: "light" | "dark") => {
    const roles = Object.entries(colors[`${mode} ${level}`]).map(([role, color]) => `--t-${role}: ${color};`);
    const blur = level.endsWith("glass") ? "blur(18px) saturate(1.2)" : "none";
    const status = `--t-status-mix: ${s.contrast === "more" ? 50 : 0}%;`;
    return `:root { --t-mode: ${mode}; color-scheme: ${mode}; --t-blur: ${blur}; ${status} ${roles.join(" ")} }`;
  };
  const font = s.font === "system" ? "" : `--t-font: "${s.font}";`;
  const motion = s.animations === "system" ? "" : `--t-motion: ${s.animations === "on" ? 1 : 0};`;
  return [
    `:root { --t-radius: ${e.radius}px; --t-radius-lg: ${e.radius * 1.5}px; --t-radius-sm: ${e.radius * 0.625}px;
      --t-radius-xs: ${e.radius * 0.5}px; --t-field-radius: ${e.field_corners}px; --t-button-radius: ${e.button_corners}px;
      --t-control-radius: var(--t-field-radius); --t-outline: ${edgeColor(e.panel_border)};
      --t-field-border-color: ${edgeColor(e.field_border)}; --t-button-border-color: ${edgeColor(e.button_border)};
      --t-scrollbar-opacity: ${s.scrollbar_opacity}%; --t-scrollbar-highlight: ${s.scrollbar_highlight}%;
      --t-compact: ${DENSITY[s.density]}; --t-text-scale: ${s.text_size / 100}; ${font} ${motion} }`,
    ...(s.mode === "system"
      ? (["light", "dark"] as const).map((m) => `@media (prefers-color-scheme: ${m}) { ${block(m)} }`)
      : [block(s.mode)]),
  ].join("\n");
}

// The kit puts back only the files of one change; here everything goes back to the moment before it.
const saved = new Map<number, () => void>();
let lastChange = 0;
function remember(): number {
  const [oldPresets, oldApps, oldEdited] = structuredClone([presets, apps, edited] as const);
  saved.set(++lastChange, () => {
    presets = oldPresets;
    oldApps.forEach((a, id) => apps.set(id, a));
    edited.clear();
    oldEdited.forEach((id) => edited.add(id));
  });
  return lastChange;
}

/** The app's settings for its preset, which keeps its value of a color the app keeps to itself. */
const withPreset = (a: App, preset: Preset): AppearanceSettings => ({
  ...a.settings,
  ...Object.fromEntries(a.own.map((key) => [key, preset.settings[key]])),
});

function change(a: App, settings: AppearanceSettings, look = a.look) {
  a.settings = settings;
  a.look = look;
}

/** service.rs in short. */
export function sampleTheme(id: string, op: string, args: Record<string, unknown> = {}): unknown {
  let a = apps.get(id);
  if (!a) throw new Error(`${id} is not an app with a theme-kit.json`);
  const preset = presetOf(a);
  const named = presets.find((p) => p.id === args.preset);
  const undo = ["state", "css", "reveal", "undo"].includes(op) ? null : remember();
  switch (op) {
    case "css":
      return { css: cssOf(a), version: stateOf(a).version };
    case "patch": {
      const settings = { ...a.settings, ...(args.settings as Partial<AppearanceSettings> | undefined) };
      change(a, settings);
      if (preset && a.synced) {
        preset.settings = withPreset(a, preset);
        edited.add(preset.id);
      }
      const gone = (args.palette_remove as HexColor[]) ?? [];
      const all = [...a.palette, ...((args.palette_add as HexColor[]) ?? [])];
      a.palette = [...new Set(all)].filter((c) => !gone.includes(c));
      break;
    }
    case "apply":
      a.preset = named?.id ?? null;
      a.synced = !!named && args.sync === true;
      if (named) change(a, withOwn(a, named.settings), named.look);
      break;
    case "sync":
      a.synced = args.on === true && !!preset;
      if (a.synced && preset) change(a, withOwn(a, preset.settings), preset.look);
      break;
    case "own_color": {
      const others = a.own.filter((key) => key !== args.setting);
      a.own = args.on === true ? [...others, args.setting as ColorSetting].sort() : others;
      break;
    }
    case "reset":
      change(a, preset ? withOwn(a, preset.settings) : a.defaults, preset?.look);
      break;
    case "create_preset": {
      const created = { id: `preset-${presets.length}`, name: String(args.name), built_in: false };
      presets = [...presets, { ...created, look: a.look, settings: a.settings }];
      a.preset = created.id;
      a.synced = false;
      break;
    }
    case "rename_preset":
      if (named) {
        named.name = String(args.name);
        edited.add(named.id);
      }
      break;
    case "save_preset":
      if (preset) {
        Object.assign(preset, { settings: withPreset(a, preset), look: a.look });
        edited.add(preset.id);
      }
      break;
    case "reset_preset":
      if (named) {
        Object.assign(named, originals.get(named.id));
        edited.delete(named.id);
      }
      break;
    case "delete_preset":
      presets = presets.filter((p) => p !== named);
      break;
    case "undo": {
      const back = saved.get(Number(args.change));
      if (!back) throw new Error("This can't be undone anymore.");
      saved.delete(Number(args.change));
      back();
      a = apps.get(id)!;
      break;
    }
  }
  if (op !== "state") {
    for (const other of apps.values()) {
      const synced = other.synced ? presetOf(other) : undefined;
      if (synced) change(other, withOwn(other, synced.settings), synced.look);
    }
    for (const [other, look] of apps) listeners.forEach((l) => l(other, stateOf(look).version));
  }
  return { ...stateOf(a), undo };
}
