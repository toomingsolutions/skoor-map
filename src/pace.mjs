// How long an open page waits before it asks again, in seconds; null: not until somebody touches it.
// Cloudflare's free plan allows 100,000 requests a day for the whole account, so a quiet page asks once a minute.
export function pace({ page, liveHere, liveAnywhere, idleMinutes }) {
  if (page === "busy") return null;
  if (page === "court" && liveHere) return idleMinutes < 90 ? 10 : null; // watching needs no touching
  if (idleMinutes >= 10) return null;
  return page === "map" && liveAnywhere ? 30 : 60;
}
