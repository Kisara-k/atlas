import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { inApp } from "../core/api";
import { isRunning, useSessions } from "./sessions";

/** Closing Atlas ends the programs in its terminal, so it asks first while any are running. */
export function CloseGuard() {
  const [asking, setAsking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useSessions((s) => s.sessions).filter(isRunning);

  useEffect(() => {
    if (!inApp) return;
    const un = getCurrentWindow().onCloseRequested((e) => {
      if (!useSessions.getState().sessions.some(isRunning)) return;
      e.preventDefault();
      setAsking(true);
    });
    return () => void un.then((f) => f());
  }, []);
  useEffect(() => {
    if (asking) dialog.current?.showModal();
  }, [asking]);

  if (!asking) return null;
  const names = new Intl.ListFormat("en").format(running.map((s) => s.name));
  return (
    <dialog
      ref={dialog}
      className="dialog glass"
      aria-labelledby="close-title"
      onClose={() => setAsking(false)}
    >
      <div className="dialog-head">
        <h2 id="close-title">Close Atlas?</h2>
      </div>
      <p>
        {names
          ? `${names} ${running.length === 1 ? "is" : "are"} running in Atlas and will stop.`
          : "Nothing is running anymore."}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn quiet" onClick={() => dialog.current?.close()}>
          Keep open
        </button>
        <button type="button" className="btn primary" onClick={() => void getCurrentWindow().destroy()}>
          {names ? "Stop and close" : "Close"}
        </button>
      </div>
    </dialog>
  );
}
