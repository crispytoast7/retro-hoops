// Streetball on the Blacktop: your best three against a crew of locals, make it, take it.
// Buckets count one, deep shots two, first to eleven and you have to win by two. Any time for fun from
// Practice; once a summer it is a charity game that pays the club.
import { ovr } from '../ratings';
import type { Rng } from '../rng';
import type { Player, Save } from '../types';
import { pushNews } from './economy';
import { bumpFans } from './people';

export const STREET_TO = 11;
const CREWS = ['Pier Kings', 'Rooftop Crew', 'Night Shift', 'Boardwalk Bandits', 'Corner Store Five', 'Ferry Street'];

/** The game is over once someone reaches eleven with a two-point lead. */
export const streetOver = (a: number, b: number): boolean => Math.max(a, b) >= STREET_TO && Math.abs(a - b) >= 2;
/** What a basket from one of your trips counts for: a three is a deep shot (two), anything else one. */
export const streetPoints = (points: number, three: boolean): number => (points <= 0 ? 0 : three ? 2 : 1);

/** Your three: the best on your roster who are fit to play. */
export function streetMine(save: Save): Player[] {
  const me = save.teams[save.userTeamId];
  return me.roster.map(id => save.players[id]).filter(p => p && !p.injury).sort((a, b) => ovr(b) - ovr(a)).slice(0, 3);
}
/** Their three: the best locals without a club, and a name for the crew that changes every summer. */
export function streetCrew(save: Save): { name: string; players: Player[] } {
  const players = save.freeAgents.map(id => save.players[id]).filter(p => p && !p.retired).sort((a, b) => ovr(b) - ovr(a)).slice(0, 3);
  return { name: CREWS[(save.year + save.userTeamId) % CREWS.length], players };
}

/** One trip by the locals: 0, 1 or 2 points. Better players than yours score more often; a few of their buckets come from deep. */
export function theirTrip(rng: Rng, mine: Player[], theirs: Player[]): number {
  const avg = (ps: Player[]) => ps.reduce((s, p) => s + ovr(p), 0) / Math.max(1, ps.length);
  const chance = Math.max(0.25, Math.min(0.62, 0.42 + (avg(theirs) - avg(mine)) * 0.012));
  if (!rng.chance(chance)) return 0;
  return rng.chance(0.25) ? 2 : 1;
}

/** The charity game is there once each summer. */
export const charityDue = (save: Save): boolean => save.phase === 'offseason' && (save as Save & { streetYear?: number }).streetYear !== save.year;

/** After a charity game: credits and fans for the club, more for a win. Returns what it paid, in a line. */
export function settleCharity(save: Save, won: boolean, crew: string): string {
  (save as Save & { streetYear?: number }).streetYear = save.year;
  const credits = won ? 3 : 1, fans = won ? 3 : 1;
  save.credits += credits;
  bumpFans(save, fans);
  const me = save.teams[save.userTeamId];
  pushNews(save, 'team', won ? `The ${me.name} beat the ${crew} on the Blacktop in a summer charity game.` : `The ${crew} beat the ${me.name} on the Blacktop. All for charity, and the locals will be talking about it for years.`, true);
  return `◉ +${credits} credits, fans +${fans}`;
}
