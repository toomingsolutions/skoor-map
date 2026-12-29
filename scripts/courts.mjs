// Turns two OpenStreetMap (Overpass) answers into public/courts.json.
//   node scripts/courts.mjs <pitches.json> <places.json>
// A court's code is printed on signs, so a code once given is never changed or given to another court:
// data/codes.json remembers every OSM id that ever got one.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { SITE } from "../src/site.mjs";
import { SPORT_KEYS } from "../src/sports.mjs";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const ALIAS = { multi: "other", football: "soccer", hockey: "ice_hockey", boules: "petanque", five_a_side: "soccer", "table tennis": "table_tennis", streetball: "basketball" };
const CLOSED = new Set(["private", "no", "permit"]);

export function codeFor(id, taken) {
  for (let n = 0; ; n++) {
    let v = createHash("sha256").update(`${id}#${n}`).digest().readUInt32BE(0);
    let code = "";
    for (let i = 0; i < 4; i++) { code += ALPHABET[v % 31]; v = Math.floor(v / 31); }
    if (!taken.has(code)) return code;
  }
}

export function convert(pitches, places, codes) {
  const taken = new Set(Object.values(codes));
  const rows = [];
  for (const e of pitches) {
    const t = e.tags ?? {};
    if (t.leisure !== "pitch" || CLOSED.has(t.access)) continue;
    const raw = (t.sport ?? "").split(";").map((s) => s.trim()).filter(Boolean);
    const known = [...new Set(raw.map((s) => ALIAS[s] ?? s))].filter((s) => SPORT_KEYS.includes(s));
    if (raw.length && !known.length) continue; // skate parks, riding arenas, shooting ranges
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || lon == null) continue;
    const id = `${e.type[0]}${e.id}`;
    if (!codes[id]) { codes[id] = codeFor(id, taken); taken.add(codes[id]); }
    let best = "", dist = Infinity;
    const k = Math.cos((lat * Math.PI) / 180);
    for (const p of places) {
      const d = (p.lat - lat) ** 2 + ((p.lon - lon) * k) ** 2;
      if (d < dist) { dist = d; best = p.tags.name; }
    }
    rows.push([codes[id], +lat.toFixed(5), +lon.toFixed(5), (known.length ? known : ["other"]).map((s) => SPORT_KEYS.indexOf(s)), t.name ?? "", best]);
  }
  return rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// Accepted suggestions: { add: [{ id, lat, lon, sports, name, place, hall, separate }], change: { CODE: { lat, lon, sports, name, place, remove } } }
export function applyEdits(rows, edits, codes) {
  const byCode = new Map(rows.map((r) => [r[0], [...r]]));
  const taken = new Set(Object.values(codes));
  for (const e of edits.add) {
    const id = `u${e.id}`;
    if (!codes[id]) { codes[id] = codeFor(id, taken); taken.add(codes[id]); }
    byCode.set(codes[id], [codes[id], e.lat, e.lon, e.sports, e.name ?? "", e.place, ...(e.hall ? [1] : [])]);
  }
  for (const [code, e] of Object.entries(edits.change)) {
    const c = byCode.get(code);
    if (!c) continue;
    if (e.remove) { byCode.delete(code); continue; }
    byCode.set(code, [code, e.lat ?? c[1], e.lon ?? c[2], e.sports ?? c[3], e.name ?? c[4], e.place ?? c[5], ...c.slice(6)]);
  }
  return [...byCode.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

if (process.argv[1] === import.meta.filename) {
  const read = (f) => JSON.parse(readFileSync(f, "utf8"));
  const [pitches, places] = process.argv.slice(2, 4).map(read);
  const file = new URL("../data/codes.json", import.meta.url);
  const codes = existsSync(file) ? read(file) : {};
  const rows = applyEdits(convert(pitches.elements, places.elements, codes), read(new URL("../data/edits.json", import.meta.url)), codes);
  if (rows.length < SITE.minCourts) throw new Error(`only ${rows.length} courts: refusing to write a broken answer`);
  writeFileSync(file, JSON.stringify(codes, null, 0).replaceAll(",", ",\n") + "\n");
  writeFileSync(new URL("../public/courts.json", import.meta.url), JSON.stringify({ osm: pitches.osm3s.timestamp_osm_base, courts: rows }).replaceAll("],[", "],\n["));
  console.log(`${rows.length} courts, ${rows.filter((r) => r[4]).length} named`);
}
