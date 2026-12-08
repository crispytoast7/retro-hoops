import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { revealFate } from '../src/core/org/draftlook';
import { ovr } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { CALENDARS } from '../src/core/season/calendar';

function mk() {
  const save = newLeague({ seed: 21, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.classic });
  chooseTeam(save, 3, new Rng(save.rng));
  return save;
}

describe('busts and steals', () => {
  test('some prospects bust, some blow past the scouts, most land close', () => {
    const fates: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const save = newLeague({ seed, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.classic });
      for (const id of save.draftClass) fates.push(save.players[id].fate!);
    }
    const busts = fates.filter(f => f <= -8).length / fates.length, steals = fates.filter(f => f >= 7).length / fates.length;
    expect(busts).toBeGreaterThan(0.04); expect(busts).toBeLessThan(0.11);
    expect(steals).toBeGreaterThan(0.04); expect(steals).toBeLessThan(0.11);
    expect(fates.filter(f => Math.abs(f) <= 2).length / fates.length).toBeGreaterThan(0.8);
  });

  test('the surprise shows over two summers, then is gone', () => {
    const save = mk();
    const id = save.draftClass.find(i => (save.players[i].fate ?? 0) >= 7)!;
    const p = save.players[id], ceil = p.potential, fate = p.fate!;
    // still in the draft class: nothing shows
    revealFate(save, p);
    expect(p.potential).toBe(ceil);
    save.draftClass = save.draftClass.filter(i => i !== id);
    revealFate(save, p);
    expect(p.potential).toBe(Math.min(99, ceil + Math.trunc(fate / 2)));
    expect(p.fateHalf).toBe(true);
    revealFate(save, p);
    expect(p.potential).toBe(Math.min(99, ceil + fate));
    expect(p.fate).toBeUndefined();
    revealFate(save, p);
    expect(p.potential).toBe(Math.min(99, ceil + fate));
  });

  test('a bust never drops below what he already is', () => {
    const save = mk();
    const id = save.draftClass.find(i => (save.players[i].fate ?? 0) <= -8)!;
    const p = save.players[id];
    save.draftClass = save.draftClass.filter(i => i !== id);
    revealFate(save, p); revealFate(save, p);
    expect(p.potential).toBeGreaterThanOrEqual(Math.min(ovr(p), p.potential));
    expect(p.potential).toBeGreaterThanOrEqual(ovr(p));
  });
});
