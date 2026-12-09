// Retired numbers: a great player who gave a club the best years of his career has his number
// hung in its rafters when he retires, and nobody there wears it again.
import type { Player, Save, Team } from '../types';
import { pushNews } from './economy';

/** Seasons he spent with each club. */
function seasonsWith(p: Player): Map<number, number> {
  const m = new Map<number, number>();
  for (const s of p.seasons) m.set(s.teamId, (m.get(s.teamId) ?? 0) + 1);
  return m;
}

/** Awards he won while at this club (awards are kept as "MVP (Y3)"). */
function awardsAt(p: Player, teamId: number): string[] {
  const years = new Set(p.seasons.filter(s => s.teamId === teamId).map(s => s.year));
  return p.awards.filter(a => { const m = /\(Y(\d+)\)$/.exec(a); return m ? years.has(Number(m[1])) : false; });
}

/** Every club that would retire his number: a long, great stay; a long, good one; or a shorter one with the
 *  biggest honours (a Hall of Famer's main club, or where he was MVP or Finals MVP). A career split across
 *  clubs can be honoured at more than one. */
export function jerseyClubs(p: Player, hof: boolean): { teamId: number; seasons: number }[] {
  const out: { teamId: number; seasons: number }[] = [];
  const stays = [...seasonsWith(p)].sort((a, b) => b[1] - a[1]);
  const main = stays[0]?.[0];
  for (const [teamId, seasons] of stays) {
    const peak = Math.max(0, ...p.seasons.filter(s => s.teamId === teamId).map(s => s.ovr));
    const won = awardsAt(p, teamId);
    const crowned = won.some(a => a.startsWith('MVP') || a.startsWith('Finals MVP'));
    const great = (seasons >= 6 && (hof || peak >= 84 || won.length >= 3 || p.awards.length >= 3))
      || (seasons >= 9 && peak >= 79)
      || (seasons >= 4 && crowned)
      // every Hall of Famer has a number in the rafters somewhere: at least where he played the most
      || (hof && teamId === main && seasons >= 3);
    if (great) out.push({ teamId, seasons });
  }
  return out;
}
/** The club that would retire his number first (the longest stay that qualifies), if any. */
export const jerseyClub = (p: Player, hof: boolean): { teamId: number; seasons: number } | null => jerseyClubs(p, hof)[0] ?? null;

export const retiredNums = (t: Team): number[] => (t.retired ?? []).map(r => r.num);

/** Hang his number at every club that wants to. Returns those clubs' ids. A number a club already retired for
 *  someone else goes up again with his name too, as real clubs do. */
export function retireJersey(save: Save, p: Player, hof: boolean, skip: number | null = null): number[] {
  const hung: number[] = [];
  for (const club of jerseyClubs(p, hof)) {
    if (club.teamId === skip) continue;
    const t = save.teams[club.teamId];
    if (!t || (t.retired ?? []).some(r => r.playerId === p.id)) continue;
    (t.retired ??= []).push({ num: p.num, playerId: p.id, name: p.name, year: save.year, seasons: club.seasons });
    // anyone there still wearing it takes another
    for (const id of t.roster) { const q = save.players[id]; if (q && q.id !== p.id && q.num === p.num) freshNumber(save, t.id, q); }
    hung.push(t.id);
  }
  return hung;
}

// ---- your club decides ----------------------------------------------------------------
/** What a ceremony costs the club. */
export const JERSEY_COST = 3;
/** Whether your club could retire his number, and whether it really should (a career the rules would honour). */
export function jerseyCandidate(p: Player, teamId: number, hof: boolean): { seasons: number; deserved: boolean } | null {
  const seasons = p.seasons.filter(s => s.teamId === teamId).length;
  if (seasons < 3) return null;
  const deserved = jerseyClubs(p, hof).some(c => c.teamId === teamId);
  const peak = Math.max(0, ...p.seasons.filter(s => s.teamId === teamId).map(s => s.ovr));
  const honours = awardsAt(p, teamId).length > 0;
  return deserved || peak >= 78 || honours || seasons >= 6 ? { seasons, deserved } : null;
}
/** Your club's retired greats whose numbers could go up and are not up yet (and you have not passed on). Worked
 *  out from the players themselves, so it covers everyone who ever retired from the club, before this existed too. */
export function jerseyChoices(save: Save): Player[] {
  const t = save.teams[save.userTeamId];
  if (!t) return [];
  const up = new Set((t.retired ?? []).map(r => r.playerId));
  const passed = new Set(save.jerseyPassed ?? []);
  const hof = new Set(save.hallOfFame.map(h => h.playerId));
  return Object.values(save.players)
    .filter(p => p.retired && !up.has(p.id) && !passed.has(p.id) && jerseyCandidate(p, t.id, hof.has(p.id)))
    .sort((a, b) => (b.seasons.at(-1)?.year ?? 0) - (a.seasons.at(-1)?.year ?? 0));
}
/** Yes: his number goes up, the club pays for the night, and the fans and the room love it. */
export function honorJersey(save: Save, playerId: number): string | null {
  const off = save.offseason, p = save.players[playerId], t = save.teams[save.userTeamId];
  if (!p || !jerseyChoices(save).some(x => x.id === playerId)) return null;
  if (save.credits < JERSEY_COST) return `A ceremony costs ${JERSEY_COST} credits.`;
  save.credits -= JERSEY_COST;
  (t.retired ??= []).push({ num: p.num, playerId: p.id, name: p.name, year: save.year, seasons: p.seasons.filter(s => s.teamId === t.id).length });
  for (const id of t.roster) { const q = save.players[id]; if (q && q.num === p.num) freshNumber(save, t.id, q); }
  save.fans = Math.min(100, save.fans + 3);
  for (const id of t.roster) { const q = save.players[id]; if (q) q.morale = Math.min(100, q.morale + 2); }
  if (off) { (off.jerseys ??= []).push(playerId); off.log.push(`The ${t.name} retire #${p.num} for ${p.name}.`); }
  pushNews(save, 'team', `The ${t.name} retire #${p.num}: ${p.name}'s number goes to the rafters.`, true, true);
  return null;
}
/** Not this time. */
export function passJersey(save: Save, playerId: number): void {
  const list = (save.jerseyPassed ??= []);
  if (!list.includes(playerId)) list.push(playerId);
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
