// Filming a game with EasySportStream: the app is opened by a link, and the score kept here goes into its picture.
const SPORT = { basketball: "basketball", soccer: "soccer", tennis: "tennis", beachvolleyball: "volleyball", volleyball: "volleyball", table_tennis: "table_tennis", padel: "padel", badminton: "badminton", ice_hockey: "hockey", handball: "handball", futsal: "futsal", floorball: "floorball", squash: "squash" };
// Shown as 15, 30, 40 only when the match there is kept by the sport's rules; the other set sports are shown well from their sets alone.
const BY_POINTS = new Set(["tennis", "padel"]);
export const canFilm = (sport) => sport in SPORT;
export const keepsWholeSets = (sport) => BY_POINTS.has(sport);

// The match and its key stand after the #, which a browser never sends to a server.
export function filmLink(sport, film) {
  const link = `https://easysportstream.com/ulink/stream?sport=${SPORT[sport]}`;
  return film ? `${link}#match=${encodeURIComponent(film.match)}&key=${encodeURIComponent(film.key)}` : link;
}

const inSets = (state) => !!state?.sets;
export function newMatch(game, state, court) {
  const rules = inSets(state) && BY_POINTS.has(game.sport) ? { ruleSet: state.ruleSet, rules: state.rules } : {};
  return { homeTeam: game.a, awayTeam: game.b, sport: SPORT[game.sport], sportType: inSets(state) ? "sets" : "simple", ...rules, ...(court ? { courtName: court } : {}) };
}
export function matchScore(game, state, clock, now) {
  const out = { homeTeam: game.a, awayTeam: game.b, status: "live" };
  if (!inSets(state)) Object.assign(out, { homeScore: game.sa, awayScore: game.sb });
  else {
    out.sets = state.sets;
    if (BY_POINTS.has(game.sport)) Object.assign(out, { points: state.points, tiebreak: !!state.tiebreak, matchWinner: state.matchWinner ?? null });
  }
  if (clock) out.matchClock = { mode: clock.up ? "countUp" : "countDown", periodSeconds: clock.minutes * 60, baseSeconds: Math.round(clock.ms / 1000), startedAt: clock.runs ? now : null };
  return out;
}

const API = "https://api.easysportscore.com/matches";
const call = (path, method, body, headers = {}) => fetch(API + path, { method, headers: { "content-type": "application/json", "user-agent": "skoor.ee", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000) });
export async function createMatch(game, state, court) {
  const r = await call("", "POST", newMatch(game, state, court), { "idempotency-key": `skoor-${game.id}` });
  if (!r.ok) throw new Error(`create ${r.status} ${(await r.text()).slice(0, 120)}`);
  const m = await r.json();
  return { match: m.matchId, key: m.editToken };
}
export async function sendScore(film, game, state, clock) {
  const r = await call(`/${encodeURIComponent(film.match)}`, "PUT", matchScore(game, state, clock, Date.now()), { "x-edit-token": film.key });
  if (r.ok) return "ok";
  const text = await r.text();
  // The filming account is free and its free minutes are over: the scorer is told, and the game here goes on.
  if (r.status === 403 && text.includes("pro_required")) return "pro";
  throw new Error(`score ${r.status} ${text.slice(0, 120)}`);
}
