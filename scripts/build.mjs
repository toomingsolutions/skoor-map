import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { allCourts, faults } from "../src/courts.mjs";
import { SCHOOL, flagsOf } from "../src/flags.mjs";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const register = existsSync("public/register.json") ? read("public/register.json") : null;
if (process.argv.includes("--with-register") && !register) throw new Error("no public/register.json: run node scripts/register.mjs first, or the halls and names disappear");
const all = allCourts(read("public/courts.json").courts, register), codes = read("data/codes.json"), wrong = faults(all, read("data/edits.json").add.filter((e) => !e.separate).map((e) => codes[`u${e.id}`])), { courts, aliases } = all;
if (wrong.length) throw new Error(`${wrong.length} faults in the courts, nothing is built:\n${wrong.slice(0, 20).join("\n")}`);
console.log(`${courts.length} courts, ${Object.keys(aliases).length} doubles made one`);
writeFileSync("data/aliases.json", JSON.stringify(aliases));
writeFileSync("data/no-live.json", JSON.stringify(courts.filter((c) => flagsOf(c) & SCHOOL).map((c) => c[0])));
writeFileSync("data/live-codes.json", JSON.stringify(courts.map((c) => c[0])));
mkdirSync("public/vendor", { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"])
  cpSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/${f}`);
await build({ entryPoints: ["src/app.mjs"], bundle: true, format: "esm", minify: true, target: "es2022", outfile: "public/app.js", external: ["/vendor/*"] });
