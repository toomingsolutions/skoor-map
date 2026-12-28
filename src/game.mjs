export const addPoint = (n, d) => Math.min(300, Math.max(0, n + d));
// A court's level comes from how many matches were saved there: any sport, any part of the court, any age.
// No title for a winner: courts are shared by sports and split into smaller ones, so "the last winner" means nothing.
export const LEVELS = [1, 5, 20, 50, 100];
export function level(matches) {
  const n = LEVELS.filter((x) => matches >= x).length;
  return { n, next: n < LEVELS.length ? LEVELS[n] - matches : 0 };
}
