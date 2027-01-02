import { useEffect, useState } from "react";
import { api } from "../core/api";
import { AppearanceSettings } from "../theme-kit/ui/AppearanceSettings";
import { useStore } from "./store";

/** Atlas's own settings. Everything applies at once. */
export function SettingsPage() {
  const root = useStore((s) => s.settings.workspaceRoot);
  return (
    <main className="settings">
      <section className="card flush settings-panel" aria-labelledby="settings-workspace">
        <h2 id="settings-workspace">Workspace</h2>
        <WorkspaceFolder saved={root} />
      </section>
      <section className="card flush settings-panel" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance">Appearance</h2>
        <AppearanceSettings ownColors />
      </section>
    </main>
  );
}

/** Saved on Enter or on leaving the field; a folder that is not a workspace is not saved. */
function WorkspaceFolder({ saved }: { saved: string }) {
  const saveSettings = useStore((s) => s.saveSettings);
  const load = useStore((s) => s.load);
  // What is being typed; null shows what is saved.
  const [draft, setDraft] = useState<string | null>(null);
  const [found, setFound] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .workspaceRoot()
      .then((path) => live && setFound(path))
      .catch(() => live && setFound(""));
    return () => {
      live = false;
    };
  }, [saved]);

  const save = async () => {
    const next = draft?.trim() ?? saved;
    if (next === saved) return setDraft(null);
    const problem = await saveSettings({ workspaceRoot: next });
    setError(problem);
    if (problem) return;
    setDraft(null);
    void load();
  };

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="field">
        Workspace folder
        <input
          className="input"
          value={draft ?? saved}
          placeholder="Found automatically"
          aria-invalid={error ? true : undefined}
          aria-describedby="workspace-note"
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onBlur={() => void save()}
          spellCheck={false}
        />
      </label>
      {error && (
        <p className="field-problem" role="alert">
          {error}
        </p>
      )}
      <p className="hint" id="workspace-note">
        {found && (
          <>
            In use: <code>{found}</code>.{" "}
          </>
        )}
        Leave empty to find it automatically. The folder must contain PROJECTS.md and Templates.
      </p>
    </form>
  );
}
