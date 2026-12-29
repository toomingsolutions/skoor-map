import aliases from "../data/aliases.json";
import codes from "../data/live-codes.json";
import noLive from "../data/no-live.json";
import { plainNames } from "./names.mjs";
import { SITE } from "./site.mjs";
import { SPORT_KEYS } from "./sports.mjs";
import { checkClock } from "./clock.mjs";
import { checkPeriods, checkState } from "./rules.mjs";
import { canFilm, createMatch, sendScore } from "./film.mjs";
import { LIVE_FOR, nowBody } from "./now.mjs";
import { orLastGood } from "./stale.mjs";
import { checkSuggestion, cleanText } from "./suggest.mjs";

export { LiveHub } from "./hub.mjs";

const COURTS = new Set(codes);
const NO_LIVE = new Set(noLive); // schools: a live game shows when children are there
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
  const label = b?.label ? cleanName(b.label) : null;
  if (!a || !c || (b.label && !label)) return { error: "name" };
  if (!SPORT_KEYS.includes(b.sport)) return { error: "sport" };
  const byRules = b.state ? (b.state.periods ? checkPeriods : checkState)(b.sport, b.state) : null;
  if (b.state ? !byRules : !score(b.sa) || !score(b.sb)) return { error: "score" };
  if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return { error: "id" };
  const { sa, sb, sets = null, pts = null } = byRules ?? b;
  return { value: { id: b.id, sport: b.sport, label, a, b: c, sa, sb, sets: byRules && sets ? JSON.stringify(sets) : null, pts: byRules && pts ? JSON.stringify(pts) : null, clock: b.clock ? JSON.stringify(checkClock(b.clock)) : null } };
}

const dayOf = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Tallinn" }).format(ms);

