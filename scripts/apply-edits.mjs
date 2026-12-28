// Puts data/edits.json (accepted suggestions) into public/courts.json. Safe to run again.
import { readFileSync, writeFileSync } from "node:fs";
import { applyEdits } from "./courts.mjs";
const at = (f) => new URL(f, import.meta.url), read = (f) => JSON.parse(readFileSync(at(f), "utf8"));
const list = read("../public/courts.json"), codes = read("../data/codes.json");
const courts = applyEdits(list.courts, read("../data/edits.json"), codes);
writeFileSync(at("../data/codes.json"), JSON.stringify(codes).replaceAll(",", ",\n") + "\n");
writeFileSync(at("../public/courts.json"), JSON.stringify({ ...list, courts }).replaceAll("],[", "],\n["));
console.log(`${courts.length} courts`);
