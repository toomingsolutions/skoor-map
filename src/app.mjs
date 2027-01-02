import * as maplibre from "/vendor/maplibre-gl.mjs";
import qrcode from "qrcode-generator";
import { period } from "sport-scoring";
import en from "./i18n/en.mjs";
import et from "./i18n/et.mjs";
import { allCourts, neighbours } from "./courts.mjs";
import { CAMERA, board, canFilm } from "./film.mjs";
import { HALL, SCHOOL, flagsOf } from "./flags.mjs";
import { plainNames } from "./names.mjs";
import { retryAfter, wantsLive } from "./pace.mjs";
import { FIELDS, MINUTES, TEAMS, clockTime, cupScore, endOf, schedule, startOf, table, winPoints } from "./cup.mjs";
import { face, isUp, newClock, played, startStop } from "./clock.mjs";
import { addMark, addRally, countsUp, hasPeriods, hasRules, periodRules, periodSummary, playPeriods, replay, scoreMark, setPoints, shown, summary, tapValues } from "./rules.mjs";
import { here } from "./near.mjs";
import { find, makeIndex } from "./search.mjs";
import { SITE } from "./site.mjs";
import { SPORTS } from "./sports.mjs";
import { addPoint, level } from "./game.mjs";

const T = { et, en };
const mem = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } } };
let lang = mem.get("lang") === "en" ? "en" : "et";
const t = (k) => T[lang][k];
const sportName = (i) => SPORTS[i][lang === "et" ? 1 : 2];
const sportIdx = (key) => SPORTS.findIndex((s) => s[0] === key);
const $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
let toastTimer;
function toast(msg) { $("toast").textContent = msg; $("toast").classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), 4500); }

let hasRegister = false, aliases = {}, courts = [], byCode = new Map(), activity = new Map(), filter = -1, map, seq = 0;
const title = (c) => c[4] || `${c[3].slice(0, 2).map(sportName).join(" / ")}, ${c[5]}`;

