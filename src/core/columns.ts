/** The project list's optional columns: definitions, stored layout and fitting to a width. */

export type ColumnKey = "git" | "tags" | "spark" | "plan" | "time";

export interface ColumnDef {
  key: ColumnKey;
  label: string;
  /** Fixed track width in px. */
  width: number;
  /** Right-aligned content (times). */
  end?: boolean;
}

export const COLUMNS: Record<ColumnKey, ColumnDef> = {
  git: { key: "git", label: "Git", width: 128 },
  tags: { key: "tags", label: "Tags", width: 120 },
  spark: { key: "spark", label: "12 weeks", width: 72 },
  plan: { key: "plan", label: "Plan", width: 74 },
  time: { key: "time", label: "Active", width: 76, end: true },
};

export const DEFAULT_ORDER: ColumnKey[] = ["git", "tags", "spark", "plan", "time"];

/** When the list is too narrow, visible columns are dropped in this order. */
export const DROP_ORDER: ColumnKey[] = ["spark", "plan", "tags", "git", "time"];

export interface ColumnLayout {
  order: ColumnKey[];
  hidden: ColumnKey[];
}

export const DEFAULT_LAYOUT: ColumnLayout = { order: DEFAULT_ORDER, hidden: [] };

const isKey = (v: unknown): v is ColumnKey => typeof v === "string" && v in COLUMNS;

/** A stored layout made valid: unknown keys dropped, duplicates removed, new columns appended. */
export function normalizeLayout(raw: unknown): ColumnLayout {
  const r = (raw && typeof raw === "object" ? raw : {}) as { order?: unknown; hidden?: unknown };
  const order = [...new Set(Array.isArray(r.order) ? r.order.filter(isKey) : [])];
  for (const k of DEFAULT_ORDER) if (!order.includes(k)) order.push(k);
  const hidden = [...new Set(Array.isArray(r.hidden) ? r.hidden.filter(isKey) : [])];
  return { order, hidden };
}

export function toggleColumn(l: ColumnLayout, key: ColumnKey): ColumnLayout {
  const hidden = l.hidden.includes(key) ? l.hidden.filter((k) => k !== key) : [...l.hidden, key];
  return { ...l, hidden };
}

/** Moves a column one place among the visible columns (delta -1 left, +1 right). */
export function moveColumn(l: ColumnLayout, key: ColumnKey, delta: -1 | 1): ColumnLayout {
  const visible = l.order.filter((k) => !l.hidden.includes(k));
  const i = visible.indexOf(key);
  const other = visible[i + delta];
  if (i < 0 || !other) return l;
  return moveColumnTo(l, key, other, delta > 0 ? "after" : "before");
}

/** Places `key` just before or after `target`. */
export function moveColumnTo(
  l: ColumnLayout,
  key: ColumnKey,
  target: ColumnKey,
  side: "before" | "after",
): ColumnLayout {
  if (key === target) return l;
  const order = l.order.filter((k) => k !== key);
  const at = order.indexOf(target);
  if (at < 0) return l;
  order.splice(side === "before" ? at : at + 1, 0, key);
  return { ...l, order };
}

/** Layout constants of the list row, in px (see `.row` and `.list-head` in app.css). */
export const MAIN_MIN = 220;
export const ROW_GAP = 10;
export const ROW_PADDING = 32;

/** The visible columns, in order, that fit beside the project name in a list `width` px wide. */
export function fitColumns(l: ColumnLayout, width: number): ColumnKey[] {
  let shown = l.order.filter((k) => !l.hidden.includes(k));
  const need = (cols: ColumnKey[]) =>
    MAIN_MIN + ROW_PADDING + cols.reduce((sum, k) => sum + COLUMNS[k].width + ROW_GAP, 0);
  for (const drop of DROP_ORDER) {
    if (need(shown) <= width) break;
    shown = shown.filter((k) => k !== drop);
  }
  return shown;
}

export function gridTemplate(cols: ColumnKey[]): string {
  return ["minmax(0, 1fr)", ...cols.map((k) => `${COLUMNS[k].width}px`)].join(" ");
}
