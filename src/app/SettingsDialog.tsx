import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../core/api";
import { useStore } from "./store";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const saveSettings = useStore((s) => s.saveSettings);
  const load = useStore((s) => s.load);
  const [root, setRoot] = useState(settings.workspaceRoot);
  const [found, setFound] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    dlg?.showModal();
    api
      .workspaceRoot()
      .then(setFound)
      .catch(() => setFound(""));
    return () => dlg?.close();
  }, []);

  const save = async () => {
    const err = await saveSettings({ workspaceRoot: root.trim() });
    if (err) {
      setError(err);
      return;
    }
    onClose();
    void load();
  };

  return (
    <dialog ref={ref} className="dialog glass" onClose={onClose} aria-labelledby="settings-title">
      <div className="dialog-head">
        <h2 id="settings-title">Settings</h2>
        <button type="button" className="icon-btn" aria-label="Close" data-tip="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span>Workspace folder</span>
          <input
            className="input"
            value={root}
            placeholder="Found automatically"
            onChange={(e) => {
              setRoot(e.target.value);
              setError(null);
            }}
            spellCheck={false}
            size={46}
          />
        </label>
        <p className="hint">
          {found ? (
            <>
              In use: <code>{found}</code>.{" "}
            </>
          ) : null}
          Leave empty to find it from the AGENTIC_WORKSPACE variable or the folders above Atlas. It must
          contain PROJECTS.md and Templates.
        </p>
        {error && <p className="error-text">{error}</p>}
        <p className="hint">
          Pins, personal tags and view choices are stored only by Atlas; projects are never changed.
        </p>
        <div className="dialog-actions">
          <button type="button" className="btn quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
