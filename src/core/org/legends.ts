// Legends come back: some great players want to coach when they retire. Their name sells
// tickets, but nobody knows if they can coach until they are on your bench: some are brilliant,
// plenty are not. How they were as players (a Leader, a Diva) is the only hint.
import type { Player, Save, StaffMember } from '../types';
import type { Rng } from '../rng';
import { careerStats } from '../ratings';
import { pushNews } from './economy';
import { bumpFans } from './people';


const GOOD: Player['trait'][] = ['Leader', 'Quiet Pro', 'Hard Worker'];
const BAD: Player['trait'][] = ['Diva', 'Lazy', 'Hothead', 'Mercenary'];

/** Was he somebody? Peak, awards, the Hall, years with your club. */
function legendLine(save: Save, p: Player): { line: string; ours: boolean } | null {
  const peak = Math.max(0, ...p.seasons.map(s => s.ovr));
  const hof = save.hallOfFame.some(h => h.playerId === p.id);
  const withUs = p.seasons.filter(s => s.teamId === save.userTeamId).length;
  const ours = withUs >= 4;
  const jersey = save.teams.some(t => t.retired?.some(r => r.playerId === p.id));
  if (!(hof || jersey || peak >= 82 || (ours && peak >= 74))) return null;
  const titles = save.teams.reduce((n, t) => n + t.titles.filter(y => p.seasons.some(s => s.year === y && s.teamId === t.id)).length, 0);
  const bits = [hof ? 'Hall of Famer' : jersey ? 'Number retired' : 'Former star', `${p.seasons.length} seasons`];
  if (titles) bits.push(`${titles} title${titles > 1 ? 's' : ''}`);
  bits.push(`${careerStats(p).pts} pts`);
  if (ours) bits.push(`${withUs} with you`);
  return { line: bits.join(' · '), ours };
}

/** His real coaching level: mostly luck, nudged by the kind of player he was. */
function coachingStars(p: Player, rng: Rng): number {
  const r = rng.next();
  let stars = r < 0.25 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : r < 0.9 ? 4 : 5;
  if (GOOD.includes(p.trait) && rng.chance(0.45)) stars++;
  if (BAD.includes(p.trait) && rng.chance(0.45)) stars--;
  return Math.max(1, Math.min(5, stars));
}

/** This summer's retirees who want to coach: into the staff pool, with the news if he is one of yours or in the Hall. */
export function legendsApply(save: Save, retiredIds: number[], rng: Rng): StaffMember[] {
  const out: StaffMember[] = [];
  for (const id of retiredIds) {
    const p = save.players[id];
    if (!p) continue;
    const who = legendLine(save, p);
    if (!who || !rng.chance(who.ours ? 0.55 : 0.3)) continue;
    const role = p.ratings.sht + p.ratings.pas >= p.ratings.def * 2 ? 'OC' : 'DC';
    const hof = save.hallOfFame.some(h => h.playerId === p.id);
    const s: StaffMember = { id: save.nextId++, name: p.name, role, stars: coachingStars(p, rng), cost: hof ? 12 : 8, age: p.age, legend: { playerId: p.id, line: who.line, trait: p.trait, ours: who.ours } };
    out.push(s);
    if (who.ours || hof) pushNews(save, 'staff', `${p.name} wants to coach. ${who.ours ? 'The club legend' : 'The Hall of Famer'} is on the list of coordinators you can hire.`, who.ours);
  }
  return out;
}

/** A legend on your bench: the fans come out for him, and now you find out if he can coach. */
export function hireLegend(save: Save, s: StaffMember): string | null {
  if (!s.legend) return null;
  const was = !!s.legend.known;
  s.legend.known = true;
  bumpFans(save, s.legend.ours ? 6 : 3);
  if (was) return null;
  const verdict = s.stars >= 4 ? 'He can really coach.' : s.stars === 3 ? 'He knows what he is doing.' : s.stars === 2 ? 'The players love him. The tactics, less so.' : 'Great player. Not a coach.';
  pushNews(save, 'staff', `${s.name} takes his seat on the ${save.teams[save.userTeamId].name} bench. ${verdict}`, true);
  return `${verdict} (${s.stars}-star ${s.role === 'OC' ? 'offense' : 'defense'})${s.legend.ours ? ' Homecoming: fans +6.' : ' Fans +3.'}`;
}
