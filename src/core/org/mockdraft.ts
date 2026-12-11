// The mock draft: where you are likely to pick, and which prospects should still be there.
// Built only from what the user can see (exact for scouted prospects, ranges for the rest), so it
// never gives away a hidden gem; scouting is still how you find out who is really good.
import { NUM_TEAMS } from '../constants';
import { overallOf } from '../ratings';
import { cmpTeams, standings } from '../season/schedule';
import { LOTTERY_WEIGHTS } from '../offseason/offseason';
import type { DraftPick, Player, Ratings, Save } from '../types';
import { expectedOrder } from '../gm/value';
import { RATING_KEYS } from '../types';
import { prospectCeiling, scoutedRating } from './economy';

/** How the league rates a prospect from the outside: about where he is now, more about how good he could get. */
export function publicValue(save: Save, p: Player): number {
  const mid = {} as Ratings;
  for (const k of RATING_KEYS) { const r = scoutedRating(save, p, k); mid[k] = (r.lo + r.hi) / 2; }
  const c = prospectCeiling(save, p);
  // a sleeper you have found is still a secret to everyone else: he is expected to go where they think he will
  const hidden = c.known ? p.sleeper ?? 0 : 0;
  return overallOf(mid, p.pos) * 0.42 + ((c.lo + c.hi) / 2 - hidden) * 0.58 - Math.max(0, p.age - 19) * 0.8;
}

/** Prospect id -> where he is expected to go (1 = first pick). */
export function mockDraft(save: Save, ids: readonly number[]): Map<number, number> {
  const ranked = ids.map(id => save.players[id]).filter((p): p is Player => !!p)
    .map(p => ({ id: p.id, v: publicValue(save, p) }))
    .sort((a, b) => b.v - a.v || a.id - b.id);
  return new Map(ranked.map((r, i) => [r.id, i + 1]));
}

export interface ProjectedPick { overall: number; round: 1 | 2; /** Out of the playoffs: the lottery could lift it into the top three. */ lottery: boolean }
/** The picks the user is set to make in the coming draft: the real slots once the order is set, else as the table stands today. */
export function projectedPicks(save: Save): ProjectedPick[] {
  const off = save.offseason;
  if (off?.draftOrder.length) {
    return off.draftOrder.map((s, i) => ({ s, i }))
      .filter(({ s, i }) => s.teamId === save.userTeamId && i >= off.draftIdx)
      .map(({ s }) => ({ overall: (s.round - 1) * NUM_TEAMS + s.pick, round: s.round, lottery: false }));
  }
  // the draft for this season has been run: next year's picks are a year away, too soon to say
  if (save.phase === 'offseason' && off && off.step !== 'awards' && off.step !== 'retirements' && off.step !== 'contracts') return [];
  const worstFirst = save.teams.slice().sort((a, b) => -cmpTeams(a, b));
  const me = save.teams[save.userTeamId], out = missingPlayoffs(save);
  return me.picks.filter(pk => pk.year === save.year).map(pk => {
    const idx = worstFirst.findIndex(t => t.id === pk.origTeamId);
    return { overall: (pk.round - 1) * NUM_TEAMS + idx + 1, round: pk.round, lottery: pk.round === 1 && out.has(pk.origTeamId) };
  }).sort((a, b) => a.overall - b.overall);
}

/** A prospect expected to go near one of your picks: a little before it (someone may pass on him) to a few after. */
export const inRange = (rank: number, picks: ProjectedPick[]): boolean =>
  picks.some(pk => rank >= pk.overall - 2 && rank <= pk.overall + 5 || (pk.lottery && rank <= 3));

/** Scouting is worth doing once the picture is clear: after the trade deadline, or any time from the playoffs on. */
export function scoutingTime(save: Save, deadlineWeek: number): boolean {
  return save.phase !== 'regular' || save.week > deadlineWeek;
}

/** The clubs that would miss the playoffs if the season ended today: all but the top four in each conference. */
function missingPlayoffs(save: Save): Set<number> {
  const out = new Set<number>();
  for (const conf of [0, 1]) for (const t of standings(save, conf).slice(4)) out.add(t.id);
  return out;
}

/**
 * A club's chances in the draft lottery if the season ended today: the eight clubs out of the playoffs draw
 * for the top three picks, the worst record holding the most balls. Exact, over every order the balls can come out.
 * Null for a club headed to the playoffs, or once the season is over.
 */
export function lotteryOdds(save: Save, teamId = save.userTeamId): { first: number; top3: number } | null {
  if (save.phase === 'offseason') return null;
  const out = missingPlayoffs(save);
  if (!out.has(teamId)) return null;
  const pool = save.teams.slice().sort((a, b) => -cmpTeams(a, b)).filter(t => out.has(t.id));
  const me = pool.findIndex(t => t.id === teamId);
  const w = pool.map((_t, i) => LOTTERY_WEIGHTS[i] ?? 1), W = w.reduce((a, b) => a + b, 0);
  let first = 0, top3 = 0;
  for (let i = 0; i < w.length; i++) {
    const p1 = w[i] / W;
    if (i === me) { first += p1; top3 += p1; continue; }
    for (let j = 0; j < w.length; j++) {
      if (j === i) continue;
      const p2 = p1 * w[j] / (W - w[i]);
      if (j === me) { top3 += p2; continue; }
      for (let k = 0; k < w.length; k++) if (k === me) top3 += p2 * w[k] / (W - w[i] - w[j]);
    }
  }
  return { first, top3 };
}

/** How a pick looks right now: this season's by where its club stands (a projected slot), later ones by how
 *  good the club looks (early, middle or late in the round). */
export function pickOutlook(save: Save, pk: DraftPick): { slot: number | null; word: 'EARLY' | 'MID' | 'LATE' } {
  const off = save.offseason;
  const thisYear = pk.year === save.year && !(save.phase === 'offseason' && off && !['awards', 'retirements', 'contracts'].includes(off.step));
  if (thisYear) {
    // in the season, early on all square: go by who looks worst (roster and record), not the tiebreak
    const idx = save.phase === 'regular'
      ? NUM_TEAMS - 1 - expectedOrder(save).indexOf(pk.origTeamId)
      : save.teams.slice().sort((a, b) => -cmpTeams(a, b)).findIndex(t => t.id === pk.origTeamId);
    return { slot: (pk.round - 1) * NUM_TEAMS + idx + 1, word: idx < 5 ? 'EARLY' : idx < 11 ? 'MID' : 'LATE' };
  }
  // a year or more out: the best clubs pick late
  const order = expectedOrder(save), idx = order.indexOf(pk.origTeamId);
  const frac = idx < 0 ? 0.5 : idx / Math.max(1, order.length - 1); // 0 the best club, 1 the worst
  return { slot: null, word: frac >= 0.66 ? 'EARLY' : frac >= 0.33 ? 'MID' : 'LATE' };
}
