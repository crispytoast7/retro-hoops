// All-time rankings: who was the greatest, across the whole league's history. Everyone still playing and
// every Hall of Famer counts (other retired players are not kept: none of them would rank).
import { careerStats } from './ratings';
import type { Player, Pos, Save, StatLine } from './types';

export interface Great {
  /** Seasons he played for this club (the user's, when asked through greatOf). */
  withYou: number;
  id: number; name: string; pos: Pos; active: boolean; score: number;
  career: StatLine; seasons: number; titles: number; mvps: number; fmvps: number; allLeague: number; peak: number;
  /** Where he played the most. */
  teamId: number;
}

const count = (awards: string[], name: string) => awards.filter(a => a === name || a.startsWith(`${name} (`)).length;

/** Titles he won: seasons his club won it all while he was on it. */
export function titlesOf(save: Save, p: Player): number {
  return p.seasons.filter(s => save.teams[s.teamId]?.titles.includes(s.year)).length;
}

/** One number for a career: production, honors, rings and how good he got. */
export function greatness(career: StatLine, awards: string[], titles: number, peak: number, seasons: number): number {
  const reb = career.orb + career.drb;
  return career.pts / 120 + reb / 300 + career.ast / 260
    + count(awards, 'MVP') * 14 + count(awards, 'Finals MVP') * 8 + awards.filter(a => a.startsWith('All-League')).length * 3
    + count(awards, 'Defensive Player') * 5 + count(awards, 'Scoring Champ') * 3
    + titles * 6 + Math.max(0, peak - 74) * 1.6 + Math.min(seasons, 15) * 0.5;
}

function mainTeam(p: Player): number {
  const n = new Map<number, number>();
  for (const s of p.seasons) n.set(s.teamId, (n.get(s.teamId) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? p.teamId ?? 0;
}

export function greatOf(save: Save, p: Player): Great {
  const withYou = p.seasons.filter(s => s.teamId === save.userTeamId).length + (!p.retired && p.teamId === save.userTeamId ? 1 : 0);
  const career = careerStats(p), titles = titlesOf(save, p);
  const peak = Math.max(0, ...p.seasons.map(s => s.ovr));
  const awards = p.awards;
  return {
    withYou, id: p.id, name: p.name, pos: p.pos, active: !p.retired, career, seasons: p.seasons.length, titles, peak, teamId: mainTeam(p),
    mvps: count(awards, 'MVP'), fmvps: count(awards, 'Finals MVP'), allLeague: awards.filter(a => a.startsWith('All-League')).length,
    score: greatness(career, awards, titles, peak, p.seasons.length),
  };
}

/** The all-time list, best first: every player with at least two finished seasons. */
export function allTime(save: Save, n = 50): Great[] {
  const out: Great[] = [];
  for (const id in save.players) {
    const p = save.players[id];
    if (p.seasons.length < 2) continue;
    out.push(greatOf(save, p));
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}

/** Where a player stands all-time (1 = the greatest), or null outside the top n. */
export function allTimeRank(save: Save, id: number, n = 50): number | null {
  const i = allTime(save, n).findIndex(g => g.id === id);
  return i < 0 ? null : i + 1;
}

export type LeaderStat = 'pts' | 'reb' | 'ast' | 'titles' | 'mvps';
const val = (g: Great, k: LeaderStat) => (k === 'reb' ? g.career.orb + g.career.drb : k === 'titles' ? g.titles : k === 'mvps' ? g.mvps : g.career[k]);
/** Career leaders in one column, top n. */
export function careerLeaders(save: Save, k: LeaderStat, n = 5): { g: Great; v: number }[] {
  const all: Great[] = [];
  for (const id in save.players) { const p = save.players[id]; if (p.seasons.length) all.push(greatOf(save, p)); }
  return all.map(g => ({ g, v: val(g, k) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
}

/** Seasons the league throws a party for: the 10th, the 25th, then every 25th. */
export const isAnniversary = (year: number): boolean => year === 10 || (year >= 25 && year % 25 === 0);
export const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** The all-time team for an anniversary: the best ever at each position. */
export function allTimeTeam(save: Save): Great[] {
  const list = allTime(save, 200), five: Great[] = [];
  for (const pos of ['PG', 'SG', 'SF', 'PF', 'C'] as Pos[]) { const g = list.find(x => x.pos === pos && !five.includes(x)); if (g) five.push(g); }
  return five;
}
