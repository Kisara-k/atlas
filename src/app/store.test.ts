import { beforeEach, expect, it, vi } from "vitest";

vi.mock("../theme-kit/ui/toast", () => ({ toast: vi.fn() }));
vi.mock("../core/api", () => ({ api: { saveSettings: vi.fn((s: unknown) => Promise.resolve(s)) } }));

import { toast } from "../theme-kit/ui/toast";
import { useStore } from "./store";

const ID = "Apps/harbor";
const store = () => useStore.getState();
const lastUndo = async () => {
  await vi.waitFor(() => expect(toast).toHaveBeenCalled());
  return vi.mocked(toast).mock.lastCall![2]!.undo!;
};

beforeEach(() => {
  vi.mocked(toast).mockReset();
  useStore.setState((s) => ({
    settings: { ...s.settings, tags: { [ID]: ["daily", "mail", "tauri"] }, aliases: {} },
  }));
});

it("puts a removed tag back in its place, beside one added since, and only once", async () => {
  store().setTags(ID, ["daily", "tauri"]);
  const undo = await lastUndo();
  store().setTags(ID, ["daily", "tauri", "new"]);
  await undo();
  await undo();
  expect(store().settings.tags[ID]).toEqual(["daily", "mail", "tauri", "new"]);
});

it("says nothing when a tag is added", async () => {
  store().setTags(ID, ["daily", "mail", "tauri", "new"]);
  await vi.waitFor(() => expect(store().settings.tags[ID]).toHaveLength(4));
  expect(toast).not.toHaveBeenCalled();
});

it("restores the name before, unless the project was renamed again", async () => {
  store().setAlias(ID, "Harbor Mail", "harbor");
  const first = await lastUndo();
  await first();
  expect(store().settings.aliases[ID]).toBeUndefined();

  store().setAlias(ID, "Harbor Mail", "harbor");
  await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
  store().setAlias(ID, "Other", "harbor");
  await expect(vi.mocked(toast).mock.calls[1][2]!.undo!()).rejects.toThrow("renamed again");
  expect(store().settings.aliases[ID]).toBe("Other");
});
