import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUT,
  DEFAULT_ORDER,
  fitColumns,
  gridTemplate,
  MAIN_MIN,
  moveColumn,
  moveColumnTo,
  normalizeLayout,
  ROW_PADDING,
  toggleColumn,
} from "./columns";

describe("column layout (AC11)", () => {
  it("normalizes a stored layout", () => {
    expect(normalizeLayout(undefined)).toEqual(DEFAULT_LAYOUT);
    const l = normalizeLayout({ order: ["time", "nope", "git", "time"], hidden: ["plan", "x"] });
    expect(l.order).toEqual(["time", "git", "tags", "spark", "plan"]);
    expect(l.hidden).toEqual(["plan"]);
  });

  it("hides, shows and moves columns among the visible ones", () => {
    const hidden = toggleColumn(DEFAULT_LAYOUT, "tags");
    expect(hidden.hidden).toEqual(["tags"]);
    expect(toggleColumn(hidden, "tags").hidden).toEqual([]);
    // With tags hidden, moving git right skips over it.
    expect(moveColumn(hidden, "git", 1).order).toEqual(["tags", "spark", "git", "plan", "time"]);
    expect(moveColumn(DEFAULT_LAYOUT, "git", -1)).toBe(DEFAULT_LAYOUT);
    expect(moveColumnTo(DEFAULT_LAYOUT, "time", "git", "before").order[0]).toBe("time");
  });

  it("drops the lowest-priority columns when narrow", () => {
    expect(fitColumns(DEFAULT_LAYOUT, 2000)).toEqual(DEFAULT_ORDER);
    expect(fitColumns(DEFAULT_LAYOUT, 620)).toEqual(["git", "tags", "time"]);
    expect(fitColumns(DEFAULT_LAYOUT, 600)).toEqual(["git", "time"]);
    expect(fitColumns(DEFAULT_LAYOUT, 400)).toEqual(["time"]);
    expect(fitColumns(DEFAULT_LAYOUT, MAIN_MIN + ROW_PADDING)).toEqual([]);
    expect(gridTemplate(["git", "time"])).toBe("minmax(0, 1fr) 128px 76px");
  });
});
