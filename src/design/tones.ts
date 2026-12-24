// Project colours in the activity view: assigned by position in the project list, so the
// projects shown together never share a colour until there are more than eight.
const TONES = 8;

export function toneAt(index: number): string {
  return `var(--app-tone-${(Math.max(0, index) % TONES) + 1})`;
}
