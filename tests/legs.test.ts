import { describe, expect, test } from 'vitest';
import { newLeague, genProspects } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { LEGS_EASY_MIN, legsOf, restLegs, wearLegs, withLegs } from '../src/core/org/people';
import { aiDraftChoice, foundSleeper, publicCeiling } from '../src/core/gm/draft';
import { prospectCeiling } from '../src/core/org/economy';
import { ovr } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import type { BoxLine, Save } from '../src/core/types';

function mk(): { save: Save; rng: Rng } {
  const save = newLeague({ seed: 12, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  const rng = new Rng(save.rng);
  chooseTeam(save, 2, rng);
  return { save, rng };
}
const line = (playerId: number, min: number) => ({ playerId, min } as BoxLine);

describe('tired legs', () => {
  test('heavy minutes wear legs down, a normal night does not, and a week brings them back', () => {
    const { save } = mk();
    const me = save.teams[save.userTeamId];
    const [a, b] = me.lineup;
    wearLegs(save, me, [line(a, 48), line(b, LEGS_EASY_MIN)]);
    expect(legsOf(save.players[a])).toBeLessThan(100);
    expect(legsOf(save.players[b])).toBe(100);
    for (let i = 0; i < 6; i++) wearLegs(save, me, [line(a, 48)]);
    expect(legsOf(save.players[a])).toBeLessThan(50);
    expect(save.news.some(n => n.text.includes('running on empty'))).toBe(true);
    const low = legsOf(save.players[a]);
    restLegs(save);
    expect(legsOf(save.players[a])).toBeGreaterThan(low);
  });
  test('tired players play worse', () => {
    const { save } = mk();
    const p = save.players[save.teams[save.userTeamId].lineup[0]];
    expect(withLegs(p)).toBe(p);
    p.legs = 40;
    expect(ovr(withLegs(p))).toBeLessThan(ovr(p));
  });
});

describe('second-round sleepers', () => {
  test('the other clubs cannot see a sleeper; your scouts can', () => {
    const { save, rng } = mk();
    let sleepers = 0;
    for (let k = 0; k < 6; k++) {
      const ids = genProspects(save, rng);
      for (const id of ids) {
        const p = save.players[id];
        if (!p.sleeper) continue;
        sleepers++;
        expect(publicCeiling(p)).toBe(p.potential - p.sleeper);
        // unscouted, the user's range is no wiser than the league's
        const c = prospectCeiling(save, p);
        expect(c.known).toBe(false);
        expect((c.lo + c.hi) / 2).toBeLessThan(p.potential - p.sleeper / 2);
        expect(foundSleeper(p)).toBe(false);
        p.scouted = true;
        expect(foundSleeper(p)).toBe(true);
        expect(prospectCeiling(save, p).hi).toBe(p.potential);
      }
    }
    // a few in every class
    expect(sleepers).toBeGreaterThanOrEqual(6);
  });
  test('the AI drafts on the public ceiling', () => {
    const { save, rng } = mk();
    const ids = genProspects(save, rng);
    save.offseason = { prospects: ids } as any;
    const s = ids.map(id => save.players[id]).find(p => p.sleeper)!;
    expect(s).toBeTruthy();
    // the same prospect without the hidden upside is drafted no differently
    const pickWith = aiDraftChoice(save, 0, new Rng(5));
    const real = s.potential;
    s.potential = publicCeiling(s); const hidden = s.sleeper; delete s.sleeper;
    const pickWithout = aiDraftChoice(save, 0, new Rng(5));
    s.potential = real; s.sleeper = hidden;
    expect(pickWith).toBe(pickWithout);
  });
});
