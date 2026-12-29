// The sports' own rules come from https://github.com/toomingsolutions/sport-scoring; here is how the site uses them.
import { PERIOD_PRESETS, PRESETS, apply, display, endPeriod, endSet, init, initPeriods, score, setsWon, total, validate, validatePeriods } from "sport-scoring";

const RULE_SET = { tennis: "tennis", padel: "padel", table_tennis: "table_tennis", badminton: "badminton", squash: "squash", volleyball: "volleyball", beachvolleyball: "beach_volleyball" };
export const hasRules = (sport) => sport in RULE_SET;
// What one tap may be worth where the score is a plain count.
export const tapValues = (sport) => (sport === "basketball" ? [1, 2, 3] : [1]);

// How many points a set may go to where it is played for points, the sport's own number first; none for tennis and padel.
export function setPoints(sport) {
  const own = PRESETS[RULE_SET[sport]]?.pointsToWin;
  return own ? [own, ...[25, 21, 15, 11].filter((n) => n < own || (own === 11 && n <= 21 && n !== 11))] : [];
}
function rulesOf(sport, bestOf, to) {
  const own = PRESETS[RULE_SET[sport]];
  if (!to || to === own.pointsToWin) return { bestOf };
  // A shorter deciding set only while it is shorter; badminton's cap of 30 belongs to sets of 21.
  return { bestOf, pointsToWin: to, ...(own.cap ? { cap: to + 9 } : {}), ...(own.finalSetPoints ? { finalSetPoints: to > own.finalSetPoints ? own.finalSetPoints : null } : {}) };
}

// A game by the rules is kept as its points in order ("hhah", and "|" where a set was ended early): the state is worked out from them, so undo is dropping the last.
const MAX_POINTS = 1500;
export function replay({ sport, bestOf, to, points }) {
  let state = init(RULE_SET[sport], rulesOf(sport, bestOf, to));
  for (const p of points) state = (p === "|" ? endSet(state) : apply(state, p === "h" ? "home" : "away")).state;
  return state;
}
export function addRally(game, side) {
  const now = replay(game), [x, y] = now.sets.at(-1);
  if (game.points.length >= MAX_POINTS || now.matchWinner || (side === "|" && x === y)) return game.points;
  return game.points + side;
}
// The result line: sets won, with the sets themselves; a game of one set (or stopped in its first) is that set's own score.
export function summary(state) {
  const played = state.sets.filter(([x, y], i) => x || y || i === 0);
  const won = setsWon(state);
  if (state.rules.bestOf === 1 || !(won[0] + won[1])) return { sa: played[0][0], sb: played[0][1], sets: null };
  return { sa: won[0], sb: won[1], sets: played };
}
export const shown = (state) => display(state);

// What a phone sent: only a score that the sport's rules allow, and the result worked out here, not believed.
export function checkState(sport, s) {
  if (!hasRules(sport) || !s || typeof s !== "object" || s.ruleSet !== RULE_SET[sport] || !s.rules || !s.points) return null;
  const { ruleSet, rules, sets, points, tiebreak, matchWinner, endedEarly } = s;
  try {
    if (validate({ sportType: "sets", ruleSet, rules, sets, points, tiebreak, matchWinner, endedEarly, server: null }) !== null) return null;
    const state = { ...init(ruleSet, { ...rules }), sets, points, tiebreak: !!tiebreak, matchWinner: matchWinner ?? null };
    return { ...summary(state), pts: shown(state) };
  } catch { return null; }
}

// ---- sports played in periods ----
const PERIOD_SPORT = { basketball: "basketball", soccer: "football", futsal: "futsal", floorball: "floorball", handball: "handball", ice_hockey: "ice_hockey" };
export const hasPeriods = (sport) => sport in PERIOD_SPORT;
export const periodRules = (sport) => PERIOD_PRESETS[PERIOD_SPORT[sport]];
export const countsUp = (sport) => sport === "soccer";
const SCORES = { h: ["home", 1], i: ["home", 2], j: ["home", 3], a: ["away", 1], b: ["away", 2], c: ["away", 3] };
export const scoreMark = (side, value) => (side ? "abc" : "hij")[value - 1];

export function playPeriods({ sport, per, points }) {
  let state = initPeriods(PERIOD_SPORT[sport], per);
  for (const p of points) state = (p === "|" ? endPeriod(state) : score(state, ...SCORES[p])).state;
  return state;
}
export function addMark(game, mark) {
  return game.points.length >= MAX_POINTS || playPeriods(game).over ? game.points : game.points + mark;
}
export function periodSummary(state) {
  const [sa, sb] = total(state), begun = state.periods.filter(([x, y], i) => x || y || state.over || i < state.periods.length - 1);
  return { sa, sb, sets: begun.length > 1 ? begun : null };
}
export function checkPeriods(sport, s) {
  try {
    if (!hasPeriods(sport) || s?.sport !== PERIOD_SPORT[sport] || validatePeriods(s) !== null || JSON.stringify(s.rules.values) !== JSON.stringify(periodRules(sport).values)) return null;
    const sum = periodSummary(s);
    return sum.sa <= 300 && sum.sb <= 300 ? { ...sum, pts: null } : null;
  } catch { return null; }
}
