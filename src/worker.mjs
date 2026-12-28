import codes from "../data/live-codes.json";
import { SPORT_KEYS } from "./sports.mjs";
import { checkSuggestion, cleanText } from "./suggest.mjs";

const COURTS = new Set(codes);
const DAY = 86_400_000;
const KEEP_DAYS = 90;
const PER_COURT_PER_DAY = 200;
const MAX_WAITING = 1000; // suggestions nobody has read yet

const json = (body, status = 200, cache = "no-store") =>
  Response.json(body, { status, headers: { "cache-control": cache, "x-content-type-options": "nosniff" } });

export function cleanName(v) {
  const s = cleanText(v, 20);
  if (!s) return null;
  if (/https?:|www\.|@|\d{5,}/i.test(s)) return null; // no links, addresses or phone numbers
  return s;
}

export function checkResult(b) {
  const a = cleanName(b?.a), c = cleanName(b?.b);
  const score = (n) => Number.isInteger(n) && n >= 0 && n <= 300;
  if (!a || !c) return { error: "name" };
  if (!SPORT_KEYS.includes(b.sport)) return { error: "sport" };
  if (!score(b.sa) || !score(b.sb)) return { error: "score" };
  if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return { error: "id" };
  return { value: { id: b.id, sport: b.sport, a, b: c, sa: b.sa, sb: b.sb } };
}

const dayOf = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Tallinn" }).format(ms);

