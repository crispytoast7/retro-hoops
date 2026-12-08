// The mock draft: where you are likely to pick, and which prospects should still be there.
// Built only from what the user can see (exact for scouted prospects, ranges for the rest), so it
// never gives away a hidden gem; scouting is still how you find out who is really good.
import { NUM_TEAMS } from '../constants';
import { overallOf } from '../ratings';
import { cmpTeams } from '../season/schedule';
import type { Player, Ratings, Save } from '../types';
import { RATING_KEYS } from '../types';
import { prospectCeiling, scoutedRating } from './economy';

/** How the league rates a prospect from the outside: about where he is now, more about how good he could get. */
export function publicValue(save: Save, p: Player): number {
  const mid = {} as Ratings;
  for (const k of RATING_KEYS) { const r = scoutedRating(save, p, k); mid[k] = (r.lo + r.hi) / 2; }
  const c = prospectCeiling(save, p);
  return overallOf(mid, p.pos) * 0.42 + ((c.lo + c.hi) / 2) * 0.58 - Math.max(0, p.age - 19) * 0.8;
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
  const me = save.teams[save.userTeamId];
  return me.picks.filter(pk => pk.year === save.year).map(pk => {
    const idx = worstFirst.findIndex(t => t.id === pk.origTeamId);
    return { overall: (pk.round - 1) * NUM_TEAMS + idx + 1, round: pk.round, lottery: pk.round === 1 && idx < NUM_TEAMS / 2 };
  }).sort((a, b) => a.overall - b.overall);
}

/** A prospect expected to go near one of your picks: a little before it (someone may pass on him) to a few after. */
export const inRange = (rank: number, picks: ProjectedPick[]): boolean =>
  picks.some(pk => rank >= pk.overall - 2 && rank <= pk.overall + 5 || (pk.lottery && rank <= 3));

/** Scouting is worth doing once the picture is clear: after the trade deadline, or any time from the playoffs on. */
export function scoutingTime(save: Save, deadlineWeek: number): boolean {
  return save.phase !== 'regular' || save.week > deadlineWeek;
}
