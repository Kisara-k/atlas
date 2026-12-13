const MIN = 60;
const HOUR = 3600;
const DAY = 86400;

/** "now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "12 Mar", "12 Mar 2025". */
export function relative(unix: number | null | undefined, now = Date.now() / 1000): string {
  if (unix == null) return "never";
  const d = now - unix;
  if (d < 45) return "now";
  if (d < HOUR) return `${Math.max(1, Math.round(d / MIN))} min ago`;
  if (d < DAY) return `${Math.round(d / HOUR)} h ago`;
  if (d < 2 * DAY) return "yesterday";
  if (d < 14 * DAY) return `${Math.floor(d / DAY)} days ago`;
  const date = new Date(unix * 1000);
  const sameYear = date.getFullYear() === new Date(now * 1000).getFullYear();
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** Full local date and time, for tooltips. */
export function stamp(unix: number | null | undefined): string {
  if (unix == null) return "";
  return new Date(unix * 1000).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Local calendar day key, YYYY-MM-DD. */
export function dayKey(unix: number): string {
  const d = new Date(unix * 1000);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Heading for a day in the activity feed. */
export function dayLabel(key: string, now = new Date()): string {
  const today = dayKey(now.getTime() / 1000);
  const yesterday = dayKey(now.getTime() / 1000 - DAY);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(y === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

export function bytes(n: number | null | undefined): string {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A YYYY-MM-DD date as Unix seconds (local midnight), or null. */
export function parseDate(text: string | null | undefined): number | null {
  const m = text?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() / 1000;
}
