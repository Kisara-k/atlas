import { getCurrentWindow } from "@tauri-apps/api/window";
import { inApp } from "../core/api";
import { WindowControls as Controls } from "../theme-kit/ui/WindowControls";

const win = inApp ? getCurrentWindow() : null;

/** Minimize, maximize or restore, and close, in place of the Windows title bar. */
export function WindowControls() {
  if (!win) return null;
  return (
    <>
      {/* The gap between the cards and the window's top edge moves the window too. */}
      <div className="drag-strip" data-tauri-drag-region aria-hidden />
      <Controls win={win} />
    </>
  );
}
