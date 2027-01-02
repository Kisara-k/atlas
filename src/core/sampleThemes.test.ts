import { expect, it } from "vitest";
import type { AppearanceState } from "../theme-kit/appearance";
import { onSampleVersion, sampleTheme, sampleThemedApps } from "./sampleThemes";

const call = (app: string, op: string, args = {}) => sampleTheme(app, op, args) as AppearanceState;

it("keeps synced apps together and tells the page about each", () => {
  const changed: string[] = [];
  const stop = onSampleVersion((app) => changed.push(app));
  call("harbor", "apply", { preset: "graphite", sync: true });
  call("beacon", "patch", { settings: { radius: 3 } });
  stop();
  expect(call("harbor", "state").settings.radius).toBe(3);
  expect(call("ledger", "state").settings.radius).not.toBe(3);
  expect(changed).toContain("harbor");
});

it("keeps a color of its own out of the preset", () => {
  call("ledger", "apply", { preset: "graphite", sync: true });
  call("ledger", "own_color", { setting: "accent", on: true });
  call("ledger", "patch", { settings: { accent: "#ff0000", radius: 5 } });
  const other = call("beacon", "state").settings;
  expect([other.radius, other.accent === "#ff0000"]).toEqual([5, false]);
  call("beacon", "patch", { settings: { accent: "#00ff00" } });
  expect(call("ledger", "state").settings.accent).toBe("#ff0000");
  expect(call("ledger", "own_color", { setting: "accent", on: false }).settings.accent).toBe("#00ff00");
});

it("lists an app that cannot be used with the reason", () => {
  const broken = sampleThemedApps().filter((a) => !a.state);
  expect(broken.map((a) => [a.app, !!a.error])).toEqual([[null, true]]);
});