// ---------- live games (only those whose players switched it on)
let liveGames = [], playedSeen = null;
async function pollLive() {
  try {
    const x = await fetch("/api/now", { cache: "no-store" });
    if (!x.ok) return;
    takeNow(await x.json());
  } catch { /* offline: try again later */ }
}
function takeNow({ live, played }) {
    const got = Date.now(), next = live.map((g) => ({ ...g, until: got + 300_000 - (g.age ?? 0) }));
    if (playedSeen !== null && played !== playedSeen) pollActive();
    playedSeen = played;
    liveGames = next;
    showLiveGames();
}
function showLiveGames() {
  map?.getSource("live")?.setData(liveGeo());
  drawTally();
  dispatchEvent(new Event("live"));
}
const fetchActive = () => fetch("/api/active", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("active"))));
const setActivity = (rows) => { activity = new Map(rows.map(([code, matches, sign, hidden]) => [code, { matches, sign, hidden }])); };
const justSaved = new Map();
// An open map learns of newly played courts by itself.
async function pollActive() {
  try {
    const before = JSON.stringify([...activity]);
    const rows = await fetchActive();
    // A game saved on this phone a moment ago may be missing from an answer that is up to a minute old.
    const mine = new Map(activity);
    setActivity(rows);
    for (const [code, a] of mine) if (Date.now() - (justSaved.get(code) ?? 0) < 90_000 && (activity.get(code)?.matches ?? 0) < a.matches) activity.set(code, a);
    if (JSON.stringify([...activity]) !== before) { refresh(); drawTally(); if (location.pathname === "/edetabel") topPage(); }
  } catch { /* offline: try again later */ }
}
const liveGeo = () => ({ type: "FeatureCollection", features: [...new Set(liveGames.map((g) => g.court))].map((k) => byCode.get(k)).filter(Boolean).map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: [c[2], c[1]] }, properties: { code: c[0] } })) });
let touched = Date.now(), asked = 0, socket = null, failed = 0, tryAt = 0;
const pageKind = () => (document.hidden || !courts.length || /\/(m|silt)(\/|$)/.test(location.pathname) ? "busy" : /^\/[vt]\//.test(location.pathname) ? "court" : "map");
const cupHere = () => /^\/t\/([a-z2-9]{10})\/?$/.exec(location.pathname)?.[1];
async function askNow() { asked = Date.now(); await pollLive(); }
function connect() {
  const ws = socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`);
  ws.heard = Date.now();
  ws.onmessage = (e) => { ws.heard = Date.now(); if (e.data === "pong") return; failed = 0; asked = Date.now(); takeNow(JSON.parse(e.data)); };
  ws.onclose = () => { if (socket !== ws) return; socket = null; tryAt = Date.now() + retryAfter(++failed) * 1000; };
}
function hangUp() { const ws = socket; socket = null; ws?.close(); }
setInterval(() => {
  const now = Date.now(), code = location.pathname.slice(3, 7).toUpperCase();
  const wants = wantsLive({ page: pageKind(), liveHere: liveGames.some((g) => (cupHere() ? g.cup?.startsWith(`${cupHere()}/`) : g.court === code)), idleMinutes: (now - touched) / 60_000 });
  if (!wants) { if (socket) hangUp(); return; }
  if (!socket && now >= tryAt) connect();
  else if (socket?.readyState === 1 && now - socket.heard > 30_000 && !(socket.pinged > socket.heard)) { socket.pinged = now; socket.send("ping"); }
  else if (socket && now - socket.heard > 45_000) { hangUp(); tryAt = 0; }
  // No connection to be had (some networks refuse them): ask once a minute instead.
  if (failed > 2 && now - asked > 60_000) askNow();
  if (liveGames.some((g) => g.until < now)) { liveGames = liveGames.filter((g) => g.until >= now); showLiveGames(); }
}, 1000);
for (const e of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });

// ---------- map
// ---------- favourites: kept on this phone only
let favs = new Set();
const readFavs = () => { try { const m = JSON.parse(mem.get("fav")); return new Set((Array.isArray(m) ? m : []).map((x) => aliases[x] ?? x).filter((x) => byCode.has(x))); } catch { return new Set(); } };
function starButton(c) {
  const draw = (b) => { const on = favs.has(c[0]); b.textContent = on ? "★" : "☆"; b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", t(on ? "favOff" : "favOn")); b.title = t(on ? "favOff" : "favOn"); return b; };
  return draw(h("button", { class: "x star", onclick: (e) => {
    favs = readFavs(); // another tab may have changed them
    if (!favs.delete(c[0])) { favs.add(c[0]); toast(t("favSaved")); }
    mem.set("fav", favs.size ? JSON.stringify([...favs]) : null);
    if (filter === -3 && !favs.size) filter = -1;
    draw(e.currentTarget); drawTop(); refresh();
  } }));
}
const geo = () => ({
  type: "FeatureCollection",
  features: courts.filter((c) => !activity.get(c[0])?.hidden && (filter === -1 || (filter === -3 ? favs.has(c[0]) : filter === -2 ? flagsOf(c) & HALL : c[3].includes(filter)))).map((c) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [c[2], c[1]] },
    properties: { code: c[0], lit: activity.get(c[0])?.matches || activity.get(c[0])?.sign ? 1 : 0 },
  })),
});
const refresh = () => map?.getSource("courts")?.setData(geo());

const WHOLE = { padding: { top: 120, bottom: 20, left: 10, right: 10 } };
function wholeMap() {
  go("/");
  map?.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  map?.fitBounds([[SITE.area.west, SITE.area.south], [SITE.area.east, SITE.area.north]], WHOLE);
}
const drawWhole = () => { const e = $("whole"); if (e) e.hidden = mapGone; };
// The courts are ours and are drawn at once. The streets under them come from OpenFreeMap: they are added when they arrive, and asked for again when they do not.
const STREETS = "https://tiles.openfreemap.org", OURS = ["courts", "live"], FONTS = `${STREETS}/fonts/{fontstack}/{range}.pbf`;
const PLAIN = { version: 8, glyphs: FONTS, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#e8eeea" } }] };
const ownFont = (url) => (/Noto(%20| )Sans(%20| )Bold\/0-255\.pbf$/.test(url) ? { url: `${location.origin}/font/noto-sans-bold-0-255.pbf` } : undefined); // the numbers on the map
async function streets(tries = 0) {
  const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  try {
    const style = await get(`${STREETS}/styles/positron`), tiles = style.sources.openmaptiles;
    if (tiles.url) { const { tiles: urls, minzoom, maxzoom, bounds, attribution } = await get(tiles.url); style.sources.openmaptiles = { type: "vector", tiles: urls, minzoom, maxzoom, ...(bounds ? { bounds } : {}), attribution }; }
    if (!map) return;
    map.setStyle(style, { transformStyle: (now, next) => ({ ...next, sources: { ...next.sources, ...Object.fromEntries(OURS.map((k) => [k, now.sources[k]])) }, layers: [...next.layers, ...now.layers.filter((l) => OURS.includes(l.source))] }) });
    map.isStyleLoaded() ? labels() : map.once("idle", labels);
  } catch (e) {
    console.warn("no streets yet:", e.message);
    setTimeout(() => streets(tries + 1), Math.min(5000 * 2 ** tries, 120000));
  }
}
// A browser may take the graphics away and give them back. A sick one does it without end: the map is then built again and again, until the browser kills
// the page for the memory it eats (Safari, 30 December 2026). After a few times the page goes on without a map.
let mapGone = false, losses = [];
function graphicsLost() {
  losses = [...losses.filter((x) => Date.now() - x < 60000), Date.now()];
  if (losses.length < 4 || mapGone) return;
  mapGone = true;
  setTimeout(() => { const m = map; map = undefined; try { m.remove(); } catch { /* it was broken already */ } $("map").replaceChildren(); drawWhole(); if (location.pathname === "/") noMapPage(); });
}
function noMapPage() {
  show(h("h1", {}, t("noMap")), h("p", { class: "soft" }, t("noMapHow")), h("button", { class: "main", onclick: () => go("/otsi") }, t("search")),
    h("button", { class: "second wide", onclick: () => locate(false) }, t("hereFind")), h("button", { class: "link", onclick: () => location.reload() }, t("noMapAgain")));
}
function startMap() {
  try {
    map = new maplibre.Map({ container: "map", style: PLAIN, transformRequest: ownFont, bounds: [[SITE.area.west, SITE.area.south], [SITE.area.east, SITE.area.north]], fitBoundsOptions: WHOLE, maxBounds: [[SITE.area.west - 5, SITE.area.south - 1.6], [SITE.area.east + 5, SITE.area.north + 1.6]], attributionControl: { compact: true, ...(hasRegister ? { customAttribution: '<a href="https://www.spordiregister.ee/opendata/" target="_blank" rel="noopener">Eesti spordiregister</a> (CC BY 4.0, muudetud)' } : {}) }, dragRotate: false, pitchWithRotate: false });
  } catch { mapGone = true; return; }
  map.on("webglcontextlost", graphicsLost);
  map.touchZoomRotate.disableRotation();
  map.on("load", () => {
    map.addSource("courts", { type: "geojson", data: geo(), cluster: true, clusterRadius: 48, clusterMaxZoom: 13, clusterProperties: { lit: ["+", ["get", "lit"]] } });
    map.addLayer({ id: "clusters", type: "circle", source: "courts", filter: ["has", "point_count"], paint: { "circle-color": "#1a4d35", "circle-opacity": 0.92, "circle-radius": ["step", ["get", "point_count"], 17, 20, 21, 100, 27, 400, 33], "circle-stroke-width": 4, "circle-stroke-color": ["case", [">", ["get", "lit"], 0], "#f2a21f", "#ffffffaa"] } });
    map.addLayer({ id: "count", type: "symbol", source: "courts", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 14, "text-allow-overlap": true }, paint: { "text-color": "#ffffff" } });
    map.addLayer({ id: "dots", type: "circle", source: "courts", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["case", ["==", ["get", "lit"], 1], "#f2a21f", "#7d8f86"], "circle-radius": ["case", ["==", ["get", "lit"], 1], 11, 9], "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
    map.addSource("live", { type: "geojson", data: liveGeo() });
    map.addLayer({ id: "pulse", type: "circle", source: "live", paint: { "circle-color": "#e11d2e", "circle-opacity": 0.3, "circle-radius": 20 } });
    map.addLayer({ id: "livedots", type: "circle", source: "live", paint: { "circle-color": "#e11d2e", "circle-radius": 9, "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setInterval(() => { if (map && liveGames.length && !document.hidden && $("full").hidden) { const w = (Date.now() % 1500) / 1500; map.setPaintProperty("pulse", "circle-radius", 10 + 18 * w); map.setPaintProperty("pulse", "circle-opacity", 0.45 * (1 - w)); } }, 60);
    map.on("click", (e) => {
      const p = 8, box = [[e.point.x - p, e.point.y - p], [e.point.x + p, e.point.y + p]];
      const f = map.queryRenderedFeatures(box, { layers: ["livedots", "clusters", "dots"] })[0];
      if (!f) return;
      if (f.properties.code) return go(`/v/${f.properties.code}`);
      map.getSource("courts").getClusterExpansionZoom(f.properties.cluster_id).then((zoom) => map.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.3 }));
    });
    for (const l of ["livedots", "clusters", "dots"]) {
      map.on("mouseenter", l, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", l, () => (map.getCanvas().style.cursor = ""));
    }
    document.documentElement.dataset.map = "ready";
    streets();
  });
}
// Place names in the page's language (the style itself prefers English).
function labels() {
  for (const l of map?.getStyle()?.layers ?? [])
    if (l.type === "symbol" && l.source !== "courts" && JSON.stringify(l.layout?.["text-field"] ?? "").includes("name"))
      map.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", `name:${lang}`], ["get", "name"]]);
}
function near() { go("/"); locate(false); }
// Where am I? The position stays on the phone: it moves the map and finds the court one is standing at.
function locate(quiet) {
  if (!navigator.geolocation) return quiet ? undefined : toast(t("noGeo"));
  if (!quiet) toast(t("hereLooking"));
  navigator.geolocation.getCurrentPosition(({ coords: p }) => {
    if (location.pathname !== "/") return; // something was opened meanwhile
    map?.flyTo({ center: [p.longitude, p.latitude], zoom: 14 });
    const found = here(courts.filter((c) => !activity.get(c[0])?.hidden), [p.latitude, p.longitude], p.accuracy);
    if (found.length) herePage(found); else { if (mapGone) noMapPage(); else $("panel").hidden = true; if (!quiet) toast(t("hereNone")); }
  }, () => { if (!quiet) toast(t("noGeo")); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}
const filmsAt = (c) => filmOpen() && !(flagsOf(c) & SCHOOL) && c[3].some((i) => canFilm(SPORTS[i][0]));
function herePage(found) {
  const [c, ...others] = found, film = filmsAt(c);
  $("toast").classList.remove("on");
  show(head(title(c), t("hereAt"), () => go("/"), starButton(c)),
    film && h("button", { class: "main", onclick: () => go(`/v/${c[0]}/filmi`) }, t("film")),
    h("button", { class: film ? "second wide" : "main", onclick: () => go(`/v/${c[0]}/m`) }, t("play")),
    h("button", { class: "link", onclick: () => go(`/v/${c[0]}`) }, t("hereMore")),
    others.length > 0 && h("h2", {}, t("hereOther")), others.length > 0 && h("ul", { class: "hits" }, others.map((o) => h("li", {}, h("button", { class: "hit", onclick: () => herePage([o, ...found.filter((x) => x !== o)]) }, h("b", {}, title(o)), h("small", {}, o[3].slice(0, 3).map(sportName).join(", ")))))));
}
// The front page offers it at once; a phone that has allowed it is not asked again.
async function offerHere() {
  if (location.pathname !== "/" || !navigator.geolocation) return;
  const state = await Promise.resolve(navigator.permissions?.query({ name: "geolocation" })).then((x) => x?.state ?? "prompt", () => "prompt");
  if (state === "denied" || location.pathname !== "/" || !$("panel").hidden) return;
  if (state === "granted") return locate(true);
  show(head(t("hereAsk"), t("herePrivate"), () => go("/")), h("button", { class: "main", onclick: () => locate(false) }, t("hereFind")), h("button", { class: "second wide", onclick: () => go("/otsi") }, t("search")));
}

// The courts this phone has saved a match on; the list never leaves it.
function myCourts() { try { const m = JSON.parse(mem.get("mine")); return Array.isArray(m) ? m : []; } catch { return []; } }
function searchIcon() {
  const e = h("span", { class: "icon" });
  e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 0 1 5.2 10.4l4.4 4.4-1.4 1.4-4.4-4.4A6.5 6.5 0 1 1 10.5 4zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"/></svg>';
  return e;
}
let index = null;
function searchPage() {
  index ??= makeIndex(courts, (c) => c[4], (c) => [...c[3].flatMap((i) => SPORTS[i].slice(1, 3)), flagsOf(c) & HALL ? `${T.et.halls} ${T.en.halls}` : ""].join(" "));
  const seen = (c) => !activity.get(c[0])?.hidden, box = h("div", { "aria-live": "polite" }), input = h("input", { id: "q", type: "search", enterkeyhint: "search", autocomplete: "off", autocapitalize: "none", spellcheck: "false", placeholder: t("searchHint"), "aria-label": t("search"), value: searched });
  const row = (c) => h("li", {}, h("button", { class: "hit", onclick: () => go(`/v/${c[0]}`) }, h("b", {}, `${favs.has(c[0]) ? "★ " : ""}${title(c)}`), h("small", {}, [c[4] && c[3].slice(0, 3).map(sportName).join(", "), c[5], liveGames.some((g) => g.court === c[0]) && `● ${t("liveNow")}`].filter(Boolean).join(" · "))));
  const list = (name, found) => found.length > 0 && [h("h2", {}, name), h("ul", { class: "hits" }, found.map(row))];
  const draw = () => {
    searched = input.value;
    const at = map?.getCenter(), found = find(index, searched, { from: at && [at.lat, at.lng], favourite: (c) => favs.has(c[0]) }).filter(seen);
    if (searched.trim()) return box.replaceChildren(found.length ? h("ul", { class: "hits" }, found.map(row)) : h("p", { class: "soft" }, t("searchNone")));
    const of = (codes) => codes.map((x) => byCode.get(aliases[x] ?? x)).filter((c) => c && seen(c));
    const mine = of(playedHere().reverse()).filter((c) => !favs.has(c[0])).slice(0, 8);
    box.replaceChildren(...[list(t("favs"), of([...favs])), list(t("playedHere"), mine), !favs.size && h("p", { class: "soft" }, t("favHint"))].flat().filter(Boolean));
  };
  input.addEventListener("input", draw);
  sheet(head(t("search"), null, () => { searched = ""; go("/"); }), h("form", { onsubmit: (e) => { e.preventDefault(); const one = box.querySelector(".hit"); if (searched.trim() && one) one.click(); } }, input), box);
  draw(); input.focus(); input.select();
}
let searched = "";
function drawTop() {
  document.documentElement.lang = lang;
  const counts = SPORTS.map((_, i) => courts.reduce((n, c) => n + c[3].includes(i), 0));
  const chip = (i, label) => h("button", { class: "chip", "aria-pressed": String(filter === i), onclick: (e) => { filter = i; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); refresh(); } }, label);
  $("top").replaceChildren(
    h("div", { class: "bar" }, h("a", { class: "brand", href: "/", onclick: nav }, SITE.name),
      h("button", { onclick: () => go("/info") }, t("info")),
      h("button", { onclick: () => { lang = lang === "et" ? "en" : "et"; mem.set("lang", lang); drawTop(); if (map?.isStyleLoaded()) labels(); route(); } }, lang === "et" ? "EN" : "ET"),
      h("button", { class: "find", "aria-label": t("search"), title: t("search"), onclick: () => go("/otsi") }, searchIcon()),
      h("button", { class: "near", onclick: near }, t("near"))),
    h("div", { class: "chips" }, chip(-1, t("all")), favs.size > 0 && chip(-3, `★ ${t("favs")}`), courts.some((c) => flagsOf(c) & HALL) && chip(-2, t("halls")), SPORTS.map((_, i) => i).filter((i) => counts[i] > 5 && SPORTS[i][0] !== "other").sort((a, b) => counts[b] - counts[a]).map((i) => chip(i, sportName(i)))),
    h("div", { class: "under" }, h("div", { class: "tally", id: "livetally", hidden: true }), h("button", { class: "tally", id: "playedtally", onclick: () => go("/edetabel") }, playedText()), h("button", { class: "tally add", onclick: () => go("/lisa") }, t("add")), h("button", { class: "tally whole", id: "whole", onclick: wholeMap }, `⤢ ${t("wholeMap")}`)),
  );
  drawTally();
}
const playedText = () => `🏆 ${t("lit")([...activity.values()].filter((a) => a.matches).length, courts.length)}${playedHere().length ? ` · ${t("mine")(playedHere().length)}` : ""} ›`;
function drawTally() {
  drawWhole();
  if ($("playedtally")) $("playedtally").textContent = playedText();
  const e = $("livetally");
  if (e) { e.hidden = !liveGames.length; e.replaceChildren(h("span", { class: "dot" }), ` ${t("liveCount")(liveGames.length)}`); }
}

// ---------- pages
function nav(e) { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(e.currentTarget.getAttribute("href")); }
function go(path) { if (path !== location.pathname) history.pushState(null, "", path); route(); }
const post = (code, action, body) => postTo(code ? `court/${code}/${action}` : action, body);
// A game of a tournament goes to the tournament, with the key from its link.
const postGame = (c, g, action, body) => (g.cup ? postTo(`cup/${g.cup.ref}/${action}`, { ...body, key: g.cup.key, n: g.cup.n }) : post(c[0], action, body));
async function postTo(path, body) {
  const r = await fetch(`/api/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error("save"), { status: r.status, code: (await r.json().catch(() => ({}))).error });
  return r.json();
}
// Games saved on this phone, public name (ref) to secret (id): the secret lets it hide or delete them.
// Where this phone has a game in the table: a court whose last game was deleted does not count.
const playedHere = () => [...new Set(myCourts().map((x) => aliases[x] ?? x))].filter((x) => activity.get(x)?.matches);
function ownGames() { try { const g = JSON.parse(mem.get("own")); return g && typeof g === "object" ? g : {}; } catch { return {}; } }
function setOwn(ref, id) { const g = ownGames(); delete g[ref]; if (id) g[ref] = id; mem.set("own", JSON.stringify(Object.fromEntries(Object.entries(g).slice(-200)))); }
const reportButton = (c, g) => g.a !== null && g.ref && (g.label || !plainNames(g.a, g.b)) && h("button", { onclick: async () => { if (!confirm(t("reportAsk"))) return; try { await post(c[0], "report", { ref: g.ref }); toast(t("reported")); } catch { toast(t("slow")); } } }, t("report"));
const show = (...kids) => { $("full").hidden = true; $("panel").hidden = false; $("panel").classList.remove("low"); $("panel").replaceChildren(...kids.filter(Boolean)); $("panel").scrollTop = 0; };
const sheet = (...kids) => { $("panel").hidden = true; $("full").hidden = false; $("full").replaceChildren(h("div", { class: "sheet" }, h("div", {}, ...kids.filter(Boolean)))); };
const head = (text, sub, close, extra) => h("div", { class: "head" }, h("div", {}, h("h1", {}, text), sub && h("p", { class: "soft" }, sub)), extra, h("button", { class: "x noprint", "aria-label": t("close"), onclick: close }, "✕"));

