import { SITE } from "./site.mjs";
import { SPORTS } from "./sports.mjs";
export const KINDS = ["add", "name", "sport", "place", "gone", "private", "other"];

export function cleanText(v, max) {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  return s && [...s].length <= max ? s : null;
}
const { west, south, east, north } = SITE.area;
const inArea = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && lat > south && lat < north && lon > west && lon < east;

export function checkSuggestion(b, court) {
  const kind = b?.kind;
  if (!KINDS.includes(kind) || (kind === "add") !== (court === null)) return { error: "kind" };
  if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return { error: "id" };
  const v = { id: b.id, court, kind, lat: null, lon: null, sports: null, name: null, note: null, hall: kind === "add" && b.hall === true ? 1 : 0 };
  if (kind === "add" || kind === "place") {
    if (!inArea(b.lat, b.lon)) return { error: "place" };
    v.lat = +b.lat.toFixed(5); v.lon = +b.lon.toFixed(5);
  }
  if (kind === "add" || kind === "sport") {
    const s = Array.isArray(b.sports) ? [...new Set(b.sports)] : [];
    if (!s.length || s.length > 8 || !s.every((i) => Number.isInteger(i) && SPORTS[i])) return { error: "sport" };
    v.sports = JSON.stringify(s);
  }
  if (b.name) { v.name = cleanText(b.name, 60); if (!v.name) return { error: "name" }; }
  if (b.note) { v.note = cleanText(b.note, 200); if (!v.note) return { error: "note" }; }
  if ((kind === "name" && !v.name) || (kind === "other" && !v.note) || (v.hall && !v.name)) return { error: "empty" };
  return { value: v };
}
