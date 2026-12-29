// Whether an open page should hold a live connection. Not while keeping score, out of sight or forgotten; watching a live game needs no touching.
export function wantsLive({ page, liveHere, idleMinutes }) {
  if (page === "busy") return false;
  return idleMinutes < (page === "court" && liveHere ? 120 : 10);
}
// Seconds until the next try after `failed` attempts in a row.
export const retryAfter = (failed) => Math.min(60, 2 ** failed);