let spot = ""; // the number of a court inside a hall: skoor.ee/v/WCGW/3 is on the posts of its third
const at = (c, rest = "") => `/v/${c[0]}${spot ? `/${spot}` : ""}${rest}`;
const spotName = (l = t) => (spot ? l("courtNo")(spot) : "");
function route() {
  seq++; spot = "";
  $("aim").hidden = true;
  document.title = SITE.name;
  const m = /^\/v\/([0-9a-z]{4})(\/silt|\/filmi|\/turniir|\/m)?(?:\/([0-9a-f]{8}))?\/?$/i.exec(location.pathname.replace(/^(\/v\/[0-9a-z]{4})\/([1-9]\d?)(?=\/|$)/i, (_, v, n) => { spot = n; return v; }));
  if (m) {
    const asked = m[1].toUpperCase(), c = byCode.get(aliases[asked] ?? asked);
    if (c && c[0] !== asked) history.replaceState(null, "", location.pathname.replace(m[1], c[0]));
    if (!c) { toast(t("gone404")); $("panel").hidden = $("full").hidden = true; return; }
    document.title = `${title(c)} · ${SITE.name}`;
    if (m[2] === "/silt") return signPage(c);
    if (m[2] === "/turniir") return flagsOf(c) & SCHOOL ? go(`/v/${c[0]}`) : cupForm(c);
    if (m[2] === "/filmi") return filmsAt(c) ? quickFilm(c) : go(`/v/${c[0]}`);
    if (m[2] === "/m") {
      const g = m[3] && loadGames(c[0]).find((x) => x.id.startsWith(m[3]));
      if (g) { const film = toFilm && canFilm(g.sport); toFilm = false; scorePage(c, g); return film ? filmPage(c, g) : undefined; }
      if (m[3]) return go(`/v/${c[0]}`);
      return playPage(c);
    }
    return courtPage(c);
  }
  if (cupHere()) return cupPage(cupHere());
  if (location.pathname === "/lisa") return addPage();
  if (location.pathname === "/info") return infoPage();
  if (location.pathname === "/otsi") return searchPage();
  if (location.pathname === "/edetabel") return topPage();
  if (location.pathname === "/f") return cameraPage();
  if (location.pathname === "/makse") return paidPage();
  $("panel").hidden = $("full").hidden = true;
  if (mapGone && location.pathname === "/") noMapPage();
}

// The most played courts, from what the map knows already. Courts are ranked, never people: names are nicknames, and players may be children.
function topPage() {
  const gamesAt = (c) => activity.get(c[0])?.matches ?? 0, seen = (c) => c && !activity.get(c[0])?.hidden;
  const played = courts.filter((c) => seen(c) && gamesAt(c)).sort((x, y) => gamesAt(y) - gamesAt(x) || title(x).localeCompare(title(y), "et"));
  const mine = playedHere().reverse().map((x) => byCode.get(x)).filter(seen);
  const row = (c, place) => h("li", {}, h("button", { class: "hit", onclick: () => go(`/v/${c[0]}`) }, h("i", {}, place), h("span", {}, h("b", {}, title(c)), h("small", {}, [c[3].slice(0, 2).map(sportName).join(", "), c[5]].filter(Boolean).join(" · "))), gamesAt(c) > 0 && h("em", {}, t("games")(gamesAt(c)))));
  sheet(head(t("top"), t("lit")(played.length, courts.length), () => go("/")),
    // As many games is the same place in the table.
    played.length > 0 && h("h2", {}, t("topCourts")), h("ol", { class: "hits top" }, played.slice(0, 50).map((c) => row(c, String(1 + played.filter((x) => gamesAt(x) > gamesAt(c)).length)))),
    mine.length > 0 && h("h2", {}, t("playedHere")), h("ul", { class: "hits top" }, mine.map((c) => row(c, "✓"))),
    h("p", { class: "soft" }, t("topHow")), h("button", { class: "main", onclick: near }, t("near")));
}
function levelBox(c) {
  const n = activity.get(c[0])?.matches ?? 0, l = level(n);
  return h("div", { class: "level" }, h("strong", {}, `${"★".repeat(l.n)}${"☆".repeat(5 - l.n)} ${t("levels")[l.n]}`), h("div", { class: "small" }, [n && t("played")(n), l.next && t("next")(l.next)].filter(Boolean).join(" · ")));
}
const liveBox = (c, g) => h("div", { class: "livebox" }, h("div", { class: "small" }, h("span", { class: "dot" }), ` ${g.label ? `${g.label} · ` : ""}${t("liveNow")} · ${sportName(sportIdx(g.sport))}`, g.filmed && h("span", { class: "filmed" }, ` · 🎥 ${t("filmedNow")}`), g.clock && [" · ", liveClock(g.clock)]),
  h("div", { class: "line" }, h("span", {}, g.a ?? t("anon")), h("b", {}, (g.pts ?? [g.sa, g.sb]).join(" : ")), h("span", {}, g.b ?? t("anon"))),
  h("div", { class: "meta" }, setsText(g.sets) || (g.pts && g.pts[0] !== String(g.sa) ? `${g.sa}:${g.sb}` : ""), reportButton(c, g)));
let toFilm = false; // "Film the match" was chosen before there was a game: the camera is next once it is made
async function courtPage(c) {
  toFilm = false;
  const mine = seq, list = h("div", {}, h("p", { class: "soft" }, "…")), now = h("div", { "aria-live": "polite" }), cupToday = h("div"), cupsLater = h("div");
  let playing = "";
  const drawNow = () => {
    if (mine !== seq) return removeEventListener("live", drawNow);
    const games = liveGames.filter((g) => g.court === c[0]), refs = games.map((g) => g.ref).join();
    if (playing && refs !== playing) { removeEventListener("live", drawNow); if (!games.length || refs.length < playing.length) return route(); }
    playing = refs;
    now.replaceChildren(...games.map((g) => liveBox(c, g)));
  };
  addEventListener("live", drawNow);
  const unfinished = loadGames(c[0]);
  show(
    head(title(c), [spotName(), ...c[3].map(sportName), c[5]].filter(Boolean).join(" · "), () => go("/"), starButton(c)),
    cupToday,
    h("button", { class: "main", onclick: () => go(at(c, "/m")) }, t("play")),
    unfinished.length ? h("div", { class: "unfinished" }, unfinished.map((g) => h("button", { class: "second", onclick: () => go(gamePath(c[0], g)) }, `${t("resume")} · ${g.label ? `${g.label} · ` : ""}${g.a} ${g.sa}:${g.sb} ${g.b}`))) : null,
    h("div", { class: "row" },
      h("a", { class: "second", href: `https://www.google.com/maps/dir/?api=1&destination=${c[1]},${c[2]}`, target: "_blank", rel: "noopener" }, t("dir")),
      filmsAt(c) && h("button", { class: "second", onclick: () => go(at(c, "/filmi")) }, t("film"))),
    flagsOf(c) & HALL ? h("p", { class: "soft small" }, t("access")) : null,
    now,
    cupsLater,
    levelBox(c),
    list,
    !(flagsOf(c) & SCHOOL) && h("button", { class: "link", onclick: () => go(`/v/${c[0]}/turniir`) }, t("cupMake")),
    h("div", { class: "row", style: "justify-content:space-between;margin-top:12px" }, h("button", { class: "link", onclick: () => wrongPage(c) }, t("wrong")), h("button", { class: "link", onclick: () => go(`/v/${c[0]}/silt`) }, `${t("qr")} ${c[0]}`)),
  );
  drawNow();
  const wide = innerWidth >= 760;
  map?.easeTo({ center: [c[2], c[1]], zoom: Math.max(map.getZoom(), 15), padding: wide ? { left: 420, top: 0, right: 0, bottom: 0 } : { bottom: innerHeight * 0.5, top: 90, left: 0, right: 0 } });
  let shown = []; // the games on the page
  const ownAction = async (r, action, ask, said) => {
    if (!confirm(t(ask))) return;
    try {
      await post(c[0], action, { id: ownGames()[r.ref] });
      if (action === "remove") { setOwn(r.ref, null); if (!shown.some((x) => ownGames()[x.ref])) mem.set("mine", JSON.stringify(myCourts().filter((x) => (aliases[x] ?? x) !== c[0]))); const a = activity.get(c[0]); if (a) a.matches = Math.max(0, a.matches - 1); justSaved.delete(c[0]); refresh(); drawTally(); }
      toast(t(said));
      if (mine === seq) route();
    } catch { toast(t("sendFail")); }
  };
  try {
    const r = await fetch(`/api/court/${c[0]}`);
    if (!r.ok) throw 0;
    const { results, cups = [] } = await r.json(); shown = results;
    if (mine !== seq) return;
    const day = today(), cupButton = (x, first) => h("button", { class: first ? "cupnow" : "hit", onclick: () => go(`/t/${x.ref}`) }, h("b", {}, `🏆 ${x.name}`), h("small", {}, `${first ? t("cupToday") : showDay(x.day)} · ${sportName(sportIdx(x.sport))}`));
    cupToday.replaceChildren(...cups.filter((x) => x.day === day).map((x) => cupButton(x, true)));
    const others = [...cups.filter((x) => x.day > day), ...cups.filter((x) => x.day < day).reverse()];
    if (others.length) cupsLater.replaceChildren(h("h2", {}, t("cups")), h("ul", { class: "hits" }, others.map((x) => h("li", {}, cupButton(x)))));
    if (!results.length) return list.replaceChildren(h("p", { class: "soft" }, t("none")));
    list.replaceChildren(
      h("h2", {}, t("results")),
      h("ul", { class: "res" }, results.map((r) => h("li", {},
        h("div", { class: "line" }, h("span", { class: r.sa > r.sb ? "win" : "" }, r.a ?? t("anon")), h("b", {}, `${r.sa} : ${r.sb}`), h("span", { class: r.sb > r.sa ? "win" : "" }, r.b ?? t("anon"))),
        h("div", { class: "meta" }, `${r.label ? `${r.label} · ` : ""}${sportName(sportIdx(r.sport))} · ${r.day.split("-").reverse().join(".")}${r.sets ? ` · ${setsText(r.sets)}` : ""}`, ownGames()[r.ref] ? h("span", {},
          r.a !== null && (r.label || !plainNames(r.a, r.b)) && h("button", { onclick: () => ownAction(r, "hide", "hideAsk", "hidden") }, t("hide")), " ",
          h("button", { onclick: () => ownAction(r, "remove", "removeAsk", "removed") }, t("remove"))) : reportButton(c, r))))),
    );
  } catch { if (mine === seq) list.replaceChildren(h("p", { class: "soft" }, t("loadFail"))); }
}

// ---------- what is wrong or missing
const HALL_SPORTS = ["basketball", "volleyball", "futsal", "floorball", "badminton", "handball"].map(sportIdx);
const sportPicker = (chosen) => h("div", { class: "row" }, SPORTS.map((_, i) => h("button", { type: "button", class: "chip pick", "aria-pressed": String(chosen.has(i)), onclick: (e) => { chosen.has(i) ? chosen.delete(i) : chosen.add(i); e.currentTarget.setAttribute("aria-pressed", String(chosen.has(i))); } }, sportName(i))));
function startAim() { $("aim").hidden = false; }
// The place under the cross, or null while the map is too far out to be exact.
function aimed() {
  if (!map || map.getZoom() < 15) return null;
  const a = $("aim").getBoundingClientRect(), p = map.unproject([a.left + a.width / 2, a.top + a.height / 2]);
  return { lat: p.lat, lon: p.lng };
}
async function send(e, code, body, back) {
  e.preventDefault();
  const b = e.currentTarget.querySelector(".main"); b.disabled = true;
  try { await post(code, "suggest", { id: uuid(), ...body }); toast(t("thanks")); go(back); }
  catch (x) { b.disabled = false; toast(t(["slow_down", "busy"].includes(x.code) ? "slow" : "sendFail")); }
}
const noteField = () => h("textarea", { id: "no", maxlength: 200, rows: 2 });

function addPage() {
  const chosen = new Set(), name = h("input", { id: "cn", maxlength: 60, autocomplete: "off" }), note = noteField();
  let hall = false;
  const picker = h("div", {}, sportPicker(chosen)), nameLabel = h("label", { for: "cn" }, `${t("name")} (${t("optional")})`);
  const type = (isHall, label) => h("button", { type: "button", class: "chip pick", "aria-pressed": String(isHall === hall), onclick: (e) => {
    if (hall === isHall) return;
    hall = isHall;
    for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    // A starting point: whatever was chosen by hand stays.
    if (hall && !chosen.size) for (const i of HALL_SPORTS) chosen.add(i);
    picker.replaceChildren(sportPicker(chosen));
    nameLabel.textContent = hall ? t("hallName") : `${t("name")} (${t("optional")})`;
  } }, label);
  show(head(t("addTitle"), t("aim"), () => go("/")), h("form", { onsubmit: (e) => {
    e.preventDefault();
    const at = aimed();
    if (!at) return toast(t("zoom"));
    if (!chosen.size) return toast(t("pick"));
    if (hall && !name.value.trim()) return toast(t("needName"));
    const close = neighbours(courts, ["", at.lat, at.lon, [...chosen], "", "", hall ? HALL : 0]);
    if (close.length && !confirm(t("nearDup")(close.slice(0, 4).map(title).join("\n")))) return;
    send(e, null, { kind: "add", hall, ...at, sports: [...chosen], name: name.value.trim(), note: note.value.trim() }, "/");
  } }, h("label", {}, t("type")), h("div", { class: "row" }, type(false, t("typeOut")), type(true, t("typeHall"))), h("label", {}, t("allSports")), picker, nameLabel, name, h("label", { for: "no" }, `${t("note")} (${t("optional")})`), note, h("p", { class: "small soft" }, t("noteHint")), h("button", { class: "main" }, t("send"))));
  $("panel").classList.add("low");
  startAim();
}

