import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { inApp } from "../core/api";

/** Minimize, maximize or restore, and close, in place of the Windows title bar. */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!inApp) return;
    const win = getCurrentWindow();
    const sync = () => void win.isMaximized().then(setMaximized);
    sync();
    const un = win.onResized(sync);
    return () => void un.then((f) => f());
  }, []);

  if (!inApp) return null;
  const win = getCurrentWindow();
  return (
    <div className="window-controls">
      {/* The gap between the cards and the window's top edge moves the window too. */}
      <div className="drag-strip" data-tauri-drag-region aria-hidden />
      <button type="button" aria-label="Minimize" onClick={() => void win.minimize()}>
        <Minus size={14} aria-hidden />
      </button>
      <button
        type="button"
        aria-label={maximized ? "Restore" : "Maximize"}
        onClick={() => void win.toggleMaximize()}
      >
        {maximized ? <Copy size={12} className="restore" aria-hidden /> : <Square size={11} aria-hidden />}
      </button>
      <button type="button" className="close" aria-label="Close" onClick={() => void win.close()}>
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}
