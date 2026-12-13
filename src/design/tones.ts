// Project colours in the activity view: assigned by position in the project list, so the
// projects shown together never share a colour until there are more than eight.
const TONES = ["#5fd3a8", "#6cb6ff", "#f0b35b", "#f08fb0", "#b79cff", "#7fd7e6", "#d6c36a", "#f29a76"];

export function toneAt(index: number): string {
  return TONES[Math.max(0, index) % TONES.length];
}
