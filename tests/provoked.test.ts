import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { provokedFight, rivalry } from '../src/core/org/rivalry';
import { Rng } from '../src/core/rng';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 12, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 2, new Rng(save.rng));
  return save;
}

describe('a rivalry game boils over after a poster or a crossover', () => {
  test('only against the rival, far likelier when it is hot, and not twice a season', () => {
    const save = mk();
    const r = rivalry(save), me = save.teams[save.userTeamId];
    const other = save.teams.find(t => t.id !== me.id && t.id !== r.teamId)!;
    const vs = (opp: number) => ({ id: 1, week: 3, homeId: me.id, awayId: opp, played: false }) as unknown as Save['schedule'][number];
    const by = me.lineup[0];
    for (const p of [...me.roster, ...save.teams[r.teamId].roster, ...other.roster]) save.players[p].trait = 'Quiet Pro';
    const rate = (opp: number) => { let n = 0; for (let i = 0; i < 2000; i++) if (provokedFight(save, vs(opp), new Rng(i + 1), by)) n++; return n / 2000; };
    expect(rate(other.id)).toBe(0);
    r.heat = 30; const cool = rate(r.teamId);
    r.heat = 70; const hot = rate(r.teamId);
    expect(cool).toBeGreaterThan(0.13); expect(cool).toBeLessThan(0.23);
    expect(hot).toBeGreaterThan(cool);
    r.lastFight = { year: save.year, week: 1 };
    expect(rate(r.teamId)).toBe(0);
  });
});
