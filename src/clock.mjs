// The match clock on the phone that keeps score. Kept as "played so far, and running since", so a sleeping page loses no time.
export const newClock = () => ({ ms: 0, since: null });
export const played = (c, now) => c.ms + (c.since === null ? 0 : Math.max(0, now - c.since));
export const startStop = (c, now) => (c.since === null ? { ms: c.ms, since: now } : { ms: played(c, now), since: null });
// Football counts up, past the end too (added time); the others count down and stand still at nought.
export function face(ms, minutes, up) {
  const whole = minutes * 60_000;
  const s = up ? Math.floor(ms / 1000) : Math.ceil(Math.max(0, whole - ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export const isUp = (ms, minutes) => ms >= minutes * 60_000;

// What a phone sent about its clock, or null.
export function checkClock(k) {
  const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  if (!k || !int(k.n, 1, 20) || !int(k.of, 1, 10) || !int(k.minutes, 1, 90) || !int(k.ms, 0, 10_800_000)) return null;
  return { n: k.n, of: k.of, minutes: k.minutes, ms: k.ms, overtime: k.overtime === true, up: k.up === true, runs: k.runs === true };
}
// For those who watch: the time went on since the phone last wrote.
export const clockNow = (k, at, now) => (k ? { ...k, ms: k.runs ? k.ms + Math.max(0, now - at) : k.ms } : null);
