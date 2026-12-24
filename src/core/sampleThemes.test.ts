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

it("lists an app that cannot be used with the reason", () => {
  const broken = sampleThemedApps().filter((a) => !a.state);
  expect(broken.map((a) => [a.app, !!a.error])).toEqual([[null, true]]);
});
