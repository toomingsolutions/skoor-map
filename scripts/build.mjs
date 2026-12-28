import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { SCHOOL, flagsOf, withRegister } from "../src/flags.mjs";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const register = existsSync("public/register.json") ? read("public/register.json") : null;
if (process.argv.includes("--with-register") && !register) throw new Error("no public/register.json: run node scripts/register.mjs first, or the halls and names disappear");
const courts = withRegister(read("public/courts.json").courts, register);
if (new Set(courts.map((c) => c[0])).size !== courts.length) throw new Error("two courts share a code");
writeFileSync("data/no-live.json", JSON.stringify(courts.filter((c) => flagsOf(c) & SCHOOL).map((c) => c[0])));
writeFileSync("data/live-codes.json", JSON.stringify(courts.map((c) => c[0])));
mkdirSync("public/vendor", { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"])
  cpSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/${f}`);
await build({ entryPoints: ["src/app.mjs"], bundle: true, format: "esm", minify: true, target: "es2022", outfile: "public/app.js", external: ["/vendor/*"] });