async function active(env, ctx, request) {
  const key = new Request(new URL("/api/active", request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const { body, stale } = await orLastGood(caches.default, request.url, (p) => ctx.waitUntil(p), async () => {
    const { results } = await env.DB.prepare("SELECT court, matches, sign, hidden FROM court_stats").all();
    return results.map((r) => [r.court, r.matches, r.sign, r.hidden]);
  });
  const res = json(body, 200, stale ? "no-store" : "public, max-age=60");
  if (!stale) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

const LIVE_PER_COURT = 6;

async function now(env, ctx, request) {
  const key = new Request(new URL("/api/now", request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const { body, stale } = await orLastGood(caches.default, request.url, (p) => ctx.waitUntil(p), () => nowBody(env), (old) => ({ ...old, live: [] })); // an old score is worse than none
  const res = json(body, 200, stale ? "no-store" : "public, max-age=4");
  if (!stale) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

const hub = (env) => env.HUB.get(env.HUB.idFromName("all"), { locationHint: "weur" });
// Tells those who watch; a hub that does not answer must not fail the save.
const tell = (env, ctx) => ctx.waitUntil(hub(env).changed().catch((e) => console.warn(JSON.stringify({ level: "warn", event: "hub_failed", message: String(e?.message) }))));

async function showLive(env, code, body) {
  if (NO_LIVE.has(code)) return json({ error: "school" }, 403);
  const { error, value: v } = checkResult(body);
  if (error) return json({ error }, 400);
  const video = await toVideo(env, v, body);
  const now = Date.now();
  if (await env.DB.prepare("SELECT 1 FROM results WHERE id = ?").bind(v.id).first()) return json({ error: "over" }, 409);
  const others = await env.DB.prepare("SELECT count(*) AS n FROM live WHERE court = ? AND at > ? AND id <> ?").bind(code, now - LIVE_FOR, v.id).first("n");
  if (others >= LIVE_PER_COURT) return json({ error: "busy" }, 429);
  await env.DB.prepare(
    `INSERT INTO live (id, ref, court, sport, a, b, sa, sb, sets, pts, clock, label, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET sa = excluded.sa, sb = excluded.sb, sets = excluded.sets, pts = excluded.pts, clock = excluded.clock, at = excluded.at WHERE court = excluded.court`,
  ).bind(v.id, crypto.randomUUID(), code, v.sport, v.a, v.b, v.sa, v.sb, v.sets, v.pts, v.clock, v.label, now).run();
  return json({ ok: true, video });
}

async function court(env, ctx, request, code) {
  const { body } = await orLastGood(caches.default, request.url, (p) => ctx.waitUntil(p), async () => {
  const { results } = await env.DB.prepare(
    "SELECT ref, sport, a, b, sa, sb, sets, label, at, masked FROM results WHERE court = ? ORDER BY at DESC LIMIT 20",
  ).bind(code).all();
  return {
    results: results.map((r) => ({
      ref: r.ref, sport: r.sport, sa: r.sa, sb: r.sb, sets: JSON.parse(r.sets), day: dayOf(r.at),
      label: r.masked === 1 ? null : r.label, a: r.masked === 1 ? null : r.a, b: r.masked === 1 ? null : r.b,
    })),
  };
  });
  return json(body);
}

// The score goes on to the video. A failure there must not disturb the game here. Awaited, so that scores arrive in order.
async function toVideo(env, value, body) {
  if (!body.filmed) return undefined;
  try {
    const film = await env.DB.prepare("SELECT match, key FROM films WHERE id = ?").bind(value.id).first();
    if (film) return await sendScore(film, value, body.state, value.clock ? JSON.parse(value.clock) : null);
  } catch (e) { console.warn(JSON.stringify({ level: "warn", event: "film_score_failed", message: String(e?.message) })); }
}
async function film(env, code, body) {
  if (!SITE.filmScore) return json({ error: "off" }, 404);
  const { error, value } = checkResult(body);
  if (error || !canFilm(value.sport)) return json({ error: error ?? "sport" }, 400);
  let row = await env.DB.prepare("SELECT match, key FROM films WHERE id = ?").bind(value.id).first();
  if (!row) {
    row = await createMatch(value, body.state, value.label);
    await env.DB.prepare("INSERT INTO films (id, match, key, at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING").bind(value.id, row.match, row.key, Date.now()).run();
  }
  await toVideo(env, value, { ...body, filmed: true });
  return json({ match: row.match, key: row.key }, 201);
}

async function save(env, ctx, request, code, body) {
  const { error, value: v } = checkResult(body);
  if (error) return json({ error }, 400);
  const video = await toVideo(env, v, body);
  const now = Date.now();
  const n = await env.DB.prepare("SELECT count(*) AS n FROM (SELECT 1 FROM results WHERE court = ? AND at > ? LIMIT ?)")
    .bind(code, now - DAY, PER_COURT_PER_DAY).first("n");
  if (n >= PER_COURT_PER_DAY) return json({ error: "busy" }, 429);
  // Names hidden during the live game stay hidden in its result, and its reports still count.
  const [r] = await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO results (id, court, sport, a, b, sa, sb, at, sets, label, masked, ref) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?10, ?11, COALESCE((SELECT masked FROM live WHERE id = ?1), 0), COALESCE((SELECT ref FROM live WHERE id = ?1), ?9)) ON CONFLICT (id) DO NOTHING",
    ).bind(v.id, code, v.sport, v.a, v.b, v.sa, v.sb, now, crypto.randomUUID(), v.sets, v.label),
    env.DB.prepare("DELETE FROM live WHERE id = ?").bind(v.id),
  ]);
  if (r.meta.changes) {
    await env.DB.prepare("INSERT INTO court_stats (court, matches) VALUES (?, 1) ON CONFLICT (court) DO UPDATE SET matches = matches + 1")
      .bind(code).run();
    // Whoever looks at the map next sees it (at this location of Cloudflare; elsewhere within the cache's minute).
    ctx.waitUntil(Promise.all(["/api/active", "/api/now"].map((p) => caches.default.delete(new Request(new URL(p, request.url))))));
  }
  return json({ ok: true, video, ref: await env.DB.prepare("SELECT ref FROM results WHERE id = ?").bind(v.id).first("ref") }, 201);
}

// Two different people are enough to hide a game's names; one leaves it for us to look at.
const REPORTS_TO_HIDE = 2;
async function report(env, code, ref, address) {
  if (typeof ref !== "string") return json({ error: "ref" }, 400);
  const game = (await env.DB.prepare("SELECT a, b, label FROM results WHERE ref = ? AND court = ?").bind(ref, code).first())
    ?? (await env.DB.prepare("SELECT a, b, label FROM live WHERE court = ? AND ref = ?").bind(code, ref).first());
  if (!game) return json({ error: "not_found" }, 404);
  if (!game.label && plainNames(game.a, game.b)) return json({ ok: true });
  const bytes = (t) => new TextEncoder().encode(t);
  const secret = await env.DB.prepare("SELECT value FROM secrets WHERE name = 'reports'").first("value");
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const who = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(`${ref} ${address}`)))].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO reports (ref, who, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(ref, who, Date.now()).run();
  const n = await env.DB.prepare("SELECT count(*) AS n FROM reports WHERE ref = ?").bind(ref).first("n");
  if (n >= REPORTS_TO_HIDE) {
    await env.DB.batch([
      env.DB.prepare("UPDATE results SET masked = 1 WHERE ref = ? AND masked = 0").bind(ref),
      env.DB.prepare("UPDATE live SET masked = 1 WHERE court = ? AND ref = ? AND masked = 0").bind(code, ref),
    ]);
  }
  return json({ ok: true });
}