function wrongPage(c) {
  const back = `/v/${c[0]}`;
  const form = (kind) => {
    const chosen = new Set(c[3]), name = h("input", { id: "cn", maxlength: 60, value: c[4], autocomplete: "off" }), note = noteField();
    show(head(t(`k_${kind}`), kind === "place" ? t("aim") : title(c), () => { $("aim").hidden = true; wrongPage(c); }), h("form", { onsubmit: (e) => {
      e.preventDefault();
      const body = { kind, note: note.value.trim() };
      if (kind === "place") { const at = aimed(); if (!at) return toast(t("zoom")); Object.assign(body, at); }
      if (kind === "sport") { if (!chosen.size) return toast(t("pick")); body.sports = [...chosen]; }
      if (kind === "name") body.name = name.value.trim();
      if ((kind === "name" && !body.name) || (kind === "other" && !body.note)) return toast(t("fill"));
      send(e, c[0], body, back);
    } }, kind === "name" && [h("label", { for: "cn" }, t("name")), name], kind === "sport" && [h("label", {}, t("k_sport")), sportPicker(chosen)],
    h("label", { for: "no" }, kind === "other" ? t("note") : `${t("note")} (${t("optional")})`), note, h("p", { class: "small soft" }, t("noteHint")), h("button", { class: "main" }, t("send"))));
    if (kind === "place") { $("panel").classList.add("low"); startAim(); }
  };
  show(head(t("wrongTitle"), title(c), () => route()), h("div", { style: "display:grid;gap:8px;margin-top:16px" }, ["name", "sport", "place", "gone", "private", "other"].map((k) => h("button", { class: "second", onclick: () => form(k) }, t(`k_${k}`)))));
}

function signPage(c) {
  const url = `https://${SITE.host}/v/${c[0]}`, q = qrcode(0, "Q");
  q.addData(url); q.make();
  const svg = (n) => { const x = qrcode(0, "Q"); x.addData(n ? `${url}/${n}` : url); x.make(); return x.createSvgTag({ cellSize: 8, margin: 0, scalable: true }); };
  const L = T[SITE.signLanguage], films = !(flagsOf(c) & SCHOOL) && c[3].some((i) => canFilm(SPORTS[i][0])), says = (l) => l[films ? "signFilms" : "signScores"], box = h("div", { class: "a4qr" }), lines = h("div");
  box.innerHTML = q.createSvgTag({ cellSize: 8, margin: 0, scalable: true }); // library output, no user text
  lines.innerHTML = '<svg class="a4lines" viewBox="0 0 210 297" aria-hidden="true"><path d="M7 7H203V290H7ZM7 148.5H36M174 148.5H203M7 37a30 30 0 0 0 30-30M203 37a30 30 0 0 1-30-30M7 260a30 30 0 0 1 30 30M203 260a30 30 0 0 0-30 30"/></svg>';
  const name = c[4] || `${c[3].slice(0, 2).map((i) => SPORTS[i][SITE.signLanguage === "et" ? 1 : 2]).join(" / ")}, ${c[5]}`;
  // Nine small ones to a sheet: for a post or a door, cut out and laminated. The big one stays for a wall.
  const small = (n) => { const qr = h("div", { class: "s9qr" }); qr.innerHTML = svg(n); return h("div", { class: "s9" }, h("div", { class: "s9title" }, h("img", { src: "/icon.svg", alt: "" }), L.signTitle), qr, h("div", { class: "s9addr" }, `${SITE.host}/v/${c[0]}${n ? `/${n}` : ""}`), h("div", { class: name.length > 34 ? "s9name long" : "s9name" }, n ? `${name} · ${L.courtNo(n)}` : name), h("div", { class: "s9foot" }, says(L), h("br"), L.freeShort, h("br"), h("span", { lang: "en" }, says(en)))); };
  const size = (big) => { document.body.classList.toggle("bigsign", big); pick.forEach((b, i) => b.setAttribute("aria-pressed", String(!!i === big))); };
  // A hall with several courts: two signs for each, one for every post, with the court's number in the code.
  const sheets = h("div", { class: "s9sheets", lang: SITE.signLanguage }), many = h("select", { id: "many" }, Array.from({ length: 20 }, (_, i) => h("option", { value: i + 1 }, i ? t("courtsIn")(i + 1) : t("oneCourt"))));
  const fillSheets = () => { const k = +many.value, all = k > 1 ? Array.from({ length: k * 2 }, (_, i) => Math.floor(i / 2) + 1) : Array(9).fill(0); sheets.replaceChildren(...Array.from({ length: Math.ceil(all.length / 9) }, (_, p) => h("div", { class: "s9sheet" }, all.slice(p * 9, p * 9 + 9).map(small)))); };
  many.addEventListener("change", fillSheets); fillSheets();
  const pick = [h("button", { class: "chip pick", onclick: () => size(false) }, t("signSmall")), h("button", { class: "chip pick", onclick: () => size(true) }, t("signBig"))];
  sheet(h("div", { class: "sign" },
    h("div", { class: "noprint" }, h("button", { class: "link", onclick: () => go(`/v/${c[0]}`) }, `← ${t("back")}`), h("div", { class: "chips", style: "margin-top:10px" }, pick), h("div", { class: "manybox" }, many), h("button", { class: "main", onclick: () => print() }, t("print")), h("p", { class: "small soft" }, `${t("signPrint")} ${t("ask")}`)),
    h("div", { class: "a4wrap" }, h("div", { class: "a4", lang: SITE.signLanguage }, lines,
      h("div", { class: "a4title" }, h("img", { src: "/icon.svg", alt: "" }), L.signTitle), h("div", { class: "a4sub" }, says(L)), box,
      h("div", { class: "a4addr" }, `${SITE.host}/v/${c[0]}`), h("div", { class: name.length > 36 ? "a4name long" : "a4name" }, name),
      h("div", { class: "a4foot" }, L.free, h("br"), h("span", { lang: "en" }, says(en)), h("br"), SITE.contact))),
    sheets));
  size(false);
}

// ---------- playing: the match lives on this phone until it is saved
const gameKey = (code, g) => `game:${code}:${g.id}`;
const gamePath = (code, g) => `/v/${code}/m/${g.id.slice(0, 8)}`;
// Every unfinished game of this court on this phone, the newest first.
function loadGames(code) {
  const out = [];
  try {
    const old = localStorage.getItem(`game:${code}`); // until 29 December 2026 there was one per court
    if (old) { const g = JSON.parse(old); if (g?.id) localStorage.setItem(gameKey(code, g), old); localStorage.removeItem(`game:${code}`); }
    for (const k of Object.keys(localStorage)) if (k.startsWith(`game:${code}:`)) {
      const g = JSON.parse(localStorage.getItem(k));
      if (g?.id && Date.now() - g.t < 12 * 3600e3) out.push(g); else localStorage.removeItem(k);
    }
  } catch { /* private mode, or a broken entry */ }
  return out.sort((x, y) => y.t - x.t);
}
let lock;
// Sends the newest score of a live game, one request at a time.
let sending = false, again = null, inFlight = Promise.resolve();
// Takes the game off the map, after any score still on its way: that one would put it back.
async function endLive(c, g) {
  again = null;
  await inFlight;
  await postGame(c, g, "end", { id: g.id });
}
const wire = (g) => ({ id: g.id, sport: g.sport, a: g.a, b: g.b, sa: g.sa, sb: g.sb, ...(g.label ? { label: g.label } : {}), ...(cam?.g === g && onAir() ? { filmed: true } : {}), ...(g.bestOf ? { state: replay(g) } : g.per ? { state: playPeriods(g), clock: clockOf(g) } : {}) });
function clockOf(g) {
  const st = playPeriods(g), p = period(st);
  return { n: p.n, overtime: p.overtime, of: st.rules.periods, minutes: p.overtime ? st.rules.overtimeMinutes : st.rules.minutes, ms: Math.min(10_800_000, Math.round(played(g.clock, Date.now()))), up: countsUp(g.sport), runs: g.clock.since !== null };
}
// Clocks of games being watched go on by themselves between two answers.
const liveClock = (k) => { const e = h("span", { class: "liveclock" }); e.clock = { ...k, got: Date.now() }; tick(e); return e; };
function tick(e) { const k = e.clock, ms = k.runs ? k.ms + Date.now() - k.got : k.ms; e.textContent = `${t("periodName")(k.n, k.of, k.overtime)} ${face(ms, k.minutes, k.up)}${k.runs ? "" : " ⏸"}`; }
setInterval(() => document.querySelectorAll(".liveclock").forEach(tick), 1000);
const setsText = (sets) => (sets ?? []).map(([x, y]) => `${x}:${y}`).join("  ");
async function sendLive(c, g) {
  camScore(g);
  if (!g.live) return;
  if (sending) { again = [c, g]; return; }
  sending = true;
  const sent = postGame(c, g, "live", wire(g));
  inFlight = sent.catch(() => {});
  try {
    await sent;
  } catch (e) { if (g.live && e.code && e.code !== "slow_down") { g.live = false; mem.set(gameKey(c[0], g), JSON.stringify(g)); $("golive")?.setAttribute("aria-pressed", "false"); toast(t(e.code === "name" ? "badName" : "liveFail")); } }
  await new Promise((ok) => setTimeout(ok, 1200));
  sending = false;
  if (again) { const [x, y] = again; again = null; sendLive(x, y); }
}
let beat;
const awake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed: fine */ } };
document.addEventListener("visibilitychange", () => { if (!document.hidden && !/\/(m|silt)(\/|$)/.test(location.pathname)) { touched = Date.now(); tryAt = 0; } if (!document.hidden && /\/m(\/|$)/.test(location.pathname)) awake(); });

