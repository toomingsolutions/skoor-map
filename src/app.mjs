import * as maplibre from "/vendor/maplibre-gl.mjs";
import qrcode from "qrcode-generator";
import en from "./i18n/en.mjs";
import et from "./i18n/et.mjs";
import { HALL, SCHOOL, flagsOf, withRegister } from "./flags.mjs";
import { plainNames } from "./names.mjs";
import { pace } from "./pace.mjs";
import { addRally, hasRules, replay, setPoints, shown, summary, tapValues } from "./rules.mjs";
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

let hasRegister = false, courts = [], byCode = new Map(), activity = new Map(), filter = -1, map, seq = 0;
const title = (c) => c[4] || `${c[3].slice(0, 2).map(sportName).join(" / ")}, ${c[5]}`;

// ---------- live games (only those whose players switched it on)
let liveGames = [], playedSeen = null;
async function pollLive() {
  try {
    const x = await fetch("/api/now", { cache: "no-store" });
    if (!x.ok) return;
    const { live: next, played } = await x.json();
    if (playedSeen !== null && played !== playedSeen) pollActive();
    playedSeen = played;
    const changed = JSON.stringify(next) !== JSON.stringify(liveGames);
    liveGames = next;
    if (!changed) return;
    map?.getSource("live")?.setData(liveGeo());
    drawTally();
    dispatchEvent(new Event("live"));
  } catch { /* offline: try again later */ }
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
    if (JSON.stringify([...activity]) !== before) { refresh(); drawTally(); }
  } catch { /* offline: try again later */ }
}
const liveGeo = () => ({ type: "FeatureCollection", features: [...new Set(liveGames.map((g) => g.court))].map((k) => byCode.get(k)).filter(Boolean).map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: [c[2], c[1]] }, properties: { code: c[0] } })) });
let touched = Date.now(), asked = 0, asking = false;
const pageKind = () => (document.hidden || !courts.length || /\/(m|silt)$/.test(location.pathname) ? "busy" : location.pathname.startsWith("/v/") ? "court" : "map");
async function maybeAsk() {
  if (asking) return;
  const page = pageKind(), code = location.pathname.slice(3, 7).toUpperCase();
  const wait = pace({ page, liveHere: liveGames.some((g) => g.court === code), liveAnywhere: liveGames.length > 0, idleMinutes: (Date.now() - touched) / 60_000 });
  if (wait === null || Date.now() - asked < wait * 1000) return;
  await askNow();
}
async function askNow() { asking = true; asked = Date.now(); await pollLive(); asking = false; }
setInterval(maybeAsk, 1000);
for (const e of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });

// ---------- map
const geo = () => ({
  type: "FeatureCollection",
  features: courts.filter((c) => !activity.get(c[0])?.hidden && (filter === -1 || (filter === -2 ? flagsOf(c) & HALL : c[3].includes(filter)))).map((c) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [c[2], c[1]] },
    properties: { code: c[0], lit: activity.get(c[0])?.matches || activity.get(c[0])?.sign ? 1 : 0 },
  })),
});
const refresh = () => map?.getSource("courts")?.setData(geo());

