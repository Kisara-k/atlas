import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorText } from "../core/api";
import { projectTitle } from "../core/apps";
import type { AppLook, ThemedApp } from "../core/types";
import { together, type AppearanceState, type Change } from "../theme-kit/appearance";
import { ThemeScope } from "../theme-kit/ui/AppearanceProvider";
import { AppearanceSettings } from "../theme-kit/ui/AppearanceSettings";
import { Select } from "../theme-kit/ui/Combobox";
import { toast } from "../theme-kit/ui/toast";
import { appearanceOf, OWN_APP } from "./appearance";
import { useStore } from "./store";
import { AppIcon, Empty, Spinner, useLooks } from "./ui";

interface Entry extends ThemedApp {
  name: string;
  look?: AppLook;
}

const presetOptions = (state: AppearanceState) => [
  { value: "", label: "No preset" },
  ...state.presets.map((p) => ({ value: p.id, label: p.name })),
];

/** The apps whose look can be set, read again whenever one of them changes. */
function useThemedApps() {
  const [apps, setApps] = useState<ThemedApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const read = useCallback(async () => {
    try {
      setApps(await api.themedApps());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  // A project may have come or gone with the last scan.
  const scanned = useStore((s) => s.summary?.scannedAt);
  useEffect(() => void read(), [read, scanned]);
  useEffect(() => {
    // One change of a preset reaches several apps at once.
    let timer = 0;
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void read(), 60);
    };
    const stop = api.onThemeVersion(soon);
    window.addEventListener("focus", soon);
    return () => {
      window.clearTimeout(timer);
      stop();
      window.removeEventListener("focus", soon);
    };
  }, [read]);
  return { apps, error };
}

/** Applies a preset to apps, one after another, and says which ones refused. Undo covers all of them. */
async function applyTo(entries: Entry[], preset: string | null, sync: boolean) {
  const changes: Change[] = [];
  for (const e of entries) {
    const look = appearanceOf(e.app!);
    const done = await look.applyPreset(preset, sync);
    if (done) changes.push(done);
    else
      useStore
        .getState()
        .notify(`${e.name}: ${look.snapshot().error ?? "the appearance couldn't be changed"}`, true);
  }
  // One app without changes of its own loses nothing, and its list shows the new preset.
  if (!changes.length || (entries.length === 1 && !(preset && entries[0].state?.modified))) return;
  const name = entries[0].state?.presets.find((p) => p.id === preset)?.name;
  const where = changes.length === 1 ? "1 app" : `${changes.length} apps`;
  const text = name ? `Preset "${name}" applied to ${where}` : `Preset removed from ${where}`;
  toast(
    entries.length === 1 ? `Preset "${name}" applied to ${entries[0].name}` : text,
    "success",
    together(changes),
  );
}

/** The look of every app that uses theme-kit: its preset in the list, all its settings on the right. */
export function AppearancePage() {
  const { apps, error } = useThemedApps();
  const projects = useStore((s) => s.summary?.projects);
  const aliases = useStore((s) => s.settings.aliases);
  const shown = useStore((s) => s.themedApp);
  const [checked, setChecked] = useState<string[]>([]);
  const looks = useLooks(useMemo(() => (apps ?? []).flatMap((a) => a.project ?? []), [apps]));

  const entries = useMemo(() => {
    const named = (apps ?? []).map((a): Entry => {
      const look = a.project ? looks[a.project] : undefined;
      const builds = projects?.find((p) => p.id === a.project)?.builds ?? [];
      return {
        ...a,
        look,
        name: a.project ? projectTitle(a.project, aliases[a.project], builds, look) : "Atlas",
      };
    });
    return named.sort((a, b) => a.name.localeCompare(b.name));
  }, [apps, looks, projects, aliases]);

  if (!apps)
    return (
      <div className="card flush fill center">
        {error ? <Empty title="Can't load the apps">{error}</Empty> : <Spinner label="Loading apps" />}
      </div>
    );

  const usable = entries.filter((e) => e.app && e.state);
  const current = usable.find((e) => e.app === shown) ?? usable[0];
  const picked = usable.filter((e) => checked.includes(e.app!));
  const toggle = (app: string, on: boolean) =>
    setChecked((c) => (on ? [...c, app] : c.filter((x) => x !== app)));

  return (
    <main className="themes">
      <section className="card flush panel" aria-label="Apps">
        <div className="themes-tools">
          <label className="check">
            <input
              type="checkbox"
              checked={picked.length > 0 && picked.length === usable.length}
              ref={(el) => {
                if (el) el.indeterminate = picked.length > 0 && picked.length < usable.length;
              }}
              onChange={(e) => setChecked(e.target.checked ? usable.map((x) => x.app!) : [])}
            />
            {picked.length > 0 ? `${picked.length} selected` : "Select all"}
          </label>
          {picked.length > 0 && <ApplyToSelected entries={picked} />}
        </div>
        <ul className="themes-list">
          {entries.map((e) => (
            <AppRow
              key={e.project ?? OWN_APP}
              e={e}
              current={e === current}
              checked={picked.includes(e)}
              onCheck={(on) => toggle(e.app!, on)}
            />
          ))}
        </ul>
      </section>
      {current && <AppPanel key={current.app} e={current} />}
    </main>
  );
}

function AppRow({
  e,
  current,
  checked,
  onCheck,
}: {
  e: Entry;
  current: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
}) {
  const { state } = e;
  if (!state)
    return (
      <li className="theme-row">
        <span />
        <span className="theme-open">
          <AppIcon look={e.look} name={e.name} />
          <span className="theme-name truncate">{e.name}</span>
          <span className="theme-problem">{e.error}</span>
        </span>
      </li>
    );
  // A preset that was deleted leaves the app without one.
  const preset = state.presets.some((p) => p.id === state.preset) ? state.preset : null;
  return (
    <li className={`theme-row ${current ? "selected" : ""}`}>
      <input
        type="checkbox"
        aria-label={`Select ${e.name}`}
        checked={checked}
        onChange={(ev) => onCheck(ev.target.checked)}
      />
      <button
        type="button"
        className="theme-open"
        aria-current={current ? "true" : undefined}
        onClick={() => useStore.setState({ themedApp: e.app })}
      >
        <AppIcon look={e.look} name={e.name} />
        <span className="theme-name truncate">{e.name}</span>
        {state.synced && <span className="badge good">Synced</span>}
        {preset && state.modified && <span className="badge">Modified</span>}
      </button>
      <Select
        aria-label={`Preset for ${e.name}`}
        value={preset ?? ""}
        options={presetOptions(state)}
        onChange={(next) => void applyTo([e], next || null, !!next && state.synced)}
      />
    </li>
  );
}

function ApplyToSelected({ entries }: { entries: Entry[] }) {
  const [preset, setPreset] = useState("");
  const [sync, setSync] = useState(false);
  const [busy, setBusy] = useState(false);
  const options = presetOptions(entries[0].state!);
  const chosen = options.some((o) => o.value === preset) ? preset : "";
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void applyTo(entries, chosen || null, !!chosen && sync).finally(() => setBusy(false));
      }}
    >
      <Select
        aria-label="Preset for the selected apps"
        value={chosen}
        options={options}
        onChange={setPreset}
      />
      <label
        className="check"
        data-tooltip="Changes to the preset also change the selected apps, and the other way around."
      >
        <input
          type="checkbox"
          checked={!!chosen && sync}
          disabled={!chosen}
          onChange={(e) => setSync(e.target.checked)}
        />
        Keep in sync
      </label>
      <button type="submit" className="btn primary" disabled={busy}>
        Apply
      </button>
    </form>
  );
}

/** The app's settings, drawn in its own look. */
function AppPanel({ e }: { e: Entry }) {
  const panel = (
    <section className="card flush settings-panel" aria-label={`Appearance of ${e.name}`}>
      <h2>
        <AppIcon look={e.look} name={e.name} /> {e.name}
      </h2>
      <AppearanceSettings ownColors={e.app === OWN_APP} />
    </section>
  );
  // Atlas's own look already applies here.
  if (e.app === OWN_APP) return <div className="theme-page">{panel}</div>;
  return (
    <ThemeScope appearance={appearanceOf(e.app!)} scope={e.app!} className="theme-page">
      {panel}
    </ThemeScope>
  );
}
