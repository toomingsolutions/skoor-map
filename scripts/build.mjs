import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const { courts } = JSON.parse(readFileSync("public/courts.json", "utf8"));
writeFileSync("data/live-codes.json", JSON.stringify(courts.map((c) => c[0])));
mkdirSync("public/vendor", { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"])
  cpSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/${f}`);
await build({ entryPoints: ["src/app.mjs"], bundle: true, format: "esm", minify: true, target: "es2022", outfile: "public/app.js", external: ["/vendor/*"] });
