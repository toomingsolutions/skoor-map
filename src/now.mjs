import { clockNow } from "./clock.mjs";

export const LIVE_FOR = 5 * 60_000; // a game not heard from this long is over or in a pocket

// What is being played, as everybody may see it. `age`: how long ago the phone wrote, so a page can drop a silent game by itself.
export async function nowBody(env) {
  const now = Date.now();
  const [{ results }, played] = await env.DB.batch([
    env.DB.prepare("SELECT court, ref, sport, a, b, sa, sb, sets, pts, clock, label, at, masked, filmed, cup FROM live WHERE at > ? ORDER BY at DESC LIMIT 200").bind(now - LIVE_FOR),
    env.DB.prepare("SELECT n FROM counters WHERE name = 'played'"),
  ]);
  const live = results.map(({ masked, filmed, sets, pts, clock, at, ...g }) => ({
    ...g, filmed: filmed === 1, ...(masked === 1 ? { a: null, b: null, label: null } : {}), sets: JSON.parse(sets), pts: JSON.parse(pts), clock: clockNow(JSON.parse(clock), at, now), age: now - at,
  }));
  return { live, played: played.results[0].n };
}
