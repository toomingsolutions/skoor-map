// Runs the browser tests, each against its own fresh copy of the site, and fails when one of them does.
//   npm run build && CHROME=/path/to/chrome node tests/browser/run.mjs [name ...]
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = import.meta.dirname, ROOT = join(HERE, "../.."), WRANGLER = join(ROOT, "node_modules/wrangler/bin/wrangler.js");
// These need the real EasySportStream or LHV's sandbox: by hand only.
const BY_HAND = ["film", "film-qr", "fast", "pay"];
const LONG = ["clock", "layout"]; // these begin first
const AT_ONCE = Number(process.env.AT_ONCE) || 3, LIMIT = 240_000;
const all = readdirSync(HERE).filter((f) => f.endsWith(".cjs") && f !== "kit.cjs").map((f) => f.slice(0, -4));
const names = process.argv.length > 2 ? process.argv.slice(2) : [...LONG, ...all.filter((n) => !BY_HAND.includes(n) && !LONG.includes(n))];
for (const n of names) if (!all.includes(n)) throw new Error(`no such test: ${n}`);
if (!process.env.CHROME) throw new Error("say where the browser is: CHROME=/path/to/chrome");
if (!existsSync(join(ROOT, "public/app.js"))) throw new Error("nothing is built: npm run build");

const stop = (child) => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* gone already */ } };
async function site(port, state) {
  const made = spawnSync(process.execPath, [WRANGLER, "d1", "migrations", "apply", "DB", "--local", "--persist-to", state], { cwd: ROOT, encoding: "utf8", env: { ...process.env, CI: "1" } });
  if (made.status !== 0) throw new Error(`no database: ${made.stdout}${made.stderr}`);
  const child = spawn(process.execPath, [WRANGLER, "dev", "--port", port, "--inspector-port", port + 1000, "--persist-to", state], { cwd: ROOT, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } });
  let said = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { said += d; });
  for (let i = 0; i < 120; i += 1) {
    if (child.exitCode !== null) break;
    if (await fetch(`http://localhost:${port}/api/now`).then((r) => r.ok, () => false)) return child;
    await new Promise((ok) => setTimeout(ok, 500));
  }
  stop(child);
  throw new Error(`the site did not start: ${said.slice(-2000)}`);
}
function play(name, port) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(HERE, `${name}.cjs`)], { cwd: ROOT, detached: true, env: { ...process.env, SITE: `http://localhost:${port}` } });
    let text = "";
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { text += d; });
    const late = setTimeout(() => { text += `\nstopped after ${LIMIT / 1000} s\n`; stop(child); }, LIMIT);
    child.on("close", (code) => { clearTimeout(late); stop(child); done({ good: code === 0, text }); });
  });
}
const failed = [], waiting = [...names];
await Promise.all(Array.from({ length: Math.min(AT_ONCE, names.length) }, async (_, lane) => {
  for (let name = waiting.shift(); name; name = waiting.shift()) {
    const state = mkdtempSync(join(tmpdir(), "skoor-")), port = 8850 + lane, began = Date.now();
    let server, out;
    try { server = await site(port, state); out = await play(name, port); } catch (e) { out = { good: false, text: String(e.message) }; }
    if (server) { stop(server); await new Promise((ok) => (server.exitCode !== null || server.signalCode ? ok() : server.once("exit", ok))); }
    rmSync(state, { recursive: true, force: true, maxRetries: 5 });
    if (!out.good) failed.push(name);
    console.log(`\n== ${name}: ${out.good ? "ok" : "FAILED"}, ${Math.round((Date.now() - began) / 1000)} s\n${out.text.trimEnd()}`);
  }
}));
console.log(failed.length ? `\n${failed.length} of ${names.length} failed: ${failed.join(", ")}` : `\nall ${names.length} passed`);
process.exitCode = failed.length ? 1 : 0;
