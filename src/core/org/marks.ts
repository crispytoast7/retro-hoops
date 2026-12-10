// Milestone chase: round career numbers (1,000 points, 5,000, 10,000...) and the league's all-time
// records. When one of your players could reach one tonight, the game is worth playing live: the
// chase is called before tip-off, he gets the ball in the key moments, and simming it asks first.
import { careerStats } from '../ratings';
import type { Player, Save, StatLine } from '../types';
import { pushNews } from './economy';

export type MarkStat = 'pts' | 'reb' | 'ast';
const MARKS: Record<MarkStat, number[]> = {
  pts: [1000, 2500, 5000, 7500, 10000, 12500, 15000, 20000],
  reb: [1000, 2500, 5000, 7500, 10000],
  ast: [1000, 2500, 5000, 7500, 10000],
};
const NAME: Record<MarkStat, string> = { pts: 'points', reb: 'rebounds', ast: 'assists' };
const of = (s: StatLine, k: MarkStat) => (k === 'reb' ? s.orb + s.drb : s[k]);

export interface MarkChase { playerId: number; name: string; stat: MarkStat; need: number; target: number; record: string | null; text: string }

/** The league's all-time career leader in a stat (other than this player): name and total. */
function leagueRecord(save: Save, k: MarkStat, not: number): { name: string; v: number } | null {
  let best: { name: string; v: number } | null = null;
  for (const id in save.players) {
    const p = save.players[id];
    if (p.id === not || !p.seasons.length) continue;
    const v = of(careerStats(p), k);
    if (!best || v > best.v) best = { name: p.name, v };
  }
  return best && best.v >= 500 ? best : null;
}

/** Your players who could reasonably reach a milestone tonight: within about one good game of it. */
export function chasesTonight(save: Save): MarkChase[] {
  if (save.phase !== 'regular' && save.phase !== 'playoffs') return [];
  const me = save.teams[save.userTeamId];
  const out: MarkChase[] = [];
  for (const id of me.lineup) {
    const p: Player | undefined = save.players[id];
    if (!p || p.injury) continue;
    const c = careerStats(p), gp = Math.max(1, p.season.gp || c.gp);
    for (const k of ['pts', 'reb', 'ast'] as MarkStat[]) {
      const have = of(c, k), rate = (p.season.gp ? of(p.season, k) : of(c, k)) / gp;
      if (rate < 3) continue;
      const reach = rate * 1.25; // a good night, not a career night
      const rec = leagueRecord(save, k, p.id);
      if (rec && have <= rec.v && rec.v + 1 - have <= reach) {
        const need = rec.v + 1 - have;
        out.push({ playerId: p.id, name: p.name, stat: k, need, target: rec.v + 1, record: rec.name, text: `${p.name} needs ${need} ${NAME[k]} to pass ${rec.name} for the league's all-time ${k === 'pts' ? 'scoring' : k === 'reb' ? 'rebounding' : 'assists'} record` });
        continue;
      }
      const mark = MARKS[k].find(m => m > have);
      if (mark && mark - have <= reach) out.push({ playerId: p.id, name: p.name, stat: k, need: mark - have, target: mark, record: null, text: `${p.name} needs ${mark - have} ${NAME[k]} for ${mark.toLocaleString('en-US')} career ${NAME[k]}` });
    }
  }
  return out.sort((a, b) => (a.record ? 0 : 1) - (b.record ? 0 : 1) || a.need - b.need);
}

/** Career totals of your lineup before a game, to see afterwards who got there. */
export function snapshotMarks(save: Save): Record<number, Record<MarkStat, number>> {
  const out: Record<number, Record<MarkStat, number>> = {};
  for (const id of save.teams[save.userTeamId].roster) {
    const p = save.players[id]; if (!p) continue;
    const c = careerStats(p);
    out[id] = { pts: c.pts, reb: c.orb + c.drb, ast: c.ast };
  }
  return out;
}

/** After the game: the milestones your players just reached (and the news). */
export function settleMarks(save: Save, before: Record<number, Record<MarkStat, number>>, chases: MarkChase[]): string[] {
  const out: string[] = [];
  for (const sid in before) {
    const p = save.players[Number(sid)]; if (!p) continue;
    const c = careerStats(p), now = { pts: c.pts, reb: c.orb + c.drb, ast: c.ast };
    for (const k of ['pts', 'reb', 'ast'] as MarkStat[]) {
      const was = before[sid][k], is = now[k];
      const rec = chases.find(x => x.playerId === p.id && x.stat === k && x.record);
      if (rec && was < rec.target && is >= rec.target) {
        out.push(`HISTORY! ${p.name} passes ${rec.record} for the league's all-time ${k === 'pts' ? 'scoring' : k === 'reb' ? 'rebounding' : 'assists'} record.`);
        continue;
      }
      const mark = MARKS[k].find(m => was < m && is >= m);
      if (mark) out.push(`MILESTONE! ${p.name} reaches ${mark.toLocaleString('en-US')} career ${NAME[k]}.`);
    }
  }
  for (const l of out) pushNews(save, 'team', l, true, true);
  return out;
}
