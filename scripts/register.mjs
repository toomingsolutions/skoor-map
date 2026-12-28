// Makes public/register.json from the Estonian sports register's open data (https://www.spordiregister.ee/opendata/, CC BY 4.0).
//   node scripts/register.mjs [spordiehitised.json]     without a file it downloads the newest
// The result is NOT committed: whether it may sit beside OpenStreetMap data in a public repository is being asked. Only the codes are kept
// (data/codes.json, by the register's number), because they are on signs. Contacts and owners in the source are never copied.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { HALL, SCHOOL, isSchool } from "../src/flags.mjs";
import { SITE } from "../src/site.mjs";
import { SPORT_KEYS } from "../src/sports.mjs";
import { codeFor } from "./courts.mjs";

const SOURCE = "https://www.spordiregister.ee/opendata/files/spordiehitised.json";
const SPORT = { korvpall: "basketball", jalgpall: "soccer", rannajalgpall: "soccer", tennis: "tennis", rannavõrkpall: "beachvolleyball", võrkpall: "volleyball", lauatennis: "table_tennis", padel: "padel", sulgpall: "badminton", jäähoki: "ice_hockey", petank: "petanque", rannatennis: "beachtennis", käsipall: "handball", saalijalgpall: "futsal", saalihoki: "floorball", male: "chess", pesapall: "baseball", squash: "squash" };
const NOT_COURTS = /trenažöör|aeroobika|mati|ratsa|laske|lasketiir|ujumis|basseini|orienteerumis|abihoone|jõulinnak|rada|disc golf|kergliiklus|ekstreem/i;
const INSIDE = /saal|hall|sise|võimla/i;
const values = (x) => (x ? (Array.isArray(x) ? x : Object.values(x)) : []);
const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111_320, (a[2] - b[2]) * 111_320 * Math.cos((a[1] * Math.PI) / 180));
const same = (a, b) => a.toLocaleLowerCase("et").trim() === b.toLocaleLowerCase("et").trim();

export function places(facilities) {
  const out = [];
  for (const f of facilities) {
    const lat = +f.kaart_laius, lon = +f.kaart_pikkus, { west, south, east, north } = SITE.area;
    if (!(lat > south && lat < north && lon > west && lon < east) || f.ehstaatus !== "Spordialases kasutuses") continue;
    const sets = { h: new Set(), o: new Set() };
    for (const p of values(f.paigad)) {
      if (p.staatus !== "Spordialases kasutuses" || NOT_COURTS.test(p.objektliiknimi)) continue;
      const set = sets[INSIDE.test(p.objektliiknimi) ? "h" : "o"];
      for (const a of values(p.spordialad)) { const k = SPORT[a.spordiala.toLocaleLowerCase("et")]; if (k) set.add(SPORT_KEYS.indexOf(k)); }
    }
    const name = f.rajatisnimi.replace(/\s+/g, " ").trim(), school = isSchool(`${name} ${f.kompleks} ${f.valdajanimi}`) ? SCHOOL : 0;
    for (const [k, set] of Object.entries(sets)) if (set.size) out.push({ id: `esr${f.rajatisid}${k}`, at: [0, +lat.toFixed(5), +lon.toFixed(5)], sports: [...set].sort((a, b) => a - b), name, place: (f.asustusyksus || f.kov || f.maakond).replace(/ (linn|alevik|alev|küla)$/, ""), flags: (k === "h" ? HALL : 0) | school });
  }
  return out;
}

export function overlay(list, courts, codes) {
  const taken = new Set(Object.values(codes)), add = [], change = {}, used = new Set();
  const outside = list.filter((p) => !(p.flags & HALL));
  for (const c of courts) {
    const twin = list.find((p) => c[4] && same(p.name, c[4]) && metres(p.at, c) < 300);
    if (twin) { used.add(twin.id); if (twin.flags) change[c[0]] = [null, twin.flags]; continue; }
    // The nearest outdoor place with the same sport, unless another one is almost as near.
    const near = outside.filter((p) => p.sports.some((s) => c[3].includes(s)) && metres(p.at, c) < 150).map((p) => [metres(p.at, c), p]).sort((a, b) => a[0] - b[0]);
    if (!near.length) continue;
    for (const [, p] of near) used.add(p.id);
    if (near.length === 1 || near[0][0] * 2 < near[1][0]) change[c[0]] = [c[4] ? null : near[0][1].name, near[0][1].flags];
  }
  for (const p of list) {
    if (used.has(p.id)) continue;
    if (!codes[p.id]) { codes[p.id] = codeFor(p.id, taken); taken.add(codes[p.id]); }
    add.push([codes[p.id], p.at[1], p.at[2], p.sports, p.name, p.place, p.flags]);
  }
  return { add: add.sort((a, b) => (a[0] < b[0] ? -1 : 1)), change };
}

if (process.argv[1] === import.meta.filename) {
  const at = (f) => new URL(f, import.meta.url);
  let text;
  if (process.argv[2]) text = readFileSync(process.argv[2], "utf8");
  else { const r = await fetch(SOURCE); if (!r.ok) throw new Error(`register answered ${r.status}`); text = await r.text(); }
  let data = JSON.parse(text.replace(/^\uFEFF/, ""));
  while (!Array.isArray(data)) { const v = Object.values(data); data = v.length > 500 ? v : v.sort((a, b) => Object.keys(b ?? {}).length - Object.keys(a ?? {}).length)[0]; }
  const codes = JSON.parse(readFileSync(at("../data/codes.json"), "utf8")), before = Object.keys(codes).length;
  const { courts } = JSON.parse(readFileSync(at("../public/courts.json"), "utf8"));
  const result = overlay(places(data), courts, codes);
  if (result.add.length < 500) throw new Error(`only ${result.add.length} places: refusing to write a broken answer`);
  if (existsSync(at("../public/register.json"))) { const old = JSON.parse(readFileSync(at("../public/register.json"), "utf8")).add.length; if (result.add.length < old * 0.8) throw new Error(`${old} places became ${result.add.length}: look first`); }
  writeFileSync(at("../data/codes.json"), JSON.stringify(codes).replaceAll(",", ",\n") + "\n");
  writeFileSync(at("../public/register.json"), JSON.stringify({ source: "Eesti spordiregister, CC BY 4.0, muudetud", made: new Date().toISOString().slice(0, 10), ...result }).replaceAll("],[", "],\n["));
  console.log(`${result.add.length} places added (${result.add.filter((c) => c[6] & HALL).length} halls, ${result.add.filter((c) => c[6] & SCHOOL).length} at schools), ${Object.values(result.change).filter((c) => c[0]).length} courts named, ${Object.keys(codes).length - before} new codes${Object.keys(codes).length > before ? ": commit data/codes.json" : ""}`);
}