function startMap() {
  try {
    map = new maplibre.Map({ container: "map", style: "https://tiles.openfreemap.org/styles/positron", bounds: [[SITE.area.west, SITE.area.south], [SITE.area.east, SITE.area.north]], fitBoundsOptions: { padding: { top: 120, bottom: 20, left: 10, right: 10 } }, maxBounds: [[SITE.area.west - 5, SITE.area.south - 1.6], [SITE.area.east + 5, SITE.area.north + 1.6]], attributionControl: { compact: true, ...(hasRegister ? { customAttribution: '<a href="https://www.spordiregister.ee/opendata/" target="_blank" rel="noopener">Eesti spordiregister</a> (CC BY 4.0, muudetud)' } : {}) }, dragRotate: false, pitchWithRotate: false });
  } catch { toast(t("noMap")); return; }
  map.touchZoomRotate.disableRotation();
  map.on("load", () => {
    labels();
    map.addSource("courts", { type: "geojson", data: geo(), cluster: true, clusterRadius: 48, clusterMaxZoom: 13, clusterProperties: { lit: ["+", ["get", "lit"]] } });
    map.addLayer({ id: "clusters", type: "circle", source: "courts", filter: ["has", "point_count"], paint: { "circle-color": "#1a4d35", "circle-opacity": 0.92, "circle-radius": ["step", ["get", "point_count"], 17, 20, 21, 100, 27, 400, 33], "circle-stroke-width": 4, "circle-stroke-color": ["case", [">", ["get", "lit"], 0], "#f2a21f", "#ffffffaa"] } });
    map.addLayer({ id: "count", type: "symbol", source: "courts", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 14, "text-allow-overlap": true }, paint: { "text-color": "#ffffff" } });
    map.addLayer({ id: "dots", type: "circle", source: "courts", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["case", ["==", ["get", "lit"], 1], "#f2a21f", "#7d8f86"], "circle-radius": ["case", ["==", ["get", "lit"], 1], 11, 9], "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
    map.addSource("live", { type: "geojson", data: liveGeo() });
    map.addLayer({ id: "pulse", type: "circle", source: "live", paint: { "circle-color": "#e11d2e", "circle-opacity": 0.3, "circle-radius": 20 } });
    map.addLayer({ id: "livedots", type: "circle", source: "live", paint: { "circle-color": "#e11d2e", "circle-radius": 9, "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setInterval(() => { if (liveGames.length && !document.hidden) { const w = (Date.now() % 1500) / 1500; map.setPaintProperty("pulse", "circle-radius", 10 + 18 * w); map.setPaintProperty("pulse", "circle-opacity", 0.45 * (1 - w)); } }, 60);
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
  });
}
// Place names in the page's language (the style itself prefers English).
function labels() {
  for (const l of map?.getStyle()?.layers ?? [])
    if (l.type === "symbol" && l.source !== "courts" && JSON.stringify(l.layout?.["text-field"] ?? "").includes("name"))
      map.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", `name:${lang}`], ["get", "name"]]);
}
function near() {
  if (!navigator.geolocation) return toast(t("noGeo"));
  // The position stays on the phone: it only moves the map.
  navigator.geolocation.getCurrentPosition((p) => { go("/"); map?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 13.5 }); }, () => toast(t("noGeo")), { timeout: 10000, maximumAge: 60000 });
}

// The courts this phone has saved a match on; the list never leaves it.
function myCourts() { try { const m = JSON.parse(mem.get("mine")); return Array.isArray(m) ? m : []; } catch { return []; } }
function drawTop() {
  document.documentElement.lang = lang;
  const counts = SPORTS.map((_, i) => courts.reduce((n, c) => n + c[3].includes(i), 0));
  const chip = (i, label) => h("button", { class: "chip", "aria-pressed": String(filter === i), onclick: (e) => { filter = i; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); refresh(); } }, label);
  $("top").replaceChildren(
    h("div", { class: "bar" }, h("a", { class: "brand", href: "/", onclick: nav }, SITE.name),
      h("button", { onclick: () => go("/info") }, t("info")),
      h("button", { onclick: () => { lang = lang === "et" ? "en" : "et"; mem.set("lang", lang); drawTop(); if (map?.isStyleLoaded()) labels(); route(); } }, lang === "et" ? "EN" : "ET"),
      h("button", { class: "near", onclick: near }, t("near"))),
    h("div", { class: "chips" }, chip(-1, t("all")), courts.some((c) => flagsOf(c) & HALL) && chip(-2, t("halls")), SPORTS.map((_, i) => i).filter((i) => counts[i] > 5 && SPORTS[i][0] !== "other").sort((a, b) => counts[b] - counts[a]).map((i) => chip(i, sportName(i)))),
    h("div", { class: "under" }, h("div", { class: "tally", id: "livetally", hidden: true }), h("div", { class: "tally", id: "playedtally" }, playedText()), h("button", { class: "tally add", onclick: () => go("/lisa") }, t("add"))),
  );
  drawTally();
}
const playedText = () => `🏆 ${t("lit")([...activity.values()].filter((a) => a.matches).length, courts.length)}${myCourts().length ? ` · ${t("mine")(myCourts().length)}` : ""}`;
function drawTally() {
  if ($("playedtally")) $("playedtally").textContent = playedText();
  const e = $("livetally");
  if (e) { e.hidden = !liveGames.length; e.replaceChildren(h("span", { class: "dot" }), ` ${t("liveCount")(liveGames.length)}`); }
}

// ---------- pages
function nav(e) { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(e.currentTarget.getAttribute("href")); }
function go(path) { if (path !== location.pathname) history.pushState(null, "", path); route(); }
async function post(code, action, body) {
  const r = await fetch(code ? `/api/court/${code}/${action}` : `/api/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error("save"), { status: r.status, code: (await r.json().catch(() => ({}))).error });
  return r.json();
}
// Games saved on this phone, public name (ref) to secret (id): the secret lets it hide or delete them.
function ownGames() { try { const g = JSON.parse(mem.get("own")); return g && typeof g === "object" ? g : {}; } catch { return {}; } }
function setOwn(ref, id) { const g = ownGames(); delete g[ref]; if (id) g[ref] = id; mem.set("own", JSON.stringify(Object.fromEntries(Object.entries(g).slice(-200)))); }
const reportButton = (c, g) => g.a !== null && g.ref && !plainNames(g.a, g.b) && h("button", { onclick: async () => { if (!confirm(t("reportAsk"))) return; try { await post(c[0], "report", { ref: g.ref }); toast(t("reported")); } catch { toast(t("slow")); } } }, t("report"));
const show = (...kids) => { $("full").hidden = true; $("panel").hidden = false; $("panel").classList.remove("low"); $("panel").replaceChildren(...kids.filter(Boolean)); $("panel").scrollTop = 0; };
const sheet = (...kids) => { $("panel").hidden = true; $("full").hidden = false; $("full").replaceChildren(h("div", { class: "sheet" }, h("div", {}, ...kids))); };
const head = (text, sub, close) => h("div", { class: "head" }, h("div", {}, h("h1", {}, text), sub && h("p", { class: "soft" }, sub)), h("button", { class: "x noprint", "aria-label": t("close"), onclick: close }, "✕"));

function route() {
  seq++;
  $("aim").hidden = true;
  document.title = SITE.name;
  const m = /^\/v\/([0-9a-z]{4})(\/silt|\/m)?\/?$/i.exec(location.pathname);
  if (m) {
    const c = byCode.get(m[1].toUpperCase());
    if (!c) { toast(t("gone404")); $("panel").hidden = $("full").hidden = true; return; }
    document.title = `${title(c)} · ${SITE.name}`;
    if (m[2] === "/silt") return signPage(c);
    if (m[2] === "/m") return playPage(c);
    return courtPage(c);
  }
  if (location.pathname === "/lisa") return addPage();
  if (location.pathname === "/info") return infoPage();
  $("panel").hidden = $("full").hidden = true;
}

function levelBox(c) {
  const n = activity.get(c[0])?.matches ?? 0, l = level(n);
  return h("div", { class: "level" }, h("strong", {}, `${"★".repeat(l.n)}${"☆".repeat(5 - l.n)} ${t("levels")[l.n]}`), h("div", { class: "small" }, [n && t("played")(n), l.next && t("next")(l.next)].filter(Boolean).join(" · ")));
}
async function courtPage(c) {
  const mine = seq, list = h("div", {}, h("p", { class: "soft" }, "…")), now = h("div", { "aria-live": "polite" });
  let playing = "";
  const drawNow = () => {
    if (mine !== seq) return removeEventListener("live", drawNow);
    const games = liveGames.filter((g) => g.court === c[0]), refs = games.map((g) => g.ref).join();
    if (playing && refs !== playing) { removeEventListener("live", drawNow); if (!games.length || refs.length < playing.length) return route(); }
    playing = refs;
    now.replaceChildren(...games.map((g) => h("div", { class: "livebox" }, h("div", { class: "small" }, h("span", { class: "dot" }), ` ${t("liveNow")} · ${sportName(sportIdx(g.sport))}`),
      h("div", { class: "line" }, h("span", {}, g.a ?? t("anon")), h("b", {}, (g.pts ?? [g.sa, g.sb]).join(" : ")), h("span", {}, g.b ?? t("anon"))),
      h("div", { class: "meta" }, setsText(g.sets) || (g.pts && g.pts[0] !== String(g.sa) ? `${g.sa}:${g.sb}` : ""), reportButton(c, g)))));
  };
  addEventListener("live", drawNow);
  const game = loadGame(c[0]);
  show(
    head(title(c), [...c[3].map(sportName), c[5]].join(" · "), () => go("/")),
    h("button", { class: "main", onclick: () => go(`/v/${c[0]}/m`) }, game ? `${t("resume")} · ${game.sa}:${game.sb}` : t("play")),
    h("div", { class: "row" },
      h("a", { class: "second", href: `https://www.google.com/maps/dir/?api=1&destination=${c[1]},${c[2]}`, target: "_blank", rel: "noopener" }, t("dir")),
      h("a", { class: "second", href: "https://easysportstream.com/", target: "_blank", rel: "noopener" }, t("film"))),
    flagsOf(c) & HALL ? h("p", { class: "soft small" }, t("access")) : null,
    now,
    levelBox(c),
    list,
    h("div", { class: "row", style: "justify-content:space-between;margin-top:12px" }, h("button", { class: "link", onclick: () => wrongPage(c) }, t("wrong")), h("button", { class: "link", onclick: () => go(`/v/${c[0]}/silt`) }, `${t("qr")} ${c[0]}`)),
  );
  drawNow();
  if (Date.now() - asked > 5000) askNow();
  const wide = innerWidth >= 760;
  map?.easeTo({ center: [c[2], c[1]], zoom: Math.max(map.getZoom(), 15), padding: wide ? { left: 420, top: 0, right: 0, bottom: 0 } : { bottom: innerHeight * 0.5, top: 90, left: 0, right: 0 } });
  const ownAction = async (r, action, ask, said) => {
    if (!confirm(t(ask))) return;
    try {
      await post(c[0], action, { id: ownGames()[r.ref] });
      if (action === "remove") { setOwn(r.ref, null); const a = activity.get(c[0]); if (a) a.matches = Math.max(0, a.matches - 1); justSaved.delete(c[0]); refresh(); drawTally(); }
      toast(t(said));
      if (mine === seq) route();
    } catch { toast(t("sendFail")); }
  };
  try {
    const r = await fetch(`/api/court/${c[0]}`);
    if (!r.ok) throw 0;
    const { results } = await r.json();
    if (mine !== seq) return;
    if (!results.length) return list.replaceChildren(h("p", { class: "soft" }, t("none")));
    list.replaceChildren(
      h("h2", {}, t("results")),
      h("ul", { class: "res" }, results.map((r) => h("li", {},
        h("div", { class: "line" }, h("span", { class: r.sa > r.sb ? "win" : "" }, r.a ?? t("anon")), h("b", {}, `${r.sa} : ${r.sb}`), h("span", { class: r.sb > r.sa ? "win" : "" }, r.b ?? t("anon"))),
        h("div", { class: "meta" }, `${sportName(sportIdx(r.sport))} · ${r.day.split("-").reverse().join(".")}${r.sets ? ` · ${setsText(r.sets)}` : ""}`, ownGames()[r.ref] ? h("span", {},
          r.a !== null && !plainNames(r.a, r.b) && h("button", { onclick: () => ownAction(r, "hide", "hideAsk", "hidden") }, t("hide")), " ",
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
const metres = (a, c) => Math.hypot((a.lat - c[1]) * 111_320, (a.lon - c[2]) * 111_320 * Math.cos((c[1] * Math.PI) / 180));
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
    if (courts.some((c) => c[3].some((i) => chosen.has(i)) && metres(at, c) < 25) && !confirm(t("nearDup"))) return;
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
  const L = T[SITE.signLanguage], box = h("div", { class: "a4qr" }), lines = h("div");
  box.innerHTML = q.createSvgTag({ cellSize: 8, margin: 0, scalable: true }); // library output, no user text
  lines.innerHTML = '<svg class="a4lines" viewBox="0 0 210 297" aria-hidden="true"><path d="M7 7H203V290H7ZM7 148.5H36M174 148.5H203M7 37a30 30 0 0 0 30-30M203 37a30 30 0 0 1-30-30M7 260a30 30 0 0 1 30 30M203 260a30 30 0 0 0-30 30"/></svg>';
  const name = c[4] || `${c[3].slice(0, 2).map((i) => SPORTS[i][SITE.signLanguage === "et" ? 1 : 2]).join(" / ")}, ${c[5]}`;
  sheet(h("div", { class: "sign" },
    h("div", { class: "noprint" }, h("button", { class: "link", onclick: () => go(`/v/${c[0]}`) }, `← ${t("back")}`), h("button", { class: "main", onclick: () => print() }, t("print")), h("p", { class: "small soft" }, `${t("signPrint")} ${t("ask")}`)),
    h("div", { class: "a4wrap" }, h("div", { class: "a4", lang: SITE.signLanguage }, lines,
      h("div", { class: "a4brand" }, h("img", { src: "/icon.svg", alt: "" }), SITE.name), h("div", { class: "a4title" }, L.scan), h("div", { class: "a4sub" }, L.signDo, h("br"), L.signWhy), box,
      h("div", { class: "a4addr" }, `${SITE.host}/v/${c[0]}`), h("div", { class: name.length > 36 ? "a4name long" : "a4name" }, name),
      h("div", { class: "a4foot" }, L.free, h("br"), h("span", { lang: "en" }, en.signShort), h("br"), SITE.contact)))));
}

// ---------- playing: the match lives on this phone until it is saved
const gameKey = (code) => `game:${code}`;
function loadGame(code) { try { const g = JSON.parse(mem.get(gameKey(code))); return g?.id && Date.now() - g.t < 12 * 3600e3 ? g : null; } catch { return null; } }
let lock;
// Sends the newest score of a live game, one request at a time.
let sending = false, again = null, inFlight = Promise.resolve();
// Takes the game off the map, after any score still on its way: that one would put it back.
async function endLive(c, g) {
  again = null;
  await inFlight;
  await post(c[0], "end", { id: g.id });
}
const wire = (g) => ({ id: g.id, sport: g.sport, a: g.a, b: g.b, sa: g.sa, sb: g.sb, ...(g.bestOf ? { state: replay(g) } : {}) });
const setsText = (sets) => (sets ?? []).map(([x, y]) => `${x}:${y}`).join("  ");
async function sendLive(c, g) {
  if (!g.live) return;
  if (sending) { again = [c, g]; return; }
  sending = true;
  const sent = post(c[0], "live", wire(g));
  inFlight = sent.catch(() => {});
  try { await sent; } catch (e) { if (g.live && e.code && e.code !== "slow_down") { g.live = false; mem.set(gameKey(c[0]), JSON.stringify(g)); $("golive")?.setAttribute("aria-pressed", "false"); toast(t(e.code === "name" ? "badName" : "liveFail")); } }
  await new Promise((ok) => setTimeout(ok, 1200));
  sending = false;
  if (again) { const [x, y] = again; again = null; sendLive(x, y); }
}
let beat;
const awake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed: fine */ } };
document.addEventListener("visibilitychange", () => { if (!document.hidden && !/\/(m|silt)$/.test(location.pathname)) { touched = Date.now(); if (touched - asked > 5000) askNow(); } if (!document.hidden && /\/m$/.test(location.pathname)) awake(); });

function playPage(c) {
  const g = loadGame(c[0]);
  if (g) return scorePage(c, g);
  const options = [...new Set([...c[3], ...SPORTS.keys()])];
  const sport = h("select", { id: "sp" }, options.map((i) => h("option", { value: SPORTS[i][0] }, sportName(i))));
  const a = h("input", { id: "na", maxlength: 20, placeholder: t("blue"), autocomplete: "off" }), b = h("input", { id: "nb", maxlength: 20, placeholder: t("red"), autocomplete: "off" }), live = h("input", { id: "lv", type: "checkbox" });
  const format = h("select", { id: "fm" }, [[3, "fmt3"], [1, "fmt1"], [5, "fmt5"], [0, "fmtPlain"]].map(([v, k]) => h("option", { value: v }, t(k)))), formatBox = h("div", {}, h("label", { for: "fm" }, t("format")), format);
  const to = h("select", { id: "to" }), toBox = h("div", {}, h("label", { for: "to" }, t("setTo")), to);
  const showFormat = () => {
    formatBox.hidden = !hasRules(sport.value);
    const choices = formatBox.hidden || !+format.value ? [] : setPoints(sport.value), before = +to.value;
    to.replaceChildren(...choices.map((n) => h("option", { value: n }, t("upTo")(n))));
    if (choices.includes(before)) to.value = before;
    toBox.hidden = !choices.length;
  };
  format.addEventListener("change", showFormat);
  sport.addEventListener("change", () => { to.replaceChildren(); showFormat(); }); showFormat();
  sheet(head(t("play"), title(c), () => go(`/v/${c[0]}`)),
    h("form", { onsubmit: (e) => { e.preventDefault(); const game = { id: uuid(), sport: sport.value, a: a.value.trim() || t("blue"), b: b.value.trim() || t("red"), sa: 0, sb: 0, t: Date.now(), live: live.checked, ...(hasRules(sport.value) && +format.value ? { bestOf: +format.value, points: "", ...(+to.value ? { to: +to.value } : {}) } : {}) }; mem.set(gameKey(c[0]), JSON.stringify(game)); scorePage(c, game); } },
      h("label", { for: "sp" }, t("sport")), sport, formatBox, toBox, h("label", { for: "na" }, t("sideA")), a, h("label", { for: "nb" }, t("sideB")), b, h("p", { class: "small soft" }, t("nameHint")), ...(flagsOf(c) & SCHOOL ? [] : [h("label", { class: "check" }, live, h("span", {}, t("liveShow"))), h("p", { class: "small soft" }, t("liveHint"))]), h("button", { class: "main" }, t("start"))));
}
const uuid = () => crypto.randomUUID();
function scorePage(c, g) {
  const mayShow = !(flagsOf(c) & SCHOOL);
  if (!mayShow) g.live = false;
  awake();
  clearInterval(beat);
  beat = setInterval(() => { if (!/\/m$/.test(location.pathname)) return clearInterval(beat); if (!document.hidden) sendLive(c, g); }, 60_000);
  sendLive(c, g);
  const leave = () => { clearInterval(beat); lock?.release().catch(() => {}); go(`/v/${c[0]}`); };
  const keep = () => { mem.set(gameKey(c[0]), JSON.stringify(g)); sendLive(c, g); };
  const side = (k, name) => {
    const n = h("strong", {}, String(g[k])), values = tapValues(g.sport);
    const add = (d) => () => { g[k] = addPoint(g[k], d); n.textContent = g[k]; keep(); };
    return h("div", { class: "side" }, h("button", { class: "tap", onclick: add(1) }, h("span", {}, name), n),
      values.length > 1 && h("div", { class: "values" }, values.map((v) => h("button", { "aria-label": `${name}: +${v}`, onclick: add(v) }, `+${v}`))),
      h("button", { class: "minus", "aria-label": `${name}: ${t("minus")}`, onclick: add(-1) }, "−"));
  };
  // By the sport's rules: every tap is one rally or point won, and the last one can be taken back.
  const drawn = [];
  const drawRules = () => {
    const st = replay(g), big = shown(st), own = st.points[0] === st.sets.at(-1)[0] && st.points[1] === st.sets.at(-1)[1] && !["tennis", "padel"].includes(g.sport);
    Object.assign(g, (({ sa, sb }) => ({ sa, sb }))(summary(st)));
    drawn.forEach(([n, row], i) => { n.textContent = big[i]; n.classList.toggle("long", big[i].length > 2); row.replaceChildren(...(own ? st.sets.slice(0, -1) : st.sets).map((p) => h("i", { class: p[i] > p[1 - i] ? "won" : "" }, String(p[i])))); });
    endset.hidden = !!st.matchWinner || g.bestOf === 1 || st.sets.at(-1)[0] === st.sets.at(-1)[1];
    return st;
  };
  const endset = h("button", { class: "endset", onclick: () => { g.points = addRally(g, "|"); const st = drawRules(); keep(); if (st.matchWinner) endPage(c, g, leave); } }, t("endSet"));
  const rally = (i, name) => {
    const n = h("strong", {}), row = h("div", { class: "setrow" });
    drawn[i] = [n, row];
    return h("div", { class: "side" }, h("button", { class: "tap", onclick: () => { g.points = addRally(g, i ? "a" : "h"); const st = drawRules(); keep(); if (st.matchWinner) endPage(c, g, leave); } }, h("span", {}, name), n, row), i === 1 && endset);
  };
  const undo = g.bestOf && h("button", { "aria-label": t("undo"), title: t("undo"), onclick: () => { g.points = g.points.slice(0, -1); drawRules(); keep(); } }, "↩");
  $("panel").hidden = true; $("full").hidden = false;
  $("full").replaceChildren(...[h("div", { class: "sides" }, ...(g.bestOf ? [rally(0, g.a), rally(1, g.b)] : [side("sa", g.a), side("sb", g.b)])),
    mayShow && h("button", { id: "golive", "aria-pressed": String(!!g.live), onclick: (e) => {
      if (!g.live && !confirm(t("liveAsk"))) return;
      g.live = !g.live; mem.set(gameKey(c[0]), JSON.stringify(g));
      e.currentTarget.setAttribute("aria-pressed", String(g.live)); e.currentTarget.lastChild.textContent = t(g.live ? "liveOn" : "liveShow");
      if (g.live) sendLive(c, g); else { endLive(c, g).then(() => toast(t("liveOff")), () => toast(t("slow"))); }
    } }, h("span", { class: "dot" }), h("span", {}, t(g.live ? "liveOn" : "liveShow"))),
    h("div", { class: "foot" }, h("button", { onclick: () => { if (confirm(t("quitAsk"))) { if (g.live) { g.live = false; endLive(c, g).catch(() => {}); } mem.set(gameKey(c[0]), null); leave(); } } }, t("quit")), undo, h("button", { class: "done", onclick: () => endPage(c, g, leave) }, t("finish")))].filter(Boolean));
  if (g.bestOf) drawRules();
}
// No network, or the server is having a bad moment: try again for about a minute. The game's id keeps it from counting twice.
async function patiently(work, say) {
  for (const wait of [3, 7, 15, 30, 0]) {
    try { return await work(); } catch (e) { if (!wait || (e.status && e.status < 500)) throw e; }
    say();
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
}
function endPage(c, g, leave) {
  const a = h("input", { id: "na", maxlength: 20, value: g.a }), b = h("input", { id: "nb", maxlength: 20, value: g.b });
  const save = h("button", { class: "main", onclick: async () => {
    g.a = a.value.trim(); g.b = b.value.trim(); mem.set(gameKey(c[0]), JSON.stringify(g)); save.disabled = true; again = null;
    try {
      await inFlight;
      const { ref } = await patiently(() => post(c[0], "result", wire(g)), () => toast(t("retrying")));
      if (ref) setOwn(ref, g.id);
      justSaved.set(c[0], Date.now());
      g.live = false;
      mem.set(gameKey(c[0]), null);
      const s = activity.get(c[0]) ?? { matches: 0 }; activity.set(c[0], { ...s, matches: s.matches + 1 }); refresh();
      mem.set("mine", JSON.stringify([...new Set([...myCourts(), c[0]])])); drawTop();
      const now = level(s.matches + 1).n;
      toast(now > level(s.matches).n ? `⭐ ${t("saved")}. ${t("levels")[now]}!` : t("saved")); leave();
    } catch (e) { save.disabled = false; toast(t(e.code === "name" ? "badName" : ["slow_down", "busy"].includes(e.code) ? "slow" : "saveFail")); }
  } }, t("save"));
  sheet(h("h1", {}, t("saveAsk")), h("p", { style: "font-size:64px;font-weight:800;margin:10px 0;text-align:center;font-variant-numeric:tabular-nums" }, `${g.sa} : ${g.sb}`), g.bestOf && h("p", { class: "soft", style: "text-align:center;font-size:19px" }, setsText(summary(replay(g)).sets)), h("label", { for: "na" }, t("sideA")), a, h("label", { for: "nb" }, t("sideB")), b, h("p", { class: "small soft" }, t("nameHint")), save, h("button", { class: "second", style: "width:100%", onclick: () => scorePage(c, g) }, t("back")));
}

function infoPage() {
  sheet(head(SITE.name, null, () => go("/")), ...t("about").map(([a, b]) => h("section", {}, h("h2", {}, a), h("p", {}, b.replace(/\{(\w+)\}/g, (_, k) => SITE[k])))), h("p", {}, h("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener" }, "OpenStreetMap"), " · ", h("a", { href: SITE.source, target: "_blank", rel: "noopener" }, t("source"))));
}

addEventListener("popstate", route);
const [list, register, act] = await Promise.all([fetch("/courts.json").then((r) => r.json()),
  // Not every copy of the site has it: then the answer is the page itself, not JSON.
  fetch("/register.json").then((r) => (r.ok && /json/.test(r.headers.get("content-type")) ? r.json() : null)).catch(() => null), fetchActive().catch(() => [])]);
courts = withRegister(list.courts, register); hasRegister = !!register; byCode = new Map(courts.map((c) => [c[0], c]));
setActivity(act);
drawTop(); startMap(); route();
