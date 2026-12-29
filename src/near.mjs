// Which court is somebody standing at? Metres from ([lat, lon]) to every court near enough, the nearest first. A phone inside a hall may be off by
// a hundred metres and more, so how sure it is of itself widens the circle, up to a point.
export function metres([lat, lon], [, a, b]) {
  return Math.hypot((a - lat) * 111_200, (b - lon) * 111_320 * Math.cos((lat * Math.PI) / 180));
}
export function here(courts, at, accuracy = 0, limit = 6) {
  const reach = 250 + Math.min(Math.max(0, accuracy), 350);
  return courts.map((c) => [c, metres(at, c)]).filter(([, m]) => m <= reach).sort((x, y) => x[1] - y[1]).slice(0, limit).map(([c]) => c);
}
