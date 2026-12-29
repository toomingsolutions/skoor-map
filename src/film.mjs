// Filming with EasySportStream, in the browser: its camera page is shown in a frame behind the scoring page, and is told the score kept here.
import { setsWon } from "sport-scoring";
import { periodSummary, playPeriods, replay, shown } from "./rules.mjs";

export const CAMERA = "https://easysportstream.com";
const NO_BALL = new Set(["chess"]);
export const canFilm = (sport) => !NO_BALL.has(sport);

// The whole score as the video shows it: two big numbers, a short line (sets, game, period) and the clock.
// `clock` is what the page knows about it: { ms, minutes, up, runs, name }.
export function board(g, clock) {
  const out = { home: g.a, away: g.b, hs: g.sa, as: g.sb, line: "", clock: null };
  if (g.per) {
    const { sa, sb } = periodSummary(playPeriods(g));
    return { ...out, hs: sa, as: sb, line: clock.name, clock: { ms: clock.ms, runs: clock.runs, up: clock.up, len: clock.minutes } };
  }
  if (!g.bestOf) return out;
  const st = replay(g), sets = st.sets.map((s) => s.join(":")).join(" "), games = ["tennis", "padel"].includes(g.sport);
  if (g.bestOf === 1 && !games) return { ...out, hs: st.sets[0][0], as: st.sets[0][1] };
  const [hs, as] = setsWon(st);
  return { ...out, hs, as, line: games && !st.matchWinner ? `${sets} · ${shown(st).join(":")}` : sets };
}
