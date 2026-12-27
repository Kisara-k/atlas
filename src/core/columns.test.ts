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
    const fit = (width: number, gap = 10, textScale = 1) =>
      fitColumns(DEFAULT_LAYOUT, { width, gap, textScale });
    expect(fit(2000)).toEqual(DEFAULT_ORDER);
    expect(fit(590)).toEqual(["git", "tags", "time"]);
    expect(fit(570)).toEqual(["git", "time"]);
    expect(fit(370)).toEqual(["time"]);
    expect(fit(MAIN_MIN)).toEqual([]);
    // Compact leaves room for more, larger text for less.
    expect(fit(570, 7)).toEqual(["git", "tags", "time"]);
    expect(fit(590, 10, 1.3)).toEqual(["git", "time"]);
    expect(gridTemplate(["time"])).toBe("minmax(0, 1fr) calc(76px * var(--ui-text-scale))");
  });
});