// How a sport is played: sets, periods or just counting. `value()`: { bestOf, to }, { per } or {}.
function formatFields(sport) {
  const format = h("select", { id: "fm" }), formatBox = h("div", {}, h("label", { for: "fm" }, t("format")), format);
  const to = h("select", { id: "to" }), toBox = h("div", {}, h("label", { for: "to" }, t("setTo")), to);
  const count = h("select", { id: "pn" }), minutes = h("input", { id: "pm", type: "number", inputmode: "numeric", min: 1, max: 90, required: true }), periodBox = h("div", { class: "two" }, h("div", {}, h("label", { for: "pn" }, t("periods")), count), h("div", {}, h("label", { for: "pm" }, t("minutes")), minutes));
  const fill = (box, list) => box.replaceChildren(...list.map(([v, label]) => h("option", { value: v }, label)));
  const showFormat = () => {
    const sets = hasRules(sport.value) && +format.value > 0, inPeriods = format.value === "p", choices = sets ? setPoints(sport.value) : [], before = +to.value;
    fill(to, choices.map((n) => [n, t("upTo")(n)]));
    if (choices.includes(before)) to.value = before;
    toBox.hidden = !choices.length;
    periodBox.hidden = !inPeriods; minutes.disabled = !inPeriods;
  };
  const showSport = () => {
    to.replaceChildren();
    fill(format, hasRules(sport.value) ? [[3, t("fmt3")], [1, t("fmt1")], [5, t("fmt5")], [0, t("fmtPlain")]] : hasPeriods(sport.value) ? [[0, t("fmtPlain")], ["p", t("fmtPeriods")]] : []);
    formatBox.hidden = !format.children.length;
    if (hasPeriods(sport.value)) { const own = periodRules(sport.value); fill(count, [1, 2, 3, 4].map((n) => [n, n])); count.value = own.periods; minutes.value = own.minutes; }
    showFormat();
  };
  format.addEventListener("change", showFormat); sport.addEventListener("change", showSport); showSport();
  return { fields: [formatBox, toBox, periodBox], value: () => (format.value === "p" ? { per: { periods: +count.value, minutes: Math.min(90, Math.max(1, Math.round(+minutes.value) || 1)) } } : hasRules(sport.value) && +format.value ? { bestOf: +format.value, ...(+to.value ? { to: +to.value } : {}) } : {}) };
}
// What a new game needs besides, to be kept by those rules.
const begun = (format) => ({ ...format, ...(format.per ? { points: "", clock: newClock(), clocks: [] } : format.bestOf ? { points: "" } : {}) });
function playPage(c) {
  const options = [...new Set([...c[3], ...SPORTS.keys()])];
  const sport = h("select", { id: "sp" }, options.map((i) => h("option", { value: SPORTS[i][0] }, sportName(i))));
  const a = h("input", { id: "na", maxlength: 20, placeholder: t("blue"), autocomplete: "off" }), b = h("input", { id: "nb", maxlength: 20, placeholder: t("red"), autocomplete: "off" }), live = h("input", { id: "lv", type: "checkbox" }), label = h("input", { id: "lb", maxlength: 20, placeholder: t("labelHint"), autocomplete: "off", value: spotName() });
  const rules = formatFields(sport);
  sheet(head(t("play"), [title(c), spotName()].filter(Boolean).join(" · "), () => go(at(c))),
    h("form", { onsubmit: (e) => { e.preventDefault(); const game = { id: uuid(), sport: sport.value, a: a.value.trim() || t("blue"), b: b.value.trim() || t("red"), sa: 0, sb: 0, t: Date.now(), live: live.checked, label: label.value.trim(), ...begun(rules.value()) }; mem.set(gameKey(c[0], game), JSON.stringify(game)); go(gamePath(c[0], game)); } },
      h("label", { for: "sp" }, t("sport")), sport, ...rules.fields, h("label", { for: "na" }, t("sideA")), a, h("label", { for: "nb" }, t("sideB")), b, h("p", { class: "small soft" }, t("nameHint")), h("label", { for: "lb" }, `${t("label")} (${t("optional")})`), label, ...(flagsOf(c) & SCHOOL ? [] : [h("label", { class: "check" }, live, h("span", {}, t("liveShow"))), h("p", { class: "small soft" }, t("liveHint"))]), h("button", { class: "main" }, t("start"))));
}
const uuid = () => crypto.randomUUID();
// From "Film the match" straight to the camera: the usual rules of the sport, and names only for those who want them.
function quickFilm(c) {
  let pick = c[3].find((i) => canFilm(SPORTS[i][0]));
  const where = at(c), label = spotName();
  const a = h("input", { id: "na", maxlength: 20, placeholder: t("blue"), "aria-label": t("sideA"), autocomplete: "off" }), b = h("input", { id: "nb", maxlength: 20, placeholder: t("red"), "aria-label": t("sideB"), autocomplete: "off" });
  const made = () => {
    const key = SPORTS[pick][0], to = hasRules(key) && setPoints(key)[0];
    const g = { id: uuid(), sport: key, a: a.value.trim() || t("blue"), b: b.value.trim() || t("red"), sa: 0, sb: 0, t: Date.now(), live: false, label, ...(hasRules(key) ? { bestOf: 3, points: "", ...(to ? { to } : {}) } : {}) };
    mem.set(gameKey(c[0], g), JSON.stringify(g)); history.replaceState(null, "", gamePath(c[0], g));
    return g;
  };
  const sports = c[3].filter((i) => canFilm(SPORTS[i][0])), chips = sports.map((i) => h("button", { class: "chip pick", type: "button", "aria-pressed": String(i === pick), onclick: () => { pick = i; chips.forEach((x, n) => x.setAttribute("aria-pressed", String(sports[n] === pick))); } }, sportName(i)));
  sheet(head(t("film"), [title(c), label].filter(Boolean).join(" · "), () => go(where)), sports.length > 1 && h("div", { class: "chips wrap" }, chips),
    h("div", { class: "two names" }, a, b),
    ...filmChoices(SITE.freeHalls?.includes(c[0]), (how) => { const g = made(); how(c, g); }),
    h("button", { class: "link", onclick: () => { toFilm = true; go(`${where}/m`); } }, t("filmSettings")));
}
// What is agreed to, and the ways to film. `run` gets what to do with the match.
function filmChoices(freeHere, run) {
  return [h("p", {}, h("b", {}, t("filmAgree"))),
    h("button", { class: "main", onclick: () => run((c, g) => { openCam(c, g, { auto: true }); scorePage(c, g); }) }, t("filmGo")),
    h("button", { class: "second wide", onclick: () => run((c, g) => { openCam(c, g, { other: true }); otherPhonePage(c, g); }) }, t("filmOther")),
    h("p", { class: "small soft" }, t(freeHere ? "filmFreeHall" : "filmFree"), " ", !freeHere && h("button", { class: "inlink", onclick: () => run((c, g) => { openCam(c, g); scorePage(c, g); }) }, `${t("wholeMatch")} ${SITE.matchPrice}`)),
    h("p", { class: "small soft" }, t("filmNote"), " ", h("a", { href: `${CAMERA}/c/pages/privacy#match-room`, target: "_blank", rel: "noopener" }, t("filmMore")))];
}
function scorePage(c, g) {
  const mayShow = !(flagsOf(c) & SCHOOL);
  if (!mayShow) g.live = false;
  awake();
  clearInterval(beat);
  beat = setInterval(() => { if (!/\/m(\/|$)/.test(location.pathname)) return clearInterval(beat); if (!document.hidden) sendLive(c, g); }, 60_000);
  if (resume && !cam) { const r = resume; resume = null; openCam(c, g, r); }
  if (g.paidRoom && !g.shut && !cam) openCam(c, g, { room: g.paidRoom });
  if (g.room && !cam) openCam(c, g, { other: true, room: g.room }); // the page was opened again while another phone films
  sendLive(c, g);
  const leave = () => { closeCam(); clearInterval(beat); lock?.release().catch(() => {}); go(g.cup ? `/t/${g.cup.ref}` : `/v/${c[0]}`); };
  const keep = () => { mem.set(gameKey(c[0], g), JSON.stringify(g)); sendLive(c, g); };
  const side = (k, name) => {
    const n = h("strong", {}, String(g[k])), values = tapValues(g.sport);
    const add = (d) => () => { g[k] = addPoint(g[k], d); n.textContent = g[k]; keep(); };
    return h("div", { class: `side ${k === "sa" ? "home" : "away"}` }, h("button", { class: "tap", onclick: add(1) }, h("span", {}, name), n),
      values.length > 1 && h("div", { class: "values" }, values.map((v) => h("button", { "aria-label": `${name}: +${v}`, onclick: add(v) }, `+${v}`))),
      h("button", { class: "minus", "aria-label": `${name}: ${t("minus")}`, onclick: add(-1) }, "−"));
  };
  // By the sport's rules: the taps are kept in order, so the last one can be taken back.
  const drawn = [], byRules = !!(g.bestOf || g.per);
  const look = () => {
    if (g.per) { const st = playPeriods(g), { sa, sb } = periodSummary(st); return { over: st.over, sa, sb, big: [String(sa), String(sb)], rows: st.periods.length > 1 ? st.periods : [], canEnd: !st.over }; }
    const st = replay(g), last = st.sets.at(-1), { sa, sb } = summary(st);
    return { over: !!st.matchWinner, sa, sb, big: shown(st), rows: ["tennis", "padel"].includes(g.sport) || st.matchWinner ? st.sets : st.sets.slice(0, -1), canEnd: !st.matchWinner && g.bestOf > 1 && last[0] !== last[1] };
  };
  const draw = () => {
    const v = look();
    g.sa = v.sa; g.sb = v.sb;
    drawn.forEach(([n, row], i) => { n.textContent = v.big[i]; n.classList.toggle("long", v.big[i].length > 2); row.replaceChildren(...v.rows.map((p) => h("i", { class: p[i] > p[1 - i] ? "won" : "" }, String(p[i])))); });
    endpart.hidden = !v.canEnd;
    if (g.per) drawClock();
    return v;
  };
  const mark = (m) => {
    if (g.per && m === "|") { g.clocks.push({ ms: played(g.clock, Date.now()), since: null }); g.clock = newClock(); rang = false; }
    g.points = g.per ? addMark(g, m) : addRally(g, m);
    const v = draw(); keep();
    if (v.over) endPage(c, g, leave);
  };
  const endpart = h("button", { class: "endset", onclick: () => mark("|") }, t(g.per ? "endPeriod" : "endSet"));
  const rally = (i, name) => {
    const n = h("strong", {}), row = h("div", { class: "setrow" }), values = g.per ? tapValues(g.sport) : [1];
    drawn[i] = [n, row];
    return h("div", { class: `side ${i ? "away" : "home"}` }, h("button", { class: "tap", onclick: () => mark(scoreMark(i, 1)) }, h("span", {}, name), n, row),
      values.length > 1 && h("div", { class: "values" }, values.map((x) => h("button", { "aria-label": `${name}: +${x}`, onclick: () => mark(scoreMark(i, x)) }, `+${x}`))), i === 1 && !g.per && endpart);
  };
  const undo = byRules && h("button", { "aria-label": t("undo"), title: t("undo"), onclick: () => { if (g.per && g.points.endsWith("|")) g.clock = g.clocks.pop() ?? newClock(); g.points = g.points.slice(0, -1); draw(); keep(); } }, "↩\uFE0E");
  // The clock: a tap starts and stops it. It runs on the time of day, so a dark screen loses nothing.
  let rang = g.per && isUp(played(g.clock, Date.now()), clockOf(g).minutes), sound;
  const clockName = h("small", {}), clockTime = h("b", {}), clock = g.per && h("button", { class: "clock", onclick: () => {
    sound ??= window.AudioContext && new AudioContext(); sound?.resume();
    g.clock = startStop(g.clock, Date.now()); drawClock(); keep();
  } }, clockName, clockTime);
  function drawClock() {
    const k = clockOf(g), text = face(k.ms, k.minutes, k.up);
    clockName.textContent = t("periodName")(k.n, k.of, k.overtime); clockTime.textContent = `${k.runs ? "" : "▶ "}${text}`;
    clock.setAttribute("aria-label", `${clockName.textContent} ${text}, ${t(k.runs ? "stopClock" : "startClock")}`);
    clock.classList.toggle("runs", k.runs); clock.classList.toggle("up", isUp(k.ms, k.minutes));
    if (!rang && k.runs && isUp(k.ms, k.minutes)) {
      rang = true;
      if (!k.up) { g.clock = { ms: k.minutes * 60_000, since: null }; keep(); setTimeout(drawClock); }
      navigator.vibrate?.([400, 150, 400]);
      if (sound) { const o = sound.createOscillator(), v = sound.createGain(); o.frequency.value = 660; v.gain.value = 0.4; o.connect(v).connect(sound.destination); o.start(); o.stop(sound.currentTime + 1.2); }
      toast(t("timeUp"));
    }
  }
  if (g.per) { const go = setInterval(() => (clock.isConnected ? drawClock() : clearInterval(go)), 250); }
  $("panel").hidden = true; $("full").hidden = false;
  $("full").replaceChildren(...[h("div", { class: g.per ? "sides timed" : "sides" }, ...(byRules ? [rally(0, g.a), g.per && h("div", { class: "strip" }, clock, endpart), rally(1, g.b)].filter(Boolean) : [side("sa", g.a), side("sb", g.b)])),
    mayShow && h("button", { id: "golive", "aria-pressed": String(!!g.live), onclick: (e) => {
      if (!g.live && !confirm(t("liveAsk"))) return;
      g.live = !g.live; mem.set(gameKey(c[0], g), JSON.stringify(g));
      e.currentTarget.setAttribute("aria-pressed", String(g.live)); e.currentTarget.lastChild.textContent = t(g.live ? "liveOn" : "liveShow");
      if (g.live) sendLive(c, g); else { endLive(c, g).then(() => toast(t("liveOff")), () => toast(t("slow"))); }
    } }, h("span", { class: "dot" }), h("span", {}, t(g.live ? "liveOn" : "liveShow"))),
    h("div", { class: "foot" }, h("button", { onclick: () => { if (confirm(t("quitAsk"))) { if (g.live) { g.live = false; endLive(c, g).catch(() => {}); } mem.set(gameKey(c[0], g), null); leave(); } } }, t("quit")), undo, mayShow && (filmOpen() || g.paidRoom) && canFilm(g.sport) && cam?.g !== g && h("button", { class: "camera", "aria-label": t("film"), title: t("film"), onclick: () => filmPage(c, g) }, cameraIcon()), h("button", { class: "done", onclick: () => endPage(c, g, leave) }, t("finish")))].filter(Boolean));
  if (byRules) draw();
  fitCam();
}
// No network, or the server is having a bad moment: try again for about a minute. The game's id keeps it from counting twice.
async function patiently(work, say) {
  for (const wait of [3, 7, 15, 30, 0]) {
    try { return await work(); } catch (e) { if (!wait || (e.status && e.status < 500)) throw e; }
    say();
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
}
function cameraIcon() {
  const e = h("span", { class: "icon" });
  e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16.5zM15 11l6-3.5v9L15 13z"/></svg>';
  return e;
}
// ---------- filming: EasySportStream's camera page in a frame, behind the scoring page
const filmOpen = () => SITE.film === true || !!mem.get("film"); // while it is being tried out: only for those who were given the code
let cam = null; // { c, g, box, bar, now, was }
function filmPage(c, g) {
  if (g.paidRoom) { g.shut = false; openCam(c, g, { room: g.paidRoom }); return scorePage(c, g); } // paid for: the same video, not a new one
  const back = () => scorePage(c, g);
  sheet(head(t("film"), null, back), ...filmChoices(SITE.freeHalls?.includes(c[0]), (how) => how(c, g)), h("button", { class: "second", onclick: back }, t("backToScore")));
}
// Another phone films: it scans this, and the score goes on coming from here.
function otherPhonePage(c, g) {
  const box = h("div", { class: "filmqr" }, h("p", { class: "soft" }, t("filmWait")));
  const draw = () => {
    if (!box.isConnected && box.drawn) return removeEventListener("cam", draw);
    if (cam?.g !== g) { removeEventListener("cam", draw); return box.isConnected && scorePage(c, g); }
    if (cam.now.other === "live") { removeEventListener("cam", draw); toast(t("filmOtherOn")); return scorePage(c, g); }
    if (!g.room || box.drawn) return;
    const q = qrcode(0, "M"); q.addData(`${location.origin}/f#${g.room}`); q.make();
    box.drawn = true; box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  };
  sheet(head(t("filmOtherTitle"), null, () => scorePage(c, g)), h("p", {}, t("filmOtherHow")), box, h("button", { class: "main", onclick: () => scorePage(c, g) }, t("backToScore")),
    h("p", { class: "small soft" }, t("filmOtherNote")));
  addEventListener("cam", draw); draw();
}
// skoor.ee/f#<room>: the phone that scanned it. It only films.
function cameraPage() {
  const room = location.hash.slice(1), again = () => cameraPage();
  if (!/^[a-z2-9]{12}\.[\w-]{10,300}\.[a-f0-9]{40}$/.test(room)) { toast(t("gone404")); return go("/"); }
  if (resume) { resume = null; $("full").hidden = true; awake(); return openCam(null, null, { room, done: again }); }
  sheet(head(t("film"), null, () => go("/")), h("p", {}, t("filmHere")), h("p", {}, h("b", {}, t("filmAgree"))),
    h("button", { class: "main", onclick: () => { $("full").hidden = true; awake(); openCam(null, null, { room, done: again, auto: true }); } }, t("filmGo")),
    h("p", { class: "small soft" }, t("filmNote"), " ", h("a", { href: `${CAMERA}/c/pages/privacy#match-room`, target: "_blank", rel: "noopener" }, t("filmMore"))));
}
const roomPage = (room) => { const i = room.indexOf("."); return `${CAMERA}/film/${room.slice(0, i)}#in=${encodeURIComponent(location.origin)}&pass=${encodeURIComponent(room.slice(i + 1))}`; };
// `other`: another phone films, this one only sends the score. `room`: one that exists already. `done`: what to show when the camera is closed.
function openCam(c, g, { other = false, room = null, done = null, ref = null, auto = false } = {}) {
  closeCam();
  const bar = h("div", { id: "cambar" });
  const box = h("div", { id: "cam" }, h("iframe", { src: room ? roomPage(room) : `${CAMERA}/c/pages/film-now`, allow: "camera; microphone; screen-wake-lock; autoplay", title: t("film") }));
  cam = { c, g, box, bar, other, done, ref, room, auto, now: { state: "loading" }, was: false };
  if (g) { g.room = other ? room : null; mem.set(gameKey(c[0], g), JSON.stringify(g)); }
  document.body.append(box, bar); document.body.classList.add("withbar"); if (other) box.classList.add("away"); else document.body.classList.add("filming");
  if (!g) document.body.classList.add("filmonly");
  sizes = new ResizeObserver(fitCam); sizes.observe(bar);
  drawCam();
}
// The picture stands between the bar and the buttons, whole: what is seen here is what the viewers get.
let sizes = null;
function fitCam() {
  if (!cam) return;
  const v = window.visualViewport, w = v?.width ?? innerWidth, high = v?.height ?? innerHeight;
  const foot = document.querySelector("#full:not([hidden]) .foot"), sideways = !cam.g && w > high && high < 500;
  document.body.classList.toggle("sideways", sideways);
  const top = sideways ? 0 : cam.bar.offsetHeight, bottom = foot ? foot.offsetHeight : 0;
  document.body.style.setProperty("--seen", `${high}px`);
  document.body.style.setProperty("--cam-top", `${top}px`);
  document.body.style.setProperty("--cam-high", `${Math.max(0, high - top - bottom)}px`);
}
// An iPhone being turned tells the new size late, and not always with an event: look again for a moment.
const fitSoon = () => { fitCam(); for (const ms of [100, 300, 700, 1500]) setTimeout(fitCam, ms); };
addEventListener("resize", fitSoon); window.visualViewport?.addEventListener("resize", fitSoon); matchMedia("(orientation: landscape)").addEventListener("change", fitSoon);
// Another phone films: its picture stands behind the score here, without sound (the phones are next to each other). It can be hidden, to spare mobile data.
const wantsPicture = () => mem.get("picture") !== "0";
function drawPicture() {
  const want = cam?.other && cam.now.other === "live" && cam.g?.room && wantsPicture();
  if (want && !cam.picture) {
    cam.picture = h("div", { id: "picture" }, h("iframe", { src: `${CAMERA}/w/${cam.g.room.split(".")[0]}#in=${encodeURIComponent(location.origin)}`, allow: "autoplay", title: t("filmOtherOn") }));
    cam.picture.append(cam.pictureNote = h("p", { class: "picnote", role: "status" }, t("pictureStarts")));
    cam.pictureAt = Date.now(); cam.pictureTries = (cam.pictureTries ?? 0) + 1;
    document.body.append(cam.picture);
  } else if (!want && cam?.picture) { cam.picture.remove(); cam.picture = null; }
  document.body.classList.toggle("filming", !!cam && (!cam.other || !!cam.picture));
  fitCam();
}
// It says every second how it is. One that stays away is opened again, a little later each time.
addEventListener("message", (e) => {
  if (!cam?.picture || e.origin !== CAMERA || e.data?.from !== "ess-picture" || e.source !== cam.picture.firstChild.contentWindow) return;
  const { state } = e.data;
  cam.picture.classList.toggle("tap", state === "tap");
  cam.pictureNote.hidden = state === "moving" || state === "tap";
  if (state === "moving") { cam.pictureAt = Date.now(); cam.pictureTries = 0; }
});
setInterval(() => {
  if (!cam?.picture) return;
  const away = Date.now() - cam.pictureAt;
  if (away > 4000 && !cam.picture.classList.contains("tap")) { cam.pictureNote.hidden = false; cam.pictureNote.textContent = t(away > 12000 || cam.pictureTries > 1 ? "pictureSlow" : "pictureStarts"); }
  if (away > 15000 * Math.min(4, cam.pictureTries || 1) && !cam.picture.classList.contains("tap")) { const tries = cam.pictureTries; cam.picture.remove(); cam.picture = null; cam.pictureTries = tries; drawPicture(); }
}, 1000);
const toCam = (what) => cam?.box.firstChild.contentWindow?.postMessage({ to: "ess-film", ...what }, CAMERA);
// Leaving the page keeps the link to another phone (`g.room`), so that the score goes on when the game is opened again.
function closeCam() {
  asking?.remove(); asking = null;
  if (!cam) return;
  const { c, g, box, bar, picture } = cam, live = onAir();
  toCam({ do: "stop" }); cam = null;
  if (live && g?.live) sendLive(c, g); // the map must not go on saying that it is filmed
  document.body.classList.remove("filming", "withbar", "filmonly", "sideways"); bar.remove(); picture?.remove(); sizes?.disconnect(); box.hidden = true;
  setTimeout(() => box.remove(), 800); // time to say goodbye, so that the viewers are told at once
}
const onAir = () => !!cam && (cam.now.state === "live" || cam.now.other === "live");
function camScore(g) {
  if (!g || cam?.g !== g) return;
  const k = g.per ? clockOf(g) : null;
  toCam({ do: "score", score: board(g, k && { ...k, name: t("periodName")(k.n, k.of, k.overtime) }) });
}
addEventListener("message", (e) => {
  if (!cam || e.origin !== CAMERA || e.source !== cam.box.firstChild.contentWindow || e.data?.from !== "ess-film") return;
  if (e.data.pay) return paidAnswer(e.data.pay);
  const { g, c } = cam, before = cam.now.state, was = onAir(), m = e.data;
  if (m.state === "hello") return toCam({ do: "open", agreed: true, home: g.a, away: g.b, court: c[0], code: mem.get("film") ?? undefined });
  if (m.state === "refused") { closeCam(); return alert(filmSays(m)); }
  cam.now = m;
  if (m.state !== before) {
    if (m.state === "live") cam.was = true;
    if (m.state === "ready" || m.state === "live") camScore(g);
    if (m.state === "ready" && cam.auto) { cam.auto = false; toCam({ do: "start" }); } // the button that was pressed said so
  }
  // What was paid for stays with the game: a reload or a closed camera loses nothing.
  const bought = m.paid || m.passUsed ? m.room : g?.paidRoom; // also when its time is over: two more hours go to the same video
  if (g && !cam.other && (g.paidRoom ?? null) !== (bought ?? null)) { g.paidRoom = bought; mem.set(gameKey(c[0], g), JSON.stringify(g)); }
  if (g && cam.other && m.room && g.room !== m.room) { g.room = m.room; mem.set(gameKey(c[0], g), JSON.stringify(g)); }
  if (onAir() !== was && g?.live) sendLive(c, g);
  if (g && cam.other && ["bad_link", "closed", "replaced"].includes(m.code)) { forget(); return toast(t("filmSays").room_over); } // the room is over after a day
  dispatchEvent(new Event("cam"));
  drawPicture(); drawCam();
});
function forget() { const { c, g } = cam; g.room = null; mem.set(gameKey(c[0], g), JSON.stringify(g)); closeCam(); }
// ---------- one whole match for one payment
// Leaving for the bank's page closes the camera, so what is needed to come back is kept here meanwhile.
const mayBuy = (m) => filmOpen() && !!m.room && ["ready", "live"].includes(m.state) && (!m.paid || paidLeft(m) <= 1800);
// Seconds of paid time left; a phone that is not filming hears of it about once a minute.
const paidLeft = (m) => (m.left != null ? m.left : m.passEnds ? Math.max(0, Math.round((m.passEnds - Date.now()) / 1000)) : Infinity);
const isMore = (m) => m.paid || m.passUsed;
const mmss = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}` : String(Math.floor(s / 60))) + `:${String(s % 60).padStart(2, "0")}`;
function buyPage() {
  const { c, g, now, other } = cam, room = now.room, own = !other && now.state === "live", more = isMore(now), name = t(more ? "twoMore" : "wholeMatch");
  const back = () => { asking?.remove(); asking = null; };
  const go = h("button", { class: "main", onclick: () => {
    go.disabled = true; go.textContent = t("buyGoing");
    mem.set("paying", JSON.stringify({ room, path: g ? gamePath(c[0], g) : "/f", other, at: Date.now() }));
    toCam({ do: "pay", code: mem.get("film") ?? undefined, lang });
  } }, `${t("buyPay")} ${SITE.matchPrice}`);
  asking?.remove();
  asking = h("div", { class: "sheet asking", role: "dialog", "aria-modal": "true", "aria-label": name }, h("div", {}, head(`${name} ${SITE.matchPrice}`, null, back),
    h("ul", { class: "buylist" }, t(more ? "moreList" : "buyList").map((x) => h("li", {}, x))), own && h("p", { class: "soft" }, t("buyStops")), !SITE.film && h("p", { class: "note" }, t("buyTest")), go,
    h("p", { class: "small soft" }, t("buyAgree"), " ", h("a", { href: `${CAMERA}/c/pages/terms#match-room`, target: "_blank", rel: "noopener" }, t("buyTerms")), ". ", t("buySeller")(SITE.operator, SITE.contact))));
  asking.go = go;
  document.body.append(asking);
}
let asking = null;
// The camera page's answer about paying: where to pay, or how a payment went.
function paidAnswer(a) {
  if (a.payment_link) {
    const p = JSON.parse(mem.get("paying") ?? "null");
    if (!p || !/^https:\/\//.test(a.payment_link)) return;
    mem.set("paying", JSON.stringify({ ...p, ref: a.payment_reference }));
    location.href = a.payment_link;
    return;
  }
  if (cam?.ref) return dispatchEvent(new CustomEvent("paid", { detail: a }));
  if (asking) { asking.go.disabled = false; asking.go.textContent = `${t("buyPay")} ${SITE.matchPrice}`; }
  toast(t(a.error === "already_paid" ? "buyAlready" : a.error === "room_old" ? "buyOld" : "buyFail"));
}
// skoor.ee/makse: back from the bank. The bank is asked how it went; then the game goes on where it was.
function paidPage() {
  let p = null;
  try { p = JSON.parse(mem.get("paying")); } catch { /* nothing kept */ }
  if (!p?.room || !p.ref || Date.now() - p.at > 24 * 3600e3) return go("/");
  const text = h("p", { role: "status" }, t("buyChecking")), again = h("button", { class: "main", hidden: true }, t("backToScore"));
  const on = (ok) => { mem.set("paying", null); removeEventListener("paid", heard); clearInterval(asks); closeCam(); if (ok) toast(t("buyDone")); resume = { room: p.room, other: p.other }; history.replaceState(null, "", p.path + (p.path === "/f" ? `#${p.room}` : "")); route(); };
  let tries = 0;
  const ask = () => { if (cam?.now.state === "ready" || cam?.now.state === "live") { tries += 1; toCam({ do: "pay", ref: p.ref, code: mem.get("film") ?? undefined }); } };
  const heard = ({ detail: a }) => {
    if (a.state === "settled") return on(true);
    if (a.state === "failed") { clearInterval(asks); text.textContent = t("buyNot"); again.hidden = false; }
    else if (tries >= 12) { clearInterval(asks); text.textContent = t("buyLate"); again.hidden = false; }
  };
  again.addEventListener("click", () => on(false));
  sheet(head(t("wholeMatch")), text, again);
  openCam(null, null, { other: true, room: p.room, ref: p.ref });
  cam.bar.hidden = true; document.body.classList.remove("withbar");
  addEventListener("paid", heard);
  const asks = setInterval(ask, 3000);
  setTimeout(() => { if (!tries && cam?.ref) { text.textContent = t("buyLate"); again.hidden = false; } }, 30000);
}
let resume = null; // the camera to open again once, after paying
// What the camera page says, in the language of this one.
const filmSays = (m) => t("filmSays")[m.code] ?? (m.text || t("filmSays").offline);
const spent = (m) => ["free_over", "guest_used", "guest_full"].includes(m.code);
function drawCam() {
  if (!cam) return;
  const m = cam.now, live = m.state === "live", key = JSON.stringify([m.state, m.code, m.left, m.viewers, m.link, m.idle, m.other, m.score, m.paid, m.passUsed, m.hall, m.paid && mayBuy(m), cam.why, wantsPicture(), lang]);
  if (key === cam.drawn) return;
  cam.drawn = key;
  const button = (label, on, cls = "") => h("button", { class: cls, onclick: on }, label);
  const share = m.link && button(t("share"), () => shareVideo(m.link)), off = button("✕", () => { if (cam.other) { if (confirm(t("filmOtherStop"))) { const { c, g } = cam; forget(); scorePage(c, g); } return; } if (!live || confirm(t(cam.g ? "filmStopAsk" : "filmStopJust"))) { const { c, g, done } = cam; closeCam(); if (g?.paidRoom) { g.shut = true; mem.set(gameKey(c[0], g), JSON.stringify(g)); scorePage(c, g); } done?.(); } });
  off.setAttribute("aria-label", t("filmStop"));
  const turn = button("⟲", () => toCam({ do: "flip" }), "turn"); turn.setAttribute("aria-label", t("filmTurn"));
  const buy = mayBuy(m) && button(`${t(isMore(m) ? "twoMore" : "wholeMatch")} ${SITE.matchPrice}`, buyPage, "go");
  const counted = t("watching")(m.viewers ?? 0);
  const row = cam.other ? [m.other === "live" ? h("b", { class: "onair" }, "● VIDEO") : null, h("span", { class: "camtext" }, m.other === "live" ? counted : t("filmOtherWait")), m.other === "live" ? button(t(wantsPicture() ? "pictureOff" : "pictureOn"), () => { mem.set("picture", wantsPicture() ? "0" : null); drawPicture(); drawCam(); }) : button("QR", () => otherPhonePage(cam.c, cam.g)), share, off]
    : live ? [h("b", { class: "onair" }, `● ${t("onAir")}`), h("span", { class: "camtext" }, m.left != null && h("button", { class: `time${m.left <= 60 ? " soon" : ""}`, "aria-expanded": String(!!cam.why), onclick: () => { cam.why = !m.paid && !cam.why; drawCam(); } }, m.paid ? mmss(m.left) : t("freeLeft")(mmss(m.left)), !m.paid && h("i", { "aria-hidden": "true" }, "?")), h("span", {}, counted)), share, turn, off]
    : m.state === "ready" ? [button(cam.was ? t("filmAgain") : t("filmStart"), () => toCam({ do: "start" }), "go"), share, off]
      : [h("span", { class: "camtext" }, t("filmWait")), off];
  const s = !cam.g && m.score; // the phone that only films sees the score too
  const longer = [h("b", {}, t("longerTitle")), h("span", {}, t("longer")), buy, button(t("close"), () => { cam.why = false; drawCam(); })];
  const say = m.idle != null ? [t("filmIdle")(mmss(m.idle)), button(t("filmKeep"), () => toCam({ do: "keep" }), "go")]
    : live && m.paid && buy ? [t("passSoon"), buy] : live && cam.why && !m.paid ? longer : !live && spent(m) ? [m.passUsed ? t("passOver") : filmSays(m), buy]
      : m.state === "ready" && !cam.other && !cam.was ? (m.paid ? [t(m.hall ? "passHall" : "passReady"), buy] : m.passUsed ? [t("passOver"), buy] : buy && [t("freeOr"), buy])
      : cam.other && buy && (m.other === "live" || cam.why || isMore(m)) ? [t(m.passUsed ? "passOver" : m.paid ? "passSoon" : "scorerBuys"), buy]
      : !live && t("filmSays")[m.code] ? [filmSays(m)] : null;
  cam.bar.replaceChildren(h("div", { class: "camrow" }, ...row.filter(Boolean)), ...(say ? [h("div", { class: "camsay", role: "status" }, ...say)] : []), ...(s ? [h("div", { class: "camscore" }, h("span", {}, s.home), h("b", {}, `${s.hs}:${s.as}`), h("span", {}, s.away), s.line && h("small", {}, s.line))] : []));
}
async function shareVideo(url, title = t("shareTitle")) {
  try { if (navigator.share) return await navigator.share({ title, url }); await navigator.clipboard.writeText(url); toast(t("copied")); } catch (e) { if (e.name !== "AbortError") prompt(t("share"), url); }
}
function endPage(c, g, leave) {
  const a = h("input", { id: "na", maxlength: 20, value: g.a, disabled: !!g.cup }), b = h("input", { id: "nb", maxlength: 20, value: g.b, disabled: !!g.cup });
  const save = h("button", { class: "main", onclick: async () => {
    g.a = a.value.trim(); g.b = b.value.trim(); mem.set(gameKey(c[0], g), JSON.stringify(g)); save.disabled = true; again = null;
    try {
      await inFlight;
      const { ref } = await patiently(() => postGame(c, g, "result", wire(g)), () => toast(t("retrying")));
      if (ref) setOwn(ref, g.id);
      justSaved.set(c[0], Date.now());
      g.live = false;
      mem.set(gameKey(c[0], g), null);
      const s = activity.get(c[0]) ?? { matches: 0 }; activity.set(c[0], { ...s, matches: s.matches + 1 }); refresh();
      mem.set("mine", JSON.stringify([...new Set([...myCourts(), c[0]])])); drawTop();
      const now = level(s.matches + 1).n;
      toast(now > level(s.matches).n ? `⭐ ${t("saved")}. ${t("levels")[now]}!` : t("saved")); leave();
    } catch (e) { save.disabled = false; toast(t(e.code === "name" ? "badName" : ["slow_down", "busy"].includes(e.code) ? "slow" : "saveFail")); }
  } }, t("save"));
  sheet(h("h1", {}, t("saveAsk")), h("p", { style: "font-size:64px;font-weight:800;margin:10px 0;text-align:center;font-variant-numeric:tabular-nums" }, `${g.sa} : ${g.sb}`), (g.bestOf || g.per) && h("p", { class: "soft", style: "text-align:center;font-size:19px" }, setsText((g.per ? periodSummary(playPeriods(g)) : summary(replay(g))).sets)), h("label", { for: "na" }, t("sideA")), a, h("label", { for: "nb" }, t("sideB")), b, !g.cup && h("p", { class: "small soft" }, t("nameHint")), save, h("button", { class: "second", style: "width:100%", onclick: () => scorePage(c, g) }, t("back")));
}

// ---------- tournaments: skoor.ee/t/<ref>. The links for the organiser and the scorers carry a key after #, which never reaches the server's logs.
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Tallinn" }).format(Date.now());
const showDay = (d) => d.split("-").map(Number).reverse().join(".");
const cupKey = (ref) => mem.get(`cup:${ref}`);
const cupLink = (ref, key) => `${location.origin}/t/${ref}${key ? `#${key}` : ""}`;
const cupSays = (e) => toast(t("cupSays")[e.code] ?? t(["slow_down", "busy"].includes(e.code) ? "slow" : "sendFail"));
async function getCup(ref, key) {
  const r = await fetch(`/api/cup/${ref}`, { cache: "no-store", headers: key ? { "x-key": key } : {} });
  if (!r.ok) throw Object.assign(new Error("cup"), { status: r.status });
  return r.json();
}
// A new one, or `old`: the same form, for what may still be changed.
function cupForm(c, old = null) {
  const id = uuid(), back = () => (old ? cupPage(old.ref) : go(`/v/${c[0]}`)), field = (label, e, ...more) => [h("label", { for: e.id }, label), e, ...more];
  const sport = h("select", { id: "sp" }, [...new Set([...c[3], ...SPORTS.keys()])].map((i) => h("option", { value: SPORTS[i][0] }, sportName(i)))), rules = old ? null : formatFields(sport);
  const name = h("input", { id: "cn", maxlength: 40, required: true, autocomplete: "off", value: old?.name ?? "" }), teams = h("textarea", { id: "tm", rows: 8, required: true });
  const day = h("input", { id: "dy", type: "date", required: true, value: old?.day ?? today() }), start = h("input", { id: "st", type: "time", required: true, value: old ? clockTime(old.start) : "10:00" });
  const minutes = h("input", { id: "mi", type: "number", inputmode: "numeric", min: MINUTES[0], max: MINUTES[1], required: true, value: old?.minutes ?? 30 }), fields = h("select", { id: "fi" }, Array.from({ length: FIELDS[1] }, (_, i) => h("option", { value: i + 1 }, i + 1)));
  const sum = h("p", { class: "note", role: "status" }), make = h("button", { class: "main" }, t(old ? "cupSave" : "cupGo"));
  teams.value = old?.teams.join("\n") ?? "";
  const names = () => teams.value.split("\n").map((x) => x.trim()).filter(Boolean), at = () => { const [x, y] = start.value.split(":").map(Number); return x * 60 + y; };
  const draw = () => {
    const n = names().length, fits = old ? n === old.teams.length : n >= TEAMS[0] && n <= TEAMS[1], games = fits && (old?.games ?? schedule(n, +fields.value)), ready = fits && start.value && +minutes.value;
    sum.textContent = !fits ? (old ? t("cupSays").teams_same(old.teams.length) : t("cupSays").teams) : ready ? t("cupSum")(n, games.length, clockTime(endOf(games, at(), +minutes.value))) : "";
    sum.hidden = !sum.textContent;
  };
  const form = h("form", { oninput: draw, onsubmit: async (e) => {
    e.preventDefault(); make.disabled = true;
    const body = { name: name.value, teams: names(), day: day.value, start: at(), minutes: +minutes.value };
    try {
      if (old) await postTo(`cup/${old.ref}/edit`, { ...body, key: cupKey(old.ref) });
      else { const { ref } = await post(c[0], "cup", { id, ...body, sport: sport.value, fields: +fields.value, format: rules.value() }); mem.set(`cup:${ref}`, id); return go(`/t/${ref}`); }
      back();
    } catch (x) { make.disabled = false; cupSays(x); }
  } }, ...field(t("cupName"), name), ...(old ? [] : [...field(t("sport"), sport), ...rules.fields]), ...field(t("cupTeams"), teams, h("p", { class: "small soft" }, t("cupTeamsHint"))),
    h("div", { class: "two" }, h("div", {}, field(t("cupDay"), day)), h("div", {}, field(t("cupStart"), start))), h("div", { class: "two" }, h("div", {}, field(t("cupMinutes"), minutes)), !old && h("div", {}, field(t("cupFields"), fields))),
    sum, h("p", { class: "small soft" }, t("cupPublic")), make);
  sheet(head(t(old ? "cupEdit" : "cupMake"), title(c), back), form);
  draw();
}
async function cupPage(ref) {
  const mine = ++seq, box = h("div", {}, h("p", { class: "soft" }, "…")), sent = location.hash.slice(1);
  sheet(box);
  let cup, seen;
  const load = async () => {
    seen = playedSeen;
    const kept = cupKey(ref);
    let x = await getCup(ref, kept || sent);
    // A link for a scorer, opened on the organiser's phone, must not take the organiser's key away.
    if (sent && sent !== kept) { const y = kept && x.role === "organiser" ? null : await getCup(ref, sent); if (y?.role) { mem.set(`cup:${ref}`, sent); x = y; } }
    if (mine !== seq) return;
    if (sent && location.hash) history.replaceState(null, "", `/t/${ref}`); // so that the address, when copied, does not give the key away
    cup = x; draw();
  };
  const again = () => load().catch(() => {});
  const onLive = () => { if (mine !== seq) return removeEventListener("live", onLive); if (cup && playedSeen !== seen) again(); else if (cup) draw(); };
  const draw = () => {
    const c = byCode.get(aliases[cup.court] ?? cup.court), back = () => go(c ? `/v/${c[0]}` : "/"), key = cupKey(ref), many = Math.max(...cup.games.map((g) => g[3])) > 0;
    const team = (i) => cup.teams[i] ?? t("cupTeam")(i + 1), over = new Map(cup.results.map((r) => [r.n, r])), live = new Map(liveGames.filter((g) => g.cup?.startsWith(`${ref}/`)).map((g) => [+g.cup.split("/")[1], g]));
    for (const n of over.keys()) live.delete(n);
    const scores = { ...Object.fromEntries([...over].map(([n, r]) => [n, r.score])), ...Object.fromEntries([...live].map(([n, g]) => [n, cupScore(cup.format, g, false)])) }, playing = new Set([...live.keys()].flatMap((n) => cup.games[n].slice(0, 2)));
    const begin = (n) => {
      const [a, b, , f] = cup.games[n], g = { id: uuid(), sport: cup.sport, a: team(a), b: team(b), sa: 0, sb: 0, t: Date.now(), live: true, label: many ? t("courtNo")(f + 1) : "", ...begun(cup.format), cup: { ref, n, key } };
      mem.set(gameKey(c[0], g), JSON.stringify(g)); go(gamePath(c[0], g));
    };
    const unfinished = cup.role && c ? loadGames(c[0]).filter((g) => g.cup?.ref === ref) : [];
    const row = ([a, b, turn, f], n) => {
      const r = over.get(n), g = live.get(n), s = scores[n], here = unfinished.find((x) => x.cup.n === n);
      return h("li", { class: g ? "on" : "" }, h("div", { class: "meta" }, h("span", {}, g && h("span", { class: "dot" }), ` ${startOf(cup, turn)}${many ? ` · ${t("courtNo")(f + 1)}` : ""}${r?.sets ? ` · ${setsText(r.sets)}` : ""}`),
        cup.role && c && h("span", {}, !r && h("button", { onclick: () => (here ? go(gamePath(c[0], here)) : (!g || confirm(t("cupTaken"))) && begin(n)) }, t(here ? "cupGoOn" : "cupKeep")), " ", h("button", { onclick: () => scoreForm(n) }, t(r ? "cupFix" : "cupType")))),
        h("div", { class: "line" }, h("span", { class: r && s[0] > s[1] ? "win" : "" }, team(a)), h("b", {}, s ? s.join(" : ") : "–"), h("span", { class: r && s[1] > s[0] ? "win" : "" }, team(b))));
    };
    const scoreForm = (n) => {
      const [a, b] = cup.games[n], r = over.get(n), num = (i) => h("input", { id: `s${i}`, type: "number", inputmode: "numeric", min: 0, max: 300, required: true, value: r ? r.score[i] : "" }), x = num(0), y = num(1);
      const send = async (sa, sb) => { try { await postTo(`cup/${ref}/score`, { key, n, sa, sb }); cupPage(ref); } catch (e) { cupSays(e); } };
      seq += 1; // the page under it stands still meanwhile
      sheet(head(t("cupType"), `${team(a)} – ${team(b)}`, () => cupPage(ref)), h("form", { onsubmit: (e) => { e.preventDefault(); send(+x.value, +y.value); } }, h("div", { class: "two" }, h("div", {}, h("label", { for: "s0" }, team(a)), x), h("div", {}, h("label", { for: "s1" }, team(b)), y)),
        cup.format.bestOf > 1 && h("p", { class: "small soft" }, t("cupSets")), h("button", { class: "main" }, t("save"))), r && h("button", { class: "second wide", onclick: () => confirm(t("cupClearAsk")) && send(null, null) }, t("cupClear")));
    };
    const rows = table(cup.teams.length, cup.games, scores, cup.sport), name = cup.name ?? t("anon");
    document.title = `${name} · ${SITE.name}`;
    box.replaceChildren(...[
      head(name, [c && title(c), sportName(sportIdx(cup.sport)), showDay(cup.day)].filter(Boolean).join(" · "), back),
      cup.hidden && h("p", { class: "note" }, t("cupHidden")),
      h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "second", onclick: () => shareVideo(cupLink(ref), name) }, t("share")), c && h("button", { class: "second", onclick: back }, t("cupCourt"))),
      cup.role === "organiser" && organiser(c),
      cup.role === "scorer" && h("p", { class: "note" }, t("cupScorer")),
      h("div", { "aria-live": "polite" }, [...live.values()].map((g) => c && liveBox(c, g))),
      h("h2", {}, t("cupTable")),
      h("table", { class: "cup" }, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, t("cupTeamHead")), ...t("cupHeads").map(([short, long]) => h("th", {}, h("abbr", { title: long }, short))))),
        h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, String(r.place)), h("td", {}, team(r.team), playing.has(r.team) && [" ", h("span", { class: "dot", role: "img", "aria-label": t("liveNow") })]), ...[r.played, `${r.won}-${r.drawn}-${r.lost}`, `${r.plus}:${r.minus}`, r.points].map((x) => h("td", {}, String(x))))))),
      h("p", { class: "small soft" }, t("cupOrder")(winPoints(cup.sport), !hasRules(cup.sport)), live.size > 0 && ` ${t("cupLive")}`),
      h("h2", {}, t("cupGames")), h("ul", { class: "res" }, cup.games.map(row)),
      cup.name !== null && !cup.role && c && h("button", { class: "link", onclick: async () => { if (!confirm(t("cupReportAsk"))) return; try { await post(c[0], "report", { ref }); toast(t("reported")); } catch { toast(t("slow")); } } }, t("report")),
    ].filter(Boolean));
  };
  // Only on the organiser's phone: the two links, changing and deleting.
  const organiser = (c) => {
    const scorers = cupLink(ref, cup.scorer), qr = h("div", { class: "filmqr" }), q = qrcode(0, "M"); q.addData(scorers); q.make(); qr.innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
    return h("details", { class: "organiser", open: opened, ontoggle: (e) => { opened = e.currentTarget.open; } }, h("summary", {}, t("cupOrganiser")),
      h("p", {}, t("cupScorers")), qr, h("button", { class: "second wide", onclick: () => shareVideo(scorers, t("cupScorersLink")) }, t("cupScorersLink")),
      h("p", {}, t("cupMine")), h("button", { class: "second wide", onclick: () => shareVideo(cupLink(ref, cupKey(ref)), t("cupMineLink")) }, t("cupMineLink")),
      h("div", { class: "row", style: "margin-top:12px" }, c && h("button", { class: "second", onclick: () => { seq += 1; cupForm(c, cup); } }, t("cupEdit")),
        h("button", { class: "second", onclick: async () => { if (!confirm(t("cupRemoveAsk"))) return; try { await postTo(`cup/${ref}/remove`, { key: cupKey(ref) }); mem.set(`cup:${ref}`, null); toast(t("cupRemoved")); go(c ? `/v/${c[0]}` : "/"); } catch (e) { cupSays(e); } } }, t("cupRemove"))));
  };
  let opened = false;
  addEventListener("live", onLive);
  try { await load(); } catch (e) { if (mine === seq) box.replaceChildren(head(t(e.status === 404 ? "cupNone" : "loadFail"), null, () => go("/")), h("button", { class: "main", onclick: () => route() }, t("cupAgain"))); }
}