async function active(env, ctx, request) {
  const key = new Request(new URL("/api/active", request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const { results } = await env.DB.prepare("SELECT court, matches, sign, hidden FROM court_stats").all();
  const res = json(results.map((r) => [r.court, r.matches, r.sign, r.hidden]), 200, "public, max-age=60");
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

const LIVE_FOR = 5 * 60_000; // a game not heard from this long is over or in a pocket
const LIVE_PER_COURT = 6;

async function live(env, ctx, request) {
  const key = new Request(new URL("/api/live", request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const { results } = await env.DB.prepare("SELECT court, ref, sport, a, b, sa, sb, masked FROM live WHERE at > ? ORDER BY at DESC LIMIT 200")
    .bind(Date.now() - LIVE_FOR).all();
  const res = json(results.map(({ masked, ...g }) => (masked ? { ...g, a: null, b: null } : g)), 200, "public, max-age=4");
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

async function showLive(env, code, body) {
  const { error, value: v } = checkResult(body);
  if (error) return json({ error }, 400);
  const now = Date.now();
  if (await env.DB.prepare("SELECT 1 FROM results WHERE id = ?").bind(v.id).first()) return json({ error: "over" }, 409);
  const others = await env.DB.prepare("SELECT count(*) AS n FROM live WHERE court = ? AND at > ? AND id <> ?").bind(code, now - LIVE_FOR, v.id).first("n");
  if (others >= LIVE_PER_COURT) return json({ error: "busy" }, 429);
  await env.DB.prepare(
    `INSERT INTO live (id, ref, court, sport, a, b, sa, sb, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET sa = excluded.sa, sb = excluded.sb, at = excluded.at WHERE court = excluded.court`,
  ).bind(v.id, crypto.randomUUID(), code, v.sport, v.a, v.b, v.sa, v.sb, now).run();
  return json({ ok: true });
}

async function court(env, code) {
  const { results } = await env.DB.prepare(
    "SELECT id, sport, a, b, sa, sb, at, masked FROM results WHERE court = ? ORDER BY at DESC LIMIT 20",
  ).bind(code).all();
  return json({
    results: results.map((r) => ({
      id: r.id, sport: r.sport, sa: r.sa, sb: r.sb, day: dayOf(r.at),
      a: r.masked ? null : r.a, b: r.masked ? null : r.b,
    })),
  });
}

async function save(env, ctx, request, code, body) {
  const { error, value: v } = checkResult(body);
  if (error) return json({ error }, 400);
  const now = Date.now();
  const n = await env.DB.prepare("SELECT count(*) AS n FROM (SELECT 1 FROM results WHERE court = ? AND at > ? LIMIT ?)")
    .bind(code, now - DAY, PER_COURT_PER_DAY).first("n");
  if (n >= PER_COURT_PER_DAY) return json({ error: "busy" }, 429);
  // Names hidden during the live game stay hidden in its result.
  const [r] = await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO results (id, court, sport, a, b, sa, sb, at, masked) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, COALESCE((SELECT masked FROM live WHERE id = ?1), 0)) ON CONFLICT (id) DO NOTHING",
    ).bind(v.id, code, v.sport, v.a, v.b, v.sa, v.sb, now),
    env.DB.prepare("DELETE FROM live WHERE id = ?").bind(v.id),
  ]);
  if (r.meta.changes) {
    await env.DB.prepare("INSERT INTO court_stats (court, matches) VALUES (?, 1) ON CONFLICT (court) DO UPDATE SET matches = matches + 1")
      .bind(code).run();
    // Whoever looks at the map next sees it (at this location of Cloudflare; elsewhere within the cache's minute).
    ctx.waitUntil(Promise.all(["/api/active", "/api/live"].map((p) => caches.default.delete(new Request(new URL(p, request.url))))));
  }
  return json({ ok: true }, 201);
}

async function suggest(env, body, code) {
  const { error, value: v } = checkSuggestion(body, code);
  if (error) return json({ error }, 400);
  if ((await env.DB.prepare("SELECT count(*) AS n FROM suggestions").first("n")) >= MAX_WAITING) return json({ error: "busy" }, 429);
  await env.DB.prepare("INSERT INTO suggestions (id, court, kind, lat, lon, sports, name, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")
    .bind(v.id, v.court, v.kind, v.lat, v.lon, v.sports, v.name, v.note, Date.now()).run();
  return json({ ok: true }, 201);
}

async function api(request, env, ctx) {
  const { pathname, origin } = new URL(request.url);
  if (pathname === "/api/active" && request.method === "GET") return active(env, ctx, request);
  if (pathname === "/api/live" && request.method === "GET") return live(env, ctx, request);
  // Only the number: .github/workflows/suggestions.yml opens an issue from it.
  if (pathname === "/api/waiting" && request.method === "GET")
    return json({ waiting: await env.DB.prepare("SELECT count(*) AS n FROM suggestions").first("n") }, 200, "public, max-age=60");
  const m = pathname === "/api/suggest" ? [null, null, "suggest"] : /^\/api\/court\/([2-9A-Z]{4})(?:\/(result|suggest|report|live|end))?$/.exec(pathname);
  if (!m || (m[1] !== null && !COURTS.has(m[1]))) return json({ error: "not_found" }, 404);
  const [, code, action] = m;
  if (!action) return request.method === "GET" ? court(env, code) : json({ error: "method" }, 405);
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (request.headers.get("origin") !== origin) return json({ error: "origin" }, 403);
  const { success } = await (action === "live" ? env.LIVE : env.WRITES).limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
  if (!success) return json({ error: "slow_down" }, 429);
  const text = await request.text();
  if (text.length > 1000) return json({ error: "size" }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: "json" }, 400); }
  if (action === "suggest") return suggest(env, body, code);
  if (action === "live") return showLive(env, code, body);
  if (action === "end") {
    await env.DB.prepare("DELETE FROM live WHERE id = ? AND court = ?").bind(String(body?.id), code).run();
    return json({ ok: true });
  }
  if (action === "result") return save(env, ctx, request, code, body);
  if (action === "report") {
    // One report is enough to take the names away; the score stays.
    if (body?.ref) await env.DB.prepare("UPDATE live SET masked = 1 WHERE court = ? AND ref = ?").bind(code, String(body.ref)).run();
    else await env.DB.prepare("UPDATE results SET masked = 1 WHERE id = ? AND court = ?").bind(String(body?.id), code).run();
    return json({ ok: true });
  }
  return json({ error: "not_found" }, 404);
}

export default {
  async fetch(request, env, ctx) {
    try {
      if (new URL(request.url).pathname.startsWith("/api/")) return await api(request, env, ctx);
      return env.ASSETS.fetch(request);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", event: "request_failed", message: String(e?.message) }));
      return json({ error: "server" }, 500);
    }
  },
  async scheduled(_event, env) {
    await env.DB.prepare("DELETE FROM results WHERE at < ?").bind(Date.now() - KEEP_DAYS * DAY).run();
    await env.DB.prepare("DELETE FROM live WHERE at < ?").bind(Date.now() - DAY).run();
  },
};
