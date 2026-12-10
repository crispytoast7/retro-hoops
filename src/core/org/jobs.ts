// Job offers: now and then, after a good season, another club calls. Rare by design: most summers nobody
// rings, and never more than two clubs at once. A bigger club wants a winner; a struggling one wants a
// turnaround and pays a signing bonus for it. Staying put is a choice too, and the owner notices.
import { teamStrength } from '../gm/value';
import type { Rng } from '../rng';
import type { Save, TeamSeason } from '../types';
import { FACILITY_KEYS } from '../types';
import { FACILITY_COST } from './economy';
const FACILITY_MAX = FACILITY_COST.length - 1;
import { bumpFans, bumpOwner, takeJob } from './people';
import { pushNews, teamName } from './economy';

export interface JobOffer { teamId: number; kind: 'bigger' | 'rebuild'; bonus: number; pitch: string }

export function makeJobOffers(save: Save, rng: Rng, finish: TeamSeason['playoff']): JobOffer[] {
  if (save.fired || finish === 'none') return [];
  const me = save.teams[save.userTeamId], c = save.coach;
  const others = save.teams.filter(t => t.id !== me.id);
  const offers: JobOffer[] = [];
  const deep = finish === 'champ' || finish === 'F';
  // a bigger club, for a coach with a name
  if (c.rep >= 45 && rng.chance(deep ? 0.3 : 0.15)) {
    const better = others.filter(t => t.prestige > me.prestige + 8).sort((a, b) => b.prestige - a.prestige).slice(0, 4);
    if (better.length) {
      const t = rng.pick(better);
      offers.push({ teamId: t.id, kind: 'bigger', bonus: 0, pitch: finish === 'champ' ? 'They want the coach who just won it all.' : `They watched you win ${me.record.w} games and want that for themselves.` });
    }
  }
  // a struggling club, for a coach who has shown he can build
  const weakNow = others.filter(t => teamStrength(save, t) < teamStrength(save, me)).length < others.length / 2;
  if ((finish === 'champ' || weakNow) && rng.chance(0.2)) {
    const t = rng.pick(others.slice().sort((a, b) => teamStrength(save, a) - teamStrength(save, b)).slice(0, 3));
    if (t && !offers.some(o => o.teamId === t.id)) offers.push({ teamId: t.id, kind: 'rebuild', bonus: 6 + rng.int(0, 4), pitch: rng.pick(['Turn us around and they will name a street after you.', 'Nobody expects anything here. That is the fun part.', 'They have a young core and nobody to teach it.']) });
  }
  return offers;
}

/** What the new club expects, in a line. */
export const offerExpectation = (o: JobOffer): string => (o.kind === 'bigger' ? 'Expectations: high. Their owner wants a deep playoff run.' : 'Expectations: low. Their owner wants to see progress.');

/** What comes with the job, besides the club: for a bigger club, better buildings and better pay; for a rebuild, a bonus and a pick. */
export const BIGGER_PAY = 0.2;
export function offerPerks(o: JobOffer): string[] {
  return o.kind === 'bigger'
    ? ['Every building one level up, freshly repaired', `+${Math.round(BIGGER_PAY * 100)}% pay for every game you coach here`]
    : [`Signing bonus: ◉ +${o.bonus} credits`, 'An extra first-round pick in next year\'s draft', 'Titles here count 1.5x for your legacy'];
}

export function acceptOffer(save: Save, o: JobOffer): void {
  takeJob(save, o.teamId, false);
  save.credits += o.bonus;
  const t = save.teams[o.teamId], stop = save.coach.stops[save.coach.stops.length - 1];
  if (o.kind === 'bigger') {
    for (const k of FACILITY_KEYS) { const f = t.facilities[k]; if (f) { f.level = Math.min(FACILITY_MAX, f.level + 1); f.condition = 100; } }
    if (stop) stop.payBoost = BIGGER_PAY;
  } else {
    // the owner buys an extra first-round pick for next year, from a club in the middle of the table
    const year = save.year + 1;
    const sellers = save.teams.filter(x => x.id !== t.id).sort((a, b) => teamStrength(save, b) - teamStrength(save, a)).slice(4, 10);
    for (const s of sellers) {
      const i = s.picks.findIndex(p => p.year === year && p.round === 1);
      if (i >= 0) { const [pk] = s.picks.splice(i, 1); t.picks.push(pk); pushNews(save, 'draft', `The ${t.name} get the ${s.name}' first-round pick for next year's draft, part of the deal that brought ${save.coach.name} in.`, true); break; }
    }
  }
  if (save.offseason) { save.offseason.offers = []; save.offseason.jobOffers = []; }
}
/** Turn them all down: the owner and fans like a coach who stays. */
export function stayPut(save: Save): void {
  const off = save.offseason;
  if (!off?.offers?.length) return;
  const names = off.offers.map(o => teamName(save.teams[o.teamId]));
  bumpOwner(save, 5); bumpFans(save, 3);
  const stop = save.coach.stops[save.coach.stops.length - 1];
  if (stop) stop.turnedDown = (stop.turnedDown ?? 0) + 1;
  pushNews(save, 'team', `${save.coach.name} turns down the ${names.join(' and the ')} to stay with the ${teamName(save.teams[save.userTeamId])}.`, true);
  off.offers = []; off.jobOffers = [];
}