function infoPage() {
  sheet(head(SITE.name, null, () => go("/")), ...t("about").map(([a, b]) => h("section", {}, h("h2", {}, a), h("p", {}, b.replace(/\{(\w+)\}/g, (_, k) => SITE[k])))), h("p", {}, h("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener" }, "OpenStreetMap"), " · ", h("a", { href: SITE.source, target: "_blank", rel: "noopener" }, t("source"))));
}

addEventListener("popstate", () => { closeCam(); route(); });
let filmingIsOn = false;
{ // skoor.ee/?film=<code> opens filming on this phone while it is being tried out
  const q = new URLSearchParams(location.search), code = q.get("film");
  if (code && code !== "0") filmingIsOn = true;
  if (code) { mem.set("film", code === "0" ? null : code.slice(0, 40)); q.delete("film"); history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : "") + location.hash); }
}
const [list, register] = await Promise.all([fetch("/courts.json").then((r) => r.json()),
  // Not every copy of the site has it: then the answer is the page itself, not JSON.
  fetch("/register.json").then((r) => (r.ok && /json/.test(r.headers.get("content-type")) ? r.json() : null)).catch(() => null)]);
const everything = allCourts(list.courts, register);
courts = everything.courts; aliases = everything.aliases; hasRegister = !!register; byCode = new Map(courts.map((c) => [c[0], c]));
favs = readFavs();
addEventListener("keydown", (e) => { if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && $("full").hidden) { e.preventDefault(); go("/otsi"); } });
drawTop(); startMap(); route();
if (filmingIsOn) { if (location.pathname === "/") show(head(t("filmOn"), null, () => go("/")), h("ol", {}, t("filmSteps").map((x) => h("li", {}, x)))); else toast(t("filmOn")); }
pollActive();
if (!filmingIsOn) offerHere();
