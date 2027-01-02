// A tournament: everybody plays everybody once. The games are worked out when it is made and then kept as they are; the table is worked out from the results.
import { cleanName } from "./names.mjs";
import { hasPeriods, hasRules, setPoints } from "./rules.mjs";
import { SPORT_KEYS } from "./sports.mjs";

export const TEAMS = [3, 12], FIELDS = [1, 6], MINUTES = [5, 240];
const DAY = 86_400_000, within = (n, [lo, hi]) => Number.isInteger(n) && n >= lo && n <= hi;

// [[first team, second team, which turn, which court], ...]: nobody plays two games at once, and whoever has rested longest plays next.
export function schedule(teams, fields) {
  const even = teams + (teams % 2), ring = Array.from({ length: even }, (_, i) => i), rounds = [];
  for (let r = 0; r < even - 1; r += 1) {
    rounds.push(Array.from({ length: even / 2 }, (_, i) => [ring[i], ring[even - 1 - i]]).filter((g) => Math.max(...g) < teams).map(([a, b]) => (r % 2 ? [b, a] : [a, b])));
    ring.splice(1, 0, ring.pop());
  }
  const most = Math.floor(teams / 2), turns = [];
  if (fields >= most) turns.push(...rounds);
  else {
    const left = rounds.flat(), last = Array(teams).fill(-1);
    while (left.length) {
      const now = [], rest = ([a, b]) => Math.max(last[a], last[b]), toPlay = ([a, b]) => left.filter((g) => g.includes(a)).length + left.filter((g) => g.includes(b)).length;
      for (const g of [...left].sort((x, y) => rest(x) - rest(y) || toPlay(y) - toPlay(x))) if (now.length < fields && !now.some((x) => x.includes(g[0]) || x.includes(g[1]))) now.push(g);
      for (const g of now) { left.splice(left.indexOf(g), 1); last[g[0]] = last[g[1]] = turns.length; }
      turns.push(now);
    }
  }
  return turns.flatMap((games, turn) => games.map(([a, b], field) => [a, b, turn, field]));
}
export const clockTime = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const startOf = (cup, turn) => clockTime(cup.start + turn * cup.minutes);
export const endOf = (games, start, minutes) => start + (games.at(-1)[2] + 1) * minutes;

// Sets won, where there is more than one set to win: a first set still being played is 0:0, and one that was stopped goes to whoever led.
export function cupScore(format, { sa, sb, sets }, over) {
  if (!(format.bestOf > 1) || sets) return [sa, sb];
  return over ? [+(sa > sb), +(sb > sa)] : [0, 0];
}
const THREE = ["soccer", "futsal", "floorball", "ice_hockey"];
export const winPoints = (sport) => (THREE.includes(sport) ? 3 : 2);
// `scores`: { [game]: [sa, sb] }, games being played among them. Points, then the difference, then what was scored; the same in all is the same place.
export function table(teams, games, scores, sport) {
  const rows = Array.from({ length: teams }, (_, team) => ({ team, played: 0, won: 0, drawn: 0, lost: 0, plus: 0, minus: 0, points: 0 }));
  games.forEach(([a, b], n) => {
    const s = scores[n];
    if (!s) return;
    for (const [team, mine, other] of [[a, s[0], s[1]], [b, s[1], s[0]]]) {
      const r = rows[team];
      r.played += 1; r.plus += mine; r.minus += other;
      if (mine > other) { r.won += 1; r.points += winPoints(sport); } else if (mine < other) r.lost += 1; else { r.drawn += 1; r.points += hasRules(sport) ? 0 : 1; }
    }
  });
  const order = (x, y) => y.points - x.points || (y.plus - y.minus) - (x.plus - x.minus) || y.plus - x.plus;
  rows.sort((x, y) => order(x, y) || x.team - y.team);
  return rows.map((r) => ({ ...r, place: 1 + rows.findIndex((x) => order(x, r) === 0) }));
}

function checkFormat(sport, f) {
  if (!f || typeof f !== "object") return null;
  if (f.per) return hasPeriods(sport) && within(f.per.periods, [1, 4]) && within(f.per.minutes, [1, 90]) ? { per: { periods: f.per.periods, minutes: f.per.minutes } } : null;
  if (!f.bestOf) return {};
  if (!hasRules(sport) || ![1, 3, 5].includes(f.bestOf)) return null;
  if (f.to === undefined) return { bestOf: f.bestOf };
  return setPoints(sport).includes(f.to) ? { bestOf: f.bestOf, to: f.to } : null;
}
const isDay = (d) => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && new Date(`${d}T00:00:00Z`).toJSON()?.slice(0, 10) === d;
// What may be changed afterwards too: the names and the time. `old`: the tournament being changed.
export function checkCup(b, today, old = null) {
  const name = cleanName(b?.name, 40), teams = Array.isArray(b?.teams) ? b.teams.map((x) => cleanName(x)) : [];
  if (!name || teams.some((x) => !x)) return { error: "name" };
  if (new Set(teams.map((x) => x.toLocaleLowerCase("et"))).size !== teams.length) return { error: "twice" };
  if (old ? teams.length !== old.teams.length : !within(teams.length, TEAMS)) return { error: "teams" };
  if (!isDay(b.day) || (b.day !== old?.day && (b.day < today || Date.parse(b.day) - Date.parse(today) > 366 * DAY))) return { error: "day" };
  if (!within(b.start, [0, 1439]) || !within(b.minutes, MINUTES)) return { error: "time" };
  if (!old && (!SPORT_KEYS.includes(b.sport) || !within(b.fields, FIELDS))) return { error: "sport" };
  const format = old ? old.format : checkFormat(b.sport, b.format), games = old ? old.games : schedule(teams.length, b.fields);
  if (!format) return { error: "format" };
  if (endOf(games, b.start, b.minutes) > 1440) return { error: "late" };
  return { value: { name, teams, day: b.day, start: b.start, minutes: b.minutes, sport: old ? old.sport : b.sport, format, games } };
}
