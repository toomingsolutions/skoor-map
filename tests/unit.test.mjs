import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyEdits, codeFor, convert } from "../scripts/courts.mjs";
import { addPoint, level } from "../src/game.mjs";
import { checkSuggestion } from "../src/suggest.mjs";
import en from "../src/i18n/en.mjs";
import et from "../src/i18n/et.mjs";
import { plainNames } from "../src/names.mjs";
import { SITE } from "../src/site.mjs";
import { SPORT_KEYS } from "../src/sports.mjs";

const pitch = (id, tags) => ({ type: "way", id, center: { lat: 58.9, lon: 25.5 }, tags: { leisure: "pitch", ...tags } });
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
