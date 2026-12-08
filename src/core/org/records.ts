// Record watch: as one of your players closes in on a club record (a season or a career one),
// the news follows the chase, the team page shows it, and when he breaks it the game says so.
import type { BoxLine, Player, Save, StatLine } from '../types';
import { cal } from '../season/calendar';
import { pushNews } from './economy';

export type RecStat = 'pts' | 'reb' | 'ast' | 'tpm' | 'stl' | 'blk';
export const REC_NAME: Record<RecStat, [string, string]> = {
  pts: ['points', 'scoring'], reb: ['rebounds', 'rebounding'], ast: ['assists', 'assists'],
  tpm: ['threes', 'three-point'], stl: ['steals', 'steals'], blk: ['blocks', 'blocks'],
};
const STATS = Object.keys(REC_NAME) as RecStat[];
const of = (s: StatLine, k: RecStat): number => (k === 'reb' ? s.orb + s.drb : s[k]);
export const boxStat = (l: BoxLine, k: RecStat): number => of(l, k);

/** His totals so far: this season, and his whole time with your club (this season included). */
function totals(save: Save, p: Player): { season: StatLine; career: StatLine } {
  const career = { ...p.season };
  for (const ps of p.seasons) if (ps.teamId === save.userTeamId) for (const k in career) (career as Record<string, number>)[k] += (ps.stats as unknown as Record<string, number>)[k];
  return { season: p.season, career };
}

export interface Chase {
  playerId: number; name: string; key: string; stat: RecStat; scope: 'season' | 'career';
  /** How many more it takes to pass the record. */
  need: number; record: number; holder: string;
  /** Roughly how many games away at his current rate. */
  games: number;
}

/** Every record one of your players is chasing and could reach soon (a season record only while the season has the games left). */
export function recordChases(save: Save, horizon = 3): Chase[] {
  if (save.phase !== 'regular' && save.phase !== 'playoffs') return [];
  const me = save.teams[save.userTeamId];
  const left = Math.max(0, cal(save).games - (me.record.w + me.record.l));
  const out: Chase[] = [];
  for (const id of me.roster) {
    const p = save.players[id];
    if (!p || p.season.gp < 2) continue;
    const t = totals(save, p);
    for (const scope of ['season', 'career'] as const) {
      for (const stat of STATS) {
        const key = `${scope}.${stat}`, rec = save.records[key];
        // nothing to chase until somebody has set it, and not his own record
        if (!rec || rec.playerId === p.id || rec.value < 5) continue;
        const have = of(t[scope], stat), need = rec.value - have + 1;
        if (need <= 0) continue;
        const rate = of(p.season, stat) / p.season.gp;
        if (rate <= 0) continue;
        const games = need / rate;
        if (games > horizon || (scope === 'season' && games > left + 0.5)) continue;
        out.push({ playerId: p.id, name: p.name, key, stat, scope, need, record: rec.value, holder: rec.name, games });
      }
    }
  }
  return out.sort((a, b) => a.games - b.games);
}

export const chaseText = (c: Chase): string =>
  `${c.name} needs ${c.need} more ${REC_NAME[c.stat][0]} for the club ${c.scope} ${REC_NAME[c.stat][1]} record (${c.holder}, ${c.record})`;

/**
 * After a game of yours: records broken (season and career ones are kept up to date as they fall,
 * not only at the end of the season), and new chases called out in the news, once each.
 * Returns lines for the post-game notes.
 */
export function settleRecords(save: Save): string[] {
  const me = save.teams[save.userTeamId];
  const out: string[] = [];
  for (const id of me.roster) {
    const p = save.players[id];
    if (!p) continue;
    const t = totals(save, p);
    for (const scope of ['season', 'career'] as const) {
      for (const stat of STATS) {
        const key = `${scope}.${stat}`, rec = save.records[key], v = of(t[scope], stat);
        if (!rec || v <= rec.value) continue;
        const theirs = rec.playerId !== p.id;
        save.records[key] = { value: v, playerId: p.id, name: p.name, year: save.year, teamId: me.id };
        if (!theirs || rec.value < 5) continue;
        const line = `RECORD! ${p.name} passes ${rec.name} for the club ${scope} ${REC_NAME[stat][1]} record: ${v} ${REC_NAME[stat][0]}.`;
        out.push(line);
        pushNews(save, 'team', line, true, true);
      }
    }
  }
  // the chases: one headline each, when he gets within about two games
  const seen = (save.recordWatch ??= []).filter(k => k.startsWith(`${save.year}:`));
  for (const c of recordChases(save, 2)) {
    const k = `${save.year}:${c.key}:${c.playerId}`;
    if (seen.includes(k)) continue;
    seen.push(k);
    pushNews(save, 'team', `RECORD WATCH: ${chaseText(c)}.`, true);
  }
  save.recordWatch = seen;
  return out;
}

/** A single-game record worth stopping the game for: below these the book is still filling up (a new league starts
 *  with it empty), so the old mark is beaten quietly. */
export const GAME_RECORD_FLOOR: Record<RecStat, number> = { pts: 35, reb: 16, ast: 13, tpm: 7, stl: 6, blk: 6 };
/** For the game screen: what each of your players needs in this game to break a record, single-game ones included. */
export function recordTargets(save: Save): { playerId: number; stat: RecStat; need: number; label: string }[] {
  const out: { playerId: number; stat: RecStat; need: number; label: string }[] = [];
  for (const c of recordChases(save, 99)) out.push({ playerId: c.playerId, stat: c.stat, need: c.need, label: `CLUB ${c.scope.toUpperCase()} RECORD` });
  const me = save.teams[save.userTeamId];
  for (const stat of STATS) {
    const rec = save.records[`game.${stat}`];
    if (!rec || rec.value < GAME_RECORD_FLOOR[stat]) continue;
    for (const id of me.roster) if (rec.playerId !== id) out.push({ playerId: id, stat, need: rec.value + 1, label: 'CLUB SINGLE-GAME RECORD' });
  }
  return out;
}
