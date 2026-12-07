// Retired numbers: a great player who gave a club the best years of his career has his number
// hung in its rafters when he retires, and nobody there wears it again.
import type { Player, Save, Team } from '../types';

/** Seasons he spent with each club. */
function seasonsWith(p: Player): Map<number, number> {
  const m = new Map<number, number>();
  for (const s of p.seasons) m.set(s.teamId, (m.get(s.teamId) ?? 0) + 1);
  return m;
}

/** The club that would retire his number, if any: years there, and a career worth remembering. */
export function jerseyClub(p: Player, hof: boolean): { teamId: number; seasons: number } | null {
  let best: { teamId: number; seasons: number } | null = null;
  for (const [teamId, seasons] of seasonsWith(p)) if (!best || seasons > best.seasons) best = { teamId, seasons };
  if (!best) return null;
  const peak = Math.max(0, ...p.seasons.filter(s => s.teamId === best!.teamId).map(s => s.ovr));
  const great = hof || peak >= 84 || p.awards.length >= 3;
  const loyal = best.seasons >= 9 && peak >= 79;
  return (best.seasons >= 6 && great) || loyal ? best : null;
}

export const retiredNums = (t: Team): number[] => (t.retired ?? []).map(r => r.num);

/** Hang his number if his club wants to. Returns the club's id when it did. */
export function retireJersey(save: Save, p: Player, hof: boolean): number | null {
  const club = jerseyClub(p, hof);
  if (!club) return null;
  const t = save.teams[club.teamId];
  if (!t || retiredNums(t).includes(p.num)) return null;
  (t.retired ??= []).push({ num: p.num, playerId: p.id, name: p.name, year: save.year, seasons: club.seasons });
  // anyone there still wearing it takes another
  for (const id of t.roster) { const q = save.players[id]; if (q && q.id !== p.id && q.num === p.num) freshNumber(save, t.id, q); }
  return t.id;
}

/** A player joining a club takes a number nobody there wears and nobody there has retired. */
export function freshNumber(save: Save, teamId: number, p: Player): void {
  const t = save.teams[teamId];
  if (!t) return;
  const taken = new Set([...retiredNums(t), ...t.roster.filter(id => id !== p.id).map(id => save.players[id]?.num)]);
  if (!taken.has(p.num)) return;
  for (let k = 1; k < 100; k++) {
    const n = (p.num + k * 7) % 56;
    if (!taken.has(n)) { p.num = n; return; }
  }
}
