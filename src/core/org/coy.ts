// Coach of the Year: not the coach of the best team, but the one who did the most with what he had.
// Wins above what his club was expected to win (set when the season starts), wins gained on last year,
// how much of the team's production came from players he brought in (drafted, traded for, signed in the
// last two years), a little for the playoff run, and a pinch of luck. A stacked team is expected to win,
// so winning with one earns little.
import { genName } from '../gen/league';
import { teamStrength } from '../gm/value';
import { gameScore } from '../ratings';
import { Rng } from '../rng';
import type { Save, Team } from '../types';

/** A coach's name: yours, or the one the club has had all along. */
export function coachName(save: Save, t: Team): string {
  if (t.id === save.userTeamId) return save.coach.name;
  return (t.coachName ??= genName(new Rng((save.createdAt ^ Math.imul(t.id + 1, 2654435761)) >>> 0)));
}

/** At the start of a season: what each club is expected to win, by how its roster ranks. */
export function setExpectations(save: Save): void {
  const order = save.teams.slice().sort((a, b) => teamStrength(save, b) - teamStrength(save, a));
  const pct: number[] = [];
  order.forEach((t, i) => { pct[t.id] = 0.76 - (0.52 * i) / Math.max(1, order.length - 1); });
  save.expect = { year: save.year, pct };
}

const PLAYOFF_BONUS: Record<string, number> = { none: 0, R1: 0.5, SF: 1, F: 1.5, champ: 2 };

export interface CoyPick { teamId: number; name: string; line: string; score: number }

/** Every club's case, best first. Call after the season's records are in the clubs' histories. */
export function coyRace(save: Save, rng: Rng): CoyPick[] {
  return save.teams.map(t => {
    const r = t.record, games = Math.max(1, r.w + r.l), pct = r.w / games;
    const last = t.history.length >= 2 ? t.history[t.history.length - 2] : null;
    const lastPct = last ? last.w / Math.max(1, last.w + last.l) : null;
    const exp = save.expect?.year === save.year && save.expect.pct[t.id] !== undefined ? save.expect.pct[t.id]
      : lastPct !== null ? 0.5 + (lastPct - 0.5) * 0.6 : 0.5;
    const over = (pct - exp) * games;
    const improve = lastPct !== null ? (pct - lastPct) * games * 0.5 : 0;
    // the players he brought in: drafted here in the last three drafts, or here two seasons or less
    const ps = t.roster.map(id => save.players[id]).filter(p => p && p.season.gp > 0);
    const isNew = (p: (typeof ps)[number]) => p.tenure <= 1 || (p.draft?.teamId === t.id && p.draft.year >= save.year - 2);
    const total = ps.reduce((s, p) => s + Math.max(0, gameScore(p.season)), 0) || 1;
    const fresh = ps.filter(isNew);
    const share = fresh.reduce((s, p) => s + Math.max(0, gameScore(p.season)), 0) / total;
    const moves = share * 5;
    const finish = t.history[t.history.length - 1]?.playoff ?? 'none';
    const score = over + improve + moves + (PLAYOFF_BONUS[finish] ?? 0) + (rng.next() - 0.5) * 2;
    const bits = [`${r.w}-${r.l}`, `expected to win ${Math.round(exp * games)}`];
    if (last && r.w > last.w) bits.push(`${r.w - last.w} more win${r.w - last.w === 1 ? '' : 's'} than last year`);
    if (share >= 0.3 && fresh.length) bits.push(`${fresh.length} new player${fresh.length > 1 ? 's' : ''} carried ${Math.round(share * 100)}% of the load`);
    return { teamId: t.id, name: coachName(save, t), line: bits.join(' · '), score };
  }).sort((a, b) => b.score - a.score);
}

export const COY_CREDITS = 5, COY_LEGACY = 25;
