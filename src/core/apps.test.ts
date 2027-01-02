import { describe, expect, it } from "vitest";
import {
  appEntries,
  DEFAULT_GRID,
  entryLook,
  localUrl,
  normalizeGrid,
  projectTitle,
  shortAbout,
} from "./apps";
import { sampleSummary } from "./sample";

const projects = sampleSummary().projects;

describe("appEntries", () => {
  it("uses the build when there is one, else the Run command, and leaves out what cannot start", () => {
    const list = appEntries(projects, {}, { "Apps/ledger": { icon: null, title: "Home Ledger" } }, []);
    const got = Object.fromEntries(list.map((e) => [e.projectId, [e.name, e.kind]]));
    expect(got["Apps/harbor"]).toEqual(["Harbor", "window"]);
    expect(got["Apps/ledger"]).toEqual(["Home Ledger", "terminal"]);
    expect(got["Apps/missing"]).toBeUndefined();
    expect(got["Experiments/sketch"]).toBeUndefined();
  });

  it("prefers the alias, and tells two shortcuts of one project apart by window title", () => {
    const harbor = projects.find((p) => p.id === "Apps/harbor")!;
    expect(appEntries([harbor], { "Apps/harbor": "Mail" }, {}, [])[0].name).toBe("Mail");
    const second = { ...harbor.builds[0], name: "Harbor Studio", path: "x.lnk" };
    const two = appEntries([{ ...harbor, builds: [...harbor.builds, second] }], {}, {}, []);
    expect(two.map((e) => e.target?.title)).toEqual(["Harbor", "Harbor Studio"]);
  });

  it("shows a program's own icon, else its project's", () => {
    const harbor = projects.find((p) => p.id === "Apps/harbor")!;
    const studio = {
      ...harbor.builds[0],
      name: "Harbor Studio",
      path: "x.lnk",
      target: "C:\\h\\Harbor-Studio.exe",
    };
    const two = appEntries([{ ...harbor, builds: [...harbor.builds, studio] }], {}, {}, []);
    const look = { icon: "project", programIcons: { "harbor-studio": "own" }, title: null };
    expect(two.map((e) => entryLook(e, look)?.icon)).toEqual(["project", "own"]);
  });

  it("follows the hidden categories", () => {
    expect(appEntries(projects, {}, {}, ["Apps"]).every((e) => !e.projectId.startsWith("Apps/"))).toBe(true);
  });
});

it("shortens a description to what the app is", () => {
  expect(shortAbout("Time tracker and timers: a Rust recorder (activity), a viewer. More.")).toBe(
    "Time tracker and timers",
  );
  expect(shortAbout("Local archive (SQLite) of history. FastAPI + React.")).toBe("Local archive of history");
  expect(shortAbout("Tauri 2 + React desktop app: correction tracker, guide. See x.", ["React"])).toBe(
    "Correction tracker, guide",
  );
  expect(shortAbout(null)).toBeNull();
});

it("keeps a stored icon size and padding within the limits", () => {
  expect(normalizeGrid(undefined)).toEqual(DEFAULT_GRID);
  expect(normalizeGrid({ size: 500, padding: "x" })).toEqual({ size: 112, padding: DEFAULT_GRID.padding });
});

describe("localUrl", () => {
  it("finds a complete local address between colour codes and ignores others", () => {
    expect(localUrl("Memoir: \x1b[36mhttp://127.0.0.1:8765\x1b[0m  (library)")).toBe("http://127.0.0.1:8765");
    expect(localUrl("Local: http://localhost:1470/\r\n")).toBe("http://localhost:1470/");
    expect(localUrl("see https://example.com/x \n")).toBeNull();
    expect(localUrl("http://127.0.0.1:87")).toBeNull();
  });
});

it("names a project by its alias, its only shortcut, its page's title, then its folder", () => {
  const harbor = projects.find((p) => p.id === "Apps/harbor")!;
  const look = { icon: null, title: "Page" };
  expect(projectTitle("Apps/harbor", "Mail", harbor.builds, look)).toBe("Mail");
  expect(projectTitle("Apps/harbor", undefined, harbor.builds, look)).toBe("Harbor");
  expect(projectTitle("Apps/home-ledger", undefined, [], look)).toBe("Page");
  expect(projectTitle("Apps/home-ledger")).toBe("Home Ledger");
});
