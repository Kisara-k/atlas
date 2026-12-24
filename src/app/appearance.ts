// The looks Atlas shows: its own, on the whole page, and the other apps', each in its own area.
import { themeBackend } from "../core/api";
import { createAppearance, type Appearance } from "../theme-kit/appearance";
import manifest from "../../theme-kit.json";

/** Atlas's own id among the apps. */
export const OWN_APP = manifest.app;

export const appearance = createAppearance(themeBackend(OWN_APP));

const others = new Map<string, Appearance>();

/** An app's appearance, to read and change. Made at first use and kept, so going back to it is instant. */
export function appearanceOf(app: string): Appearance {
  if (app === OWN_APP) return appearance;
  let found = others.get(app);
  if (!found) {
    found = createAppearance(themeBackend(app), { scope: app });
    others.set(app, found);
  }
  return found;
}
