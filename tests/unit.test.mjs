import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { applyEdits, codeFor, convert } from "../scripts/courts.mjs";
import { overlay, places } from "../scripts/register.mjs";
import { addPoint, level } from "../src/game.mjs";
import { checkSuggestion } from "../src/suggest.mjs";
import en from "../src/i18n/en.mjs";
import et from "../src/i18n/et.mjs";
import { allCourts, distinctNames, faults, mergeDoubles } from "../src/courts.mjs";
import { board, canFilm } from "../src/film.mjs";
import { HALL, SCHOOL, flagsOf, withRegister } from "../src/flags.mjs";
import { plainNames } from "../src/names.mjs";
import { FIELDS, TEAMS, checkCup, cupScore, schedule, table } from "../src/cup.mjs";
import { checkClock, clockNow, face, newClock, played, startStop } from "../src/clock.mjs";
import { addMark, addRally, checkPeriods, checkState, periodSummary, playPeriods, replay, setPoints, summary, tapValues } from "../src/rules.mjs";
import { retryAfter, wantsLive } from "../src/pace.mjs";
import { orLastGood } from "../src/stale.mjs";
import { SITE } from "../src/site.mjs";
import { SPORT_KEYS } from "../src/sports.mjs";

const pitch = (id, tags) => ({ type: "way", id, center: { lat: 58.9, lon: 25.5 }, tags: { leisure: "pitch", ...tags } });
import { find, makeIndex, plain } from "../src/search.mjs";
import { here, metres } from "../src/near.mjs";
test("private courts and non-courts are left out, printed codes are kept", () => {
  const codes = { w1: "ABCD" };
  const rows = convert([pitch(1, { sport: "soccer;basketball" }), pitch(2, { access: "private", sport: "tennis" }), pitch(3, { sport: "skateboard" }), pitch(4, {})], [{ lat: 58.9, lon: 25.5, tags: { name: "Paide" } }], codes);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.find((r) => r[0] === "ABCD").slice(3), [[1, 0], "", "Paide"]);
  assert.match(codes.w4, /^[2-9A-Z]{4}$/);
});
test("a taken code is never given twice", () => {
  const first = codeFor("w9", new Set());
  assert.notEqual(codeFor("w9", new Set([first])), first);
});
test("the published list is sound", () => {
  const { courts } = JSON.parse(readFileSync(new URL("../public/courts.json", import.meta.url)));
  assert.equal(new Set(courts.map((c) => c[0])).size, courts.length);
  for (const c of courts) assert.ok(c[1] > SITE.area.south && c[1] < SITE.area.north && c[2] > SITE.area.west && c[2] < SITE.area.east && c[3].length && c[3].every((i) => SPORT_KEYS[i]) && c[5]);
});
test("score stays in range", () => {
  assert.equal(addPoint(0, -1), 0);
  assert.equal(addPoint(300, 1), 300);
});
test("court levels", () => {
  assert.deepEqual([0, 1, 4, 5, 100, 900].map(level), [{ n: 0, next: 1 }, { n: 1, next: 4 }, { n: 1, next: 1 }, { n: 2, next: 15 }, { n: 5, next: 0 }, { n: 5, next: 0 }]);
});
test("suggestions: only what can be used is taken", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(checkSuggestion({ id, kind: "add", lat: 58.9, lon: 25.5, sports: [0, 0, 1] }, null).value.sports, "[0,1]");
  assert.equal(checkSuggestion({ id, kind: "add", lat: 48.8, lon: 2.3, sports: [0] }, null).error, "place");
  assert.equal(checkSuggestion({ id, kind: "add", lat: 58.9, lon: 25.5, sports: [99] }, null).error, "sport");
  assert.equal(checkSuggestion({ id, kind: "name", name: " " }, "ABCD").error, "name");
  assert.equal(checkSuggestion({ id, kind: "name" }, "ABCD").error, "empty");
  assert.equal(checkSuggestion({ id, kind: "add", lat: 58.9, lon: 25.5, sports: [0] }, "ABCD").error, "kind");
  assert.equal(checkSuggestion({ id, kind: "gone" }, "ABCD").value.court, "ABCD");
});
test("accepted suggestions change the list, twice the same", () => {
  const codes = { w1: "ABCD", w2: "EFGH" }, rows = [["ABCD", 58, 25, [0], "", "Paide"], ["EFGH", 58, 25, [0], "", "Paide"]];
  const edits = { add: [{ id: "x", lat: 59, lon: 26, sports: [1], place: "Rae" }], change: { ABCD: { name: "Pargi" }, EFGH: { remove: true } } };
  const once = applyEdits(rows, edits, codes);
  assert.equal(once.length, 2);
  assert.equal(once.find((r) => r[0] === "ABCD")[4], "Pargi");
  assert.deepEqual(applyEdits(once, edits, codes), once);
});
test("both languages have the same texts", () => {
  const shape = (o) => Object.entries(o).map(([k, v]) => [k, typeof v, Array.isArray(v) ? v.length : 0]);
  assert.deepEqual(shape(et), shape(en));
});
test("only typed names can be reported", () => {
  assert.ok(plainNames("Sinised", "Punased") && plainNames("Reds", "Blues"));
  assert.ok(!plainNames("Sinised", "Karud"));
});
const facility = (id, name, lat, kind, sports, extra = {}) => ({ rajatisid: id, rajatisnimi: name, kompleks: "", valdajanimi: "", ehstaatus: "Spordialases kasutuses", kaart_laius: String(lat), kaart_pikkus: "25.5", asustusyksus: "Paide linn", omanikepost: "secret@example.ee", paigad: { x: { staatus: "Spordialases kasutuses", objektliiknimi: kind, spordialad: Object.fromEntries(sports.map((x, i) => [i, { spordiala: x }])) } }, ...extra });
test("the register gives halls, names and missing courts, and nothing about owners", () => {
  const list = places([facility("1", "Paide Kooli võimla", 58.9, "Pallimängude saal", ["Korvpall", "Võrkpall"]), facility("2", "Karja tn plats", 58.9, "Korvpalliplats", ["Korvpall"]), facility("3", "Uus plats", 58.95, "Korvpalliplats", ["Korvpall"]), facility("4", "Jõusaal", 58.9, "Jõu-, tõste- või muu trenažööride saal", ["Tõstesport"])]);
  const court = ["ABCD", 58.9003, 25.5, [0], "", "Paide"], codes = { w1: "ABCD" }, out = overlay(list, [court], codes);
  assert.deepEqual(out.change, { ABCD: ["Karja tn plats", 0] });
  assert.deepEqual(out.add.map((c) => [c[4], c[5], c[6]]).sort(), [["Paide Kooli võimla", "Paide", HALL | SCHOOL], ["Uus plats", "Paide", 0]]);
  assert.ok(!JSON.stringify(out).includes("@"));
  const all = withRegister([court], out);
  assert.equal(all.length, 3);
  assert.equal(all[0][4], "Karja tn plats");
  assert.deepEqual(withRegister([court], null), [court]);
});
test("schools are known by name; universities are not schools", () => {
  assert.ok(flagsOf(["A", 0, 0, [0], "Rocca al Mare Kooli staadion", ""]) & SCHOOL);
  assert.ok(!(flagsOf(["A", 0, 0, [0], "Tallinna Ülikooli saal", ""]) & SCHOOL));
});
test("a hall needs a name", () => {
  const b = { id: "11111111-1111-4111-8111-111111111111", kind: "add", lat: 58.9, lon: 25.5, sports: [0], hall: true };
  assert.equal(checkSuggestion(b, null).error, "empty");
  assert.equal(checkSuggestion({ ...b, name: "Paide võimla" }, null).value.hall, 1);
});
test("who holds a live connection", () => {
  assert.ok(wantsLive({ page: "map", idleMinutes: 0 }) && wantsLive({ page: "court", liveHere: true, idleMinutes: 45 }));
  assert.ok(!wantsLive({ page: "map", idleMinutes: 11 }) && !wantsLive({ page: "court", liveHere: false, idleMinutes: 11 }) && !wantsLive({ page: "busy", liveHere: true, idleMinutes: 0 }));
  assert.deepEqual([1, 3, 9].map(retryAfter), [2, 8, 60]);
});
test("when the database fails, the last good answer is given; without one the error stays", async () => {
  const kept = new Map(), store = { put: async (k, v) => { kept.set(k.url, v); }, match: async (k) => kept.get(k.url)?.clone() };
  const wait = (p) => p, fail = () => { throw new Error("D1"); }, url = "https://x.ee/api/now";
  await assert.rejects(orLastGood(store, url, wait, fail));
  assert.deepEqual(await orLastGood(store, url, wait, async () => ({ n: 1 })), { body: { n: 1 }, stale: false });
  assert.deepEqual(await orLastGood(store, url, wait, fail, (x) => ({ ...x, live: [] })), { body: { n: 1, live: [] }, stale: true });
});
const game = (sport, bestOf, points = "", to) => ({ sport, bestOf, points, to });
test("a game by the rules: points in order, undo, and the result line", () => {
  const g = game("tennis", 3); for (const x of "hhhh".repeat(6)) g.points = addRally(g, x);
  assert.deepEqual(summary(replay(g)), { sa: 1, sb: 0, sets: [[6, 0]] });
  for (const x of "aaaa") g.points = addRally(g, x);
  assert.deepEqual(summary(replay(g)), { sa: 1, sb: 0, sets: [[6, 0], [0, 1]] });
  const over = game("badminton", 1, "h".repeat(21)); assert.equal(addRally(over, "h"), over.points);
  assert.deepEqual(summary(replay(over)), { sa: 21, sb: 0, sets: null });
  assert.deepEqual(summary(replay(game("volleyball", 3, "hha"))), { sa: 2, sb: 1, sets: null });
  assert.deepEqual(tapValues("basketball"), [1, 2, 3]);
});
test("shorter sets, and a set ended early", () => {
  assert.deepEqual(setPoints("volleyball"), [25, 21, 15, 11]);
  assert.deepEqual(setPoints("table_tennis"), [11, 21, 15]);
  assert.deepEqual(setPoints("tennis"), []);
  assert.deepEqual(replay(game("volleyball", 3, "h".repeat(15), 15)).sets, [[15, 0], [0, 0]]);
  assert.equal(replay(game("volleyball", 3, "h".repeat(21) + "a".repeat(21) + "h".repeat(15), 21)).matchWinner, "home");
  assert.equal(replay(game("volleyball", 3, "h".repeat(11) + "a".repeat(11) + "h".repeat(11), 11)).matchWinner, "home");
  const g = game("volleyball", 3, "ha"); assert.equal(addRally(g, "|"), "ha");
  g.points = addRally({ ...g, points: "hah" }, "|"); assert.deepEqual(replay(g).sets, [[2, 1], [0, 0]]);
  for (const sport of ["volleyball", "beachvolleyball", "badminton", "table_tennis", "squash"]) for (const to of setPoints(sport)) assert.ok(checkState(sport, replay(game(sport, 3, "hhah|aa|h", to))), sport + to);
});
test("the server believes only a possible score, and works out the result itself", () => {
  const st = replay(game("table_tennis", 3, "h".repeat(11) + "a".repeat(3)));
  assert.deepEqual(checkState("table_tennis", st), { sa: 1, sb: 0, sets: [[11, 0], [0, 3]], pts: ["0", "3"] });
  assert.equal(checkState("table_tennis", { ...st, sets: [[14, 0], [0, 3]] }), null);
  assert.equal(checkState("tennis", st), null);
  assert.equal(checkState("soccer", st), null);
  for (const bad of [{}, { ...st, sets: "x" }, { ...st, rules: { bestOf: 99 } }, { ...st, points: null }]) assert.equal(checkState("table_tennis", bad), null);
});
test("periods: points of one to three, a new quarter, the total and the server's check", () => {
  const g = { sport: "basketball", per: { periods: 4, minutes: 10 }, points: "" };
  for (const m of "jb|ha") g.points = addMark(g, m);
  const st = playPeriods(g);
  assert.deepEqual(st.periods, [[3, 2], [1, 1]]);
  assert.deepEqual(periodSummary(st), { sa: 4, sb: 3, sets: [[3, 2], [1, 1]] });
  assert.deepEqual(checkPeriods("basketball", JSON.parse(JSON.stringify(st))), { sa: 4, sb: 3, sets: [[3, 2], [1, 1]], pts: null });
  assert.equal(checkPeriods("soccer", st), null);
  assert.equal(checkPeriods("basketball", { ...st, over: true }), null);
  assert.equal(checkPeriods("basketball", { ...st, rules: { ...st.rules, values: [1, 9] } }), null);
  const f = { sport: "soccer", per: { periods: 2, minutes: 5 }, points: "h|" }; assert.equal(playPeriods({ ...f, points: "h|a|" }).over, true);
  assert.equal(addMark({ ...f, points: "h|a|" }, "h"), "h|a|");
});
test("the clock keeps time across a pause and a sleeping page", () => {
  let c = startStop(newClock(), 1000); assert.equal(played(c, 61_000), 60_000);
  c = startStop(c, 61_000); assert.equal(played(c, 999_000), 60_000);
  c = startStop(c, 100_000); assert.equal(played(c, 130_000), 90_000);
  assert.equal(face(90_000, 10, false), "8:30"); assert.equal(face(700_000, 10, false), "0:00"); assert.equal(face(2_710_000, 45, true), "45:10");
  const k = { n: 2, of: 4, minutes: 10, ms: 5000, overtime: false, up: false, runs: true };
  assert.deepEqual(checkClock(k), k); assert.equal(clockNow(k, 1000, 4000).ms, 8000); assert.equal(clockNow({ ...k, runs: false }, 1000, 4000).ms, 5000);
  for (const bad of [null, {}, { ...k, ms: -1 }, { ...k, minutes: 1e9 }, { ...k, n: "<b>" }]) assert.equal(checkClock(bad), null);
});
test("a stadium and the pitch inside it are one court, and both codes open it", () => {
  const { courts, aliases } = mergeDoubles([["MGW8", 59.38373, 24.82066, [1], "", "Järveküla"], ["MQ3X", 59.3838, 24.82064, [1, 0], "Järveküla Spordihoone staadion", "Järveküla"], ["N5D5", 59.38347, 24.82114, [0], "", "Järveküla"]]);
  assert.deepEqual(courts.map((c) => c[0]), ["MQ3X", "N5D5"]);
  assert.deepEqual(aliases, { MGW8: "MQ3X" });
});
test("neighbours stay two: tennis courts side by side, table tennis tables, a hall and the court beside it", () => {
  const at = (code, metres, sport, flags) => [code, 58.9 + metres / 111_320, 25.5, [sport], "", "Paide", ...(flags ? [flags] : [])];
  assert.equal(mergeDoubles([at("A", 0, 2), at("B", 14, 2), at("C", 0, 5), at("D", 3, 5), at("E", 100, 0), at("F", 102, 0, 1)]).courts.length, 6);
});
test("courts that share a name are told apart", () => {
  const named = distinctNames([["A", 58.9, 25.5, [2], "Tondi", "X"], ["B", 58.901, 25.5, [2], "Tondi", "Y"], ["C", 58.902, 25.5, [0], "Tondi", "X"], ["D", 59.2, 25.5, [0], "Tondi", "X"], ["E", 58.9, 25.5, [0], "", "X"], ["F", 58.9, 25.6, [0], "Kooli staadion ja palliväljakud", "X"]], new Set(["F"]));
  assert.deepEqual(named.map((c) => c[4]), ["Tondi · tennis 1", "Tondi · tennis 2", "Tondi · korvpall", "Tondi", "", "Kooli staadion ja palliväljakud · korvpall"]);
});
test("the check finds what must not be published", () => {
  assert.equal(faults({ courts: [["A", 58.9, 25.5, [0], "Plats", "X"], ["B", 58.9, 25.5, [0], "plats", "X"]], aliases: { Z: "Q" } }).length, 3);
  const near = { courts: [["A", 58.9, 25.5, [0], "Plats", "X"], ["B", 58.9003, 25.5, [0], "Uus", "X"]], aliases: {} };
  assert.deepEqual([faults(near).length, faults(near, ["B"]).length], [0, 1]);
});
test("the real courts have no doubles and no shared names", () => {
  const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
  const { courts } = read("../public/courts.json");
  assert.deepEqual(faults(allCourts(courts, null)), []);
  if (existsSync(new URL("../public/register.json", import.meta.url))) assert.deepEqual(faults(allCourts(courts, read("../public/register.json"))), []);
});
test("filming: the score as the video shows it", () => {
  assert.ok(!canFilm("chess"));
  const g = { a: "Karud", b: "Hundid", sa: 5, sb: 3 }, two = (b) => [b.hs, b.as, b.line];
  assert.deepEqual(board({ ...g, sport: "floorball" }), { home: "Karud", away: "Hundid", hs: 5, as: 3, line: "", clock: null });
  assert.deepEqual(two(board({ ...g, ...game("tennis", 3, "hhha") })), [0, 0, "0:0 · 40:15"]);
  assert.deepEqual(two(board({ ...g, ...game("tennis", 3, "hhhh".repeat(6) + "a") })), [1, 0, "6:0 0:0 · 0:15"]);
  assert.deepEqual(two(board({ ...g, ...game("volleyball", 3, "hah|h") })), [1, 0, "2:1 1:0"]);
  assert.deepEqual(two(board({ ...g, ...game("table_tennis", 1, "hha") })), [2, 1, ""]);
  const b = board({ ...g, sport: "basketball", per: { periods: 4, minutes: 10 }, points: "jb" }, { ms: 61_400, minutes: 10, up: false, runs: true, name: "1/4" });
  assert.deepEqual([...two(b), b.clock], [3, 2, "1/4", { ms: 61_400, runs: true, up: false, len: 10 }]);
});
test("search: any order, no dots needed, the best and the nearest first", () => {
  const c = (code, lat, lon, name, place) => [code, lat, lon, [0], name, place];
  const all = [c("AAAA", 59.4, 24.7, "Kristiine tenniseväljak", "Tallinn"), c("BBBB", 58.4, 26.7, "Tallinna mnt korvpalliväljak", "Tartu"), c("CCCC", 59.4, 24.8, "Järve staadion", "Tallinn"), c("DDDD", 58.9, 25.5, "", "Paide")];
  const index = makeIndex(all, (x) => x[4], (x) => (x[0] === "DDDD" ? "Korvpall Basketball" : "")), codes = (q, o) => find(index, q, o).map((x) => x[0]).join();
  assert.equal(plain(" Võru-Šnelli  ÕÄÖÜ "), "voru snelli oaou");
  assert.equal(codes("jarve"), "CCCC"); assert.equal(codes("TALLINN jär"), "CCCC"); assert.equal(codes("staad järv"), "CCCC");
  assert.equal(codes("korv paide"), "DDDD", "by sport and place, without a name"); assert.equal(codes("basket"), "DDDD");
  assert.equal(codes("tallinn", { from: [59.4, 24.81] }), "BBBB,CCCC,AAAA", "in the name, then the nearest");
  assert.equal(codes("tallinn", { from: [59.4, 24.81], favourite: (x) => x[0] === "AAAA" }), "BBBB,AAAA,CCCC");
  assert.equal(codes("cccc"), "CCCC", "the code on the sign"); assert.equal(codes("  "), ""); assert.equal(codes("väljak"), "AAAA,BBBB", "inside a joined word"); assert.equal(codes("lj"), "", "two letters only begin one"); assert.equal(find(index, "t", { limit: 1 }).length, 1);
});
test("where am I: the nearest court within reach, and a phone unsure of itself looks further", () => {
  const c = (code, lat, lon) => [code, lat, lon, [0], code, "x"], all = [c("AAAA", 59.3, 24.7), c("BBBB", 59.3010, 24.7), c("CCCC", 59.3040, 24.7), c("DDDD", 59.4, 24.7)];
  assert.ok(Math.abs(metres([59.3, 24.7], all[1]) - 111) < 2); assert.ok(Math.abs(metres([59.3, 24.7], ["", 59.3, 24.71]) - 568) < 5, "a degree of longitude is shorter here");
  assert.equal(here(all, [59.30005, 24.7]).map((x) => x[0]).join(), "AAAA,BBBB"); assert.equal(here(all, [59.30005, 24.7], 300).map((x) => x[0]).join(), "AAAA,BBBB,CCCC");
  assert.equal(here(all, [58, 24]).length, 0); assert.equal(here(all, [59.3, 24.7], 1e9).length, 3, "never the whole country");
});
test("a schedule: everybody meets once, nobody plays twice at once, no turn is wasted", () => {
  for (let n = TEAMS[0]; n <= TEAMS[1]; n += 1) for (let f = 1; f <= FIELDS[1]; f += 1) {
    const games = schedule(n, f), all = (n * (n - 1)) / 2, at = Math.min(f, Math.floor(n / 2)), turns = games.at(-1)[2] + 1;
    assert.equal(new Set(games.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`)).size, all); assert.equal(games.length, all);
    for (let i = 0; i < turns; i += 1) { const now = games.filter((g) => g[2] === i), busy = now.flatMap((g) => g.slice(0, 2)); assert.equal(new Set(busy).size, busy.length); assert.equal(new Set(now.map((g) => g[3])).size, now.length); assert.ok(now.length <= f); }
    assert.equal(turns, Math.max(Math.ceil(all / at), n % 2 ? n : n - 1));
  }
});
test("a table: points, difference, scored; equals share a place", () => {
  const games = [[0, 1], [2, 0], [1, 2]], row = (r) => [r.place, r.team, r.points, r.plus - r.minus];
  assert.deepEqual(table(3, games, { 0: [2, 0], 1: [1, 1] }, "soccer").map(row), [[1, 0, 4, 2], [2, 2, 1, 0], [3, 1, 0, -2]]);
  assert.deepEqual(table(3, games, { 0: [2, 0], 1: [2, 0], 2: [2, 0] }, "basketball").map(row), [[1, 0, 2, 0], [1, 1, 2, 0], [1, 2, 2, 0]]);
  assert.deepEqual(table(3, games, { 0: [0, 0] }, "tennis").map(row), [[1, 0, 0, 0], [1, 1, 0, 0], [1, 2, 0, 0]]);
});
test("in sets: the first set is not counted as sets, and one stopped goes to its leader", () => {
  assert.deepEqual(cupScore({ bestOf: 3 }, { sa: 15, sb: 10, sets: null }, false), [0, 0]);
  assert.deepEqual(cupScore({ bestOf: 3 }, { sa: 15, sb: 10, sets: null }, true), [1, 0]);
  assert.deepEqual(cupScore({ bestOf: 3 }, { sa: 1, sb: 1, sets: [[25, 1], [1, 25]] }, false), [1, 1]);
  assert.deepEqual(cupScore({ bestOf: 1 }, { sa: 15, sb: 10, sets: null }, false), [15, 10]);
});
test("a tournament: only what can be played is taken", () => {
  const b = { name: "Suvekarikas", sport: "volleyball", teams: ["Karud", "Hundid", "Rebased"], day: "2027-06-05", start: 600, minutes: 30, fields: 1, format: { bestOf: 3, to: 15 } }, err = (x, old) => checkCup({ ...b, ...x }, "2027-01-02", old).error;
  const { value } = checkCup(b, "2027-01-02"); assert.equal(value.games.length, 3); assert.deepEqual(value.format, { bestOf: 3, to: 15 });
  assert.deepEqual([err({ name: "www.x.ee" }), err({ teams: ["A", "B"] }), err({ teams: ["A", "a", "B"] }), err({ day: "2027-01-01" }), err({ day: "2027-02-30" }), err({ day: "2029-01-01" }), err({ start: 1400 }), err({ minutes: 1 }), err({ format: { bestOf: 2 } }), err({ format: { per: { periods: 2, minutes: 10 } } }), err({ sport: "x" }), err({ fields: 9 })],
    ["name", "teams", "twice", "day", "day", "day", "late", "time", "format", "format", "sport", "sport"]);
  // Afterwards: names and times, never the number of teams; its own day stays allowed once it has passed.
  assert.equal(err({ teams: ["A", "B", "C", "D"] }, value), "teams"); assert.equal(checkCup(b, "2027-06-06", value).error, undefined);
  assert.deepEqual(checkCup({ ...b, teams: ["A", "B", "C"], sport: "chess" }, "2027-01-02", value).value.sport, "volleyball");
});