// Only the phone that saved a game knows its id.
async function own(env, ctx, request, code, action, id) {
  const game = await env.DB.prepare("SELECT ref FROM results WHERE id = ? AND court = ?").bind(String(id), code).first();
  if (!game) return json({ error: "not_found" }, 404);
  const forget = env.DB.prepare("DELETE FROM reports WHERE ref = ?").bind(game.ref);
  if (action === "hide") {
    await env.DB.batch([env.DB.prepare("UPDATE results SET masked = 1 WHERE id = ?").bind(id), forget]);
    return json({ ok: true });
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE court_stats SET matches = max(0, matches - 1) WHERE court = ? AND EXISTS (SELECT 1 FROM results WHERE id = ?)").bind(code, id),
    env.DB.prepare("DELETE FROM results WHERE id = ?").bind(id),
    forget,
  ]);
  ctx.waitUntil(Promise.all(["/api/active", "/api/now"].map((p) => caches.default.delete(new Request(new URL(p, request.url))))));
  return json({ ok: true });
}

async function suggest(env, body, code) {
  const { error, value: v } = checkSuggestion(body, code);
  if (error) return json({ error }, 400);
  if ((await env.DB.prepare("SELECT count(*) AS n FROM suggestions").first("n")) >= MAX_WAITING) return json({ error: "busy" }, 429);
  await env.DB.prepare("INSERT INTO suggestions (id, court, kind, lat, lon, sports, name, note, hall, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")
    .bind(v.id, v.court, v.kind, v.lat, v.lon, v.sports, v.name, v.note, v.hall, Date.now()).run();
  return json({ ok: true }, 201);
}

async function api(request, env, ctx) {
  const res = await answer(request, env, ctx);
  if (request.method === "POST" && res.ok && !/\/(suggest|film|score)$/.test(new URL(request.url).pathname)) tell(env, ctx);
  return res;
}

async function answer(request, env, ctx) {
  const { pathname, origin } = new URL(request.url);
  if (pathname === "/api/active" && request.method === "GET") return active(env, ctx, request);
  if (pathname === "/api/ws") {
    if (request.headers.get("upgrade") !== "websocket" || request.headers.get("origin") !== origin) return json({ error: "origin" }, 403);
    const { success } = await env.LIVE.limit({ key: `ws ${request.headers.get("cf-connecting-ip") ?? "local"}` });
    return success ? hub(env).fetch(request) : json({ error: "slow_down" }, 429);
  }
  if (pathname === "/api/now" && request.method === "GET") return now(env, ctx, request);
  // Only the number: .github/workflows/suggestions.yml opens an issue from it.
  if (pathname === "/api/waiting" && request.method === "GET")
    return json({ waiting: await env.DB.prepare(
      "SELECT (SELECT count(*) FROM suggestions) + (SELECT count(DISTINCT p.ref) FROM reports p JOIN results r ON r.ref = p.ref) AS n",
    ).first("n") }, 200, "public, max-age=60");
  const m = pathname === "/api/suggest" ? [null, null, "suggest"] : /^\/api\/court\/([2-9A-Z]{4})(?:\/(result|suggest|report|live|end|hide|remove|film|score))?$/.exec(pathname);
  if (m?.[1] && aliases[m[1]]) m[1] = aliases[m[1]]; // a sign may carry the code of a court that was listed twice
  if (!m || (m[1] !== null && !COURTS.has(m[1]))) return json({ error: "not_found" }, 404);
  const [, code, action] = m;
  if (!action) return request.method === "GET" ? court(env, ctx, request, code) : json({ error: "method" }, 405);
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (request.headers.get("origin") !== origin) return json({ error: "origin" }, 403);
  const address = request.headers.get("cf-connecting-ip") ?? "local";
  const { success } = await (["live", "score"].includes(action) ? env.LIVE : env.WRITES).limit({ key: address });
  if (!success) return json({ error: "slow_down" }, 429);
  const text = await request.text();
  if (text.length > 1000) return json({ error: "size" }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: "json" }, 400); }
  if (action === "suggest") return suggest(env, body, code);
  if (action === "live") return showLive(env, code, body);
  if (action === "film") return film(env, code, body);
  if (action === "score") { // a filmed game that is not shown live here
    const { error, value } = checkResult(body);
    if (error) return json({ error }, 400);
    return json({ ok: true, video: await toVideo(env, value, body) });
  }
  if (action === "end") {
    await env.DB.prepare("DELETE FROM live WHERE id = ? AND court = ?").bind(String(body?.id), code).run();
    return json({ ok: true });
  }
  if (action === "result") return save(env, ctx, request, code, body);
  if (action === "report") return report(env, code, body?.ref, address);
  if (action === "hide" || action === "remove") return own(env, ctx, request, code, action, body?.id);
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
    await env.DB.prepare("DELETE FROM films WHERE at < ?").bind(Date.now() - 7 * DAY).run();
    await env.DB.prepare("DELETE FROM reports WHERE at < ?").bind(Date.now() - KEEP_DAYS * DAY).run();
    await env.DB.prepare("DELETE FROM live WHERE at < ?").bind(Date.now() - DAY).run();
  },
};
