import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { BIGGER_PAY, acceptOffer, stayPut } from '../src/core/org/jobs';
import type { JobOffer } from '../src/core/org/jobs';
import { gameCredits } from '../src/core/org/economy';
import { MILESTONES } from '../src/core/org/legacy';
import { Rng } from '../src/core/rng';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 9, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 2, new Rng(save.rng));
  return save;
}

describe('job offers that are worth taking', () => {
  test('a bigger club: every building a level up, and more pay every game', () => {
    const save = mk();
    const t = save.teams.find(x => x.id !== save.userTeamId)!;
    const before = Object.fromEntries(Object.entries(t.facilities).map(([k, f]) => [k, f.level]));
    acceptOffer(save, { teamId: t.id, kind: 'bigger', bonus: 0, pitch: '' } as JobOffer);
    for (const [k, f] of Object.entries(t.facilities)) expect(f.level).toBe(Math.min(5, before[k] + 1));
    const res = { homeId: t.id, awayId: (t.id + 1) % 16, homeScore: 90, awayScore: 80 } as Parameters<typeof gameCredits>[1];
    const lines = gameCredits(save, res, [], false);
    const boost = lines.find(l => l.label === 'Big-club pay')!;
    const rest = lines.filter(l => l !== boost).reduce((s, l) => s + l.amount, 0);
    expect(boost.amount).toBeCloseTo(rest * BIGGER_PAY, 1);
  });

  test('a rebuild: the bonus and an extra first-round pick next year', () => {
    const save = mk();
    const t = save.teams.find(x => x.id !== save.userTeamId)!;
    const firsts = () => t.picks.filter(p => p.year === save.year + 1 && p.round === 1).length;
    const n = firsts(), credits = save.credits;
    acceptOffer(save, { teamId: t.id, kind: 'rebuild', bonus: 7, pitch: '' } as JobOffer);
    expect(save.credits).toBe(credits + 7);
    expect(firsts()).toBe(n + 1);
    // the pick came from another club: no pick was invented
    const all = save.teams.flatMap(x => x.picks).filter(p => p.year === save.year + 1 && p.round === 1);
    expect(all.length).toBe(16);
  });

  test('staying put is counted, and five seasons after it makes a franchise icon', () => {
    const save = mk();
    save.offseason = { offers: [{ teamId: 5, kind: 'bigger', bonus: 0, pitch: '' }], jobOffers: [] } as unknown as Save['offseason'];
    stayPut(save);
    const stop = save.coach.stops[save.coach.stops.length - 1];
    expect(stop.turnedDown).toBe(1);
    const icon = MILESTONES.find(m => m.id === 'icon')!;
    expect(icon.done(save)).toBe(false);
    stop.from = 1;
    save.history = [1, 2, 3, 4, 5].map(year => ({ year, userTeamId: stop.teamId, userW: 8, userL: 6, userPlayoff: 'none' } as unknown as Save['history'][number]));
    expect(icon.done(save)).toBe(true);
  });
});
