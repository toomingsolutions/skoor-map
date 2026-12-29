// The one list of courts that everybody uses (page, server, build, tests): OpenStreetMap's, with the sports register's names, halls and
// missing courts laid over it, doubles made one, and no two courts with the same name.
import { withRegister } from "./flags.mjs";
import { SPORTS } from "./sports.mjs";

// Two of these cannot lie this close, middle to middle, and be two courts. (Table tennis tables and chess boards can, so they are not here.
// Football: a stadium and its pitch were 16 m apart, the nearest real neighbours, four small pitches, 29 m.)
const APART = { basketball: 8, soccer: 22, tennis: 8, beachvolleyball: 7, volleyball: 7, padel: 8, ice_hockey: 12, handball: 12, futsal: 12, floorball: 12, baseball: 12 };
const apart = SPORTS.map(([key]) => APART[key] ?? 0);
export const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111_320, (a[2] - b[2]) * 111_320 * Math.cos((a[1] * Math.PI) / 180));
const hall = (c) => (c[6] ?? 0) & 1;
export const isDouble = (a, b) => hall(a) === hall(b) && metres(a, b) < Math.max(0, ...a[3].filter((i) => b[3].includes(i)).map((i) => apart[i]));

// Of a pair the named one stays, then the one with more sports, then the lower code. The other's code goes on opening the court: it may be on a sign.
const better = (a, b) => !!b[4] - !!a[4] || b[3].length - a[3].length || (a[0] < b[0] ? -1 : 1);
export function mergeDoubles(courts) {
  const at = (c) => [Math.round(c[1] / 0.0004), Math.round(c[2] / 0.0008)], grid = new Map(), out = [], aliases = {};
  for (const c of [...courts].sort(better)) {
    const [x, y] = at(c);
    let twin;
    for (let i = -1; i <= 1 && !twin; i++) for (let j = -1; j <= 1 && !twin; j++) twin = grid.get(`${x + i},${y + j}`)?.find((k) => isDouble(k, c));
    if (twin) {
      aliases[c[0]] = twin[0];
      twin[3] = [...new Set([...twin[3], ...c[3]])];
      if (c[6]) twin[6] = (twin[6] ?? 0) | c[6];
      continue;
    }
    const kept = [...c];
    kept[3] = [...c[3]];
    out.push(kept);
    grid.set(`${x},${y}`, [...(grid.get(`${x},${y}`) ?? []), kept]);
  }
  return { courts: out.sort((a, b) => (a[0] < b[0] ? -1 : 1)), aliases };
}

// "Tondi Tennisekeskus" for ten courts becomes "… · tennis 1" to "… · tennis 10", counted in the order of their codes, which never change.
// Only neighbours are told apart: a "Pargi väljak" in Tartu and one in Tallinn may both keep the name.
const NEAR = 2000;
function sameNameNearby(courts) {
  const byName = new Map(), groups = [];
  for (const c of courts) if (c[4]) { const k = c[4].toLocaleLowerCase("et"); byName.set(k, [...(byName.get(k) ?? []), c]); }
  for (const list of byName.values()) {
    const left = new Set(list);
    for (const first of list) {
      if (!left.delete(first)) continue;
      const group = [first];
      for (const g of group) for (const c of left) if (metres(g, c) < NEAR) { left.delete(c); group.push(c); }
      if (group.length > 1) groups.push(group);
    }
  }
  return groups;
}
// A name taken from the register for a whole complex ("staadion ja palliväljakud") says too little for one court of it.
const COMPLEX = / ja |väljakud|platsid|rajatised/i;
export function distinctNames(courts, borrowed = new Set()) {
  const label = (c) => (hall(c) ? "saal" : c[3].slice(0, 2).map((i) => SPORTS[i][1].toLocaleLowerCase("et")).join(" ja "));
  const names = new Map(), renamed = () => courts.map((c) => { if (!names.has(c[0])) return c; const x = [...c]; x[4] = names.get(c[0]); return x; });
  for (const c of courts) if (borrowed.has(c[0]) && COMPLEX.test(c[4])) names.set(c[0], `${c[4]} · ${label(c)}`);
  for (const group of sameNameNearby(courts)) for (const c of group) names.set(c[0], `${c[4]} · ${label(c)}`);
  const once = renamed();
  for (const group of sameNameNearby(once)) group.sort((a, b) => (a[0] < b[0] ? -1 : 1)).forEach((c, n) => names.set(c[0], `${c[4]} ${n + 1}`));
  return renamed();
}

// Courts a newly added one may be: people place the pin by hand, so this looks further than isDouble.
export const neighbours = (courts, c) => (c ? courts.filter((k) => k[0] !== c[0] && hall(k) === hall(c) && metres(k, c) < 60 && (hall(c) || k[3].some((i) => c[3].includes(i)))) : []);

export function allCourts(list, register) {
  const { courts, aliases } = mergeDoubles(withRegister(list, register));
  return { courts: distinctNames(courts, new Set(Object.entries(register?.change ?? {}).filter(([, v]) => v[0]).map(([code]) => code))), aliases };
}

// What must never reach the site. scripts/build.mjs refuses to build when this finds anything.
// `added`: codes of courts that visitors added and nobody has marked as separate from their neighbours (data/edits.json).
export function faults({ courts, aliases }, added = []) {
  const out = [], codes = new Set(courts.map((c) => c[0]));
  if (codes.size !== courts.length) out.push("two courts share a code");
  for (const g of sameNameNearby(courts)) out.push(`${g.map((c) => c[0]).join(", ")} are all called "${g[0][4]}"`);
  for (const code of added) for (const c of neighbours(courts, courts.find((x) => x[0] === code))) out.push(`${code}, added by a visitor, may be ${c[0]} "${c[4]}": reject it, or add "separate": true`);
  const sorted = [...courts].sort((a, b) => a[1] - b[1]);
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j][1] - sorted[i][1] < 0.0002; j++) if (isDouble(sorted[i], sorted[j])) out.push(`${sorted[i][0]} and ${sorted[j][0]} are one court`);
  for (const [from, to] of Object.entries(aliases)) if (codes.has(from) || !codes.has(to)) out.push(`the code ${from} leads nowhere`);
  return out;
}
