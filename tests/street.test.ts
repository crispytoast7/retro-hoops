import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { charityDue, declineInvite, inviteKind, settleCharity, streetCrew, streetMine, streetOver, streetPoints, theirTrip } from '../src/core/org/street';
import { Rng } from '../src/core/rng';
import type { Save } from '../src/core/types';

describe('streetball', () => {
  test('first to 11, win by 2; buckets 1, deep shots 2', () => {
    expect(streetOver(11, 9)).toBe(true);
    expect(streetOver(11, 10)).toBe(false);
    expect(streetOver(13, 11)).toBe(true);
    expect(streetOver(10, 4)).toBe(false);
    expect(streetPoints(3, true)).toBe(2);
    expect(streetPoints(2, false)).toBe(1);
    expect(streetPoints(3, false)).toBe(1); // an and-one is still one bucket
    expect(streetPoints(0, false)).toBe(0);
  });

  test('three a side, and the locals score about as often as they should', () => {
    const save = newLeague({ seed: 5, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
    chooseTeam(save, 1, new Rng(save.rng));
    const mine = streetMine(save), crew = streetCrew(save);
    expect(mine.length).toBe(3);
    expect(crew.players.length).toBe(3);
    expect(crew.name.length).toBeGreaterThan(0);
    const rng = new Rng(4);
    const trips = Array.from({ length: 2000 }, () => theirTrip(rng, mine, crew.players));
    expect(trips.every(t => t === 0 || t === 1 || t === 2)).toBe(true);
    const rate = trips.filter(t => t > 0).length / trips.length;
    expect(rate).toBeGreaterThan(0.2); expect(rate).toBeLessThan(0.65);
  });

  test('the charity game comes as a summer invite: most summers, at camp, once, and a no is final', () => {
    const save = newLeague({ seed: 5, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
    chooseTeam(save, 1, new Rng(save.rng));
    expect(charityDue(save)).toBe(false); // not in the season
    save.phase = 'offseason';
    save.offseason = { step: 'draft' } as Save['offseason'];
    expect(charityDue(save)).toBe(false); // only at training camp
    save.offseason!.step = 'camp';
    // over many summers: most get one, some do not
    const year0 = save.year;
    let got = 0;
    for (let y = 1; y <= 200; y++) { save.year = y; if (inviteKind(save)) got++; }
    expect(got).toBeGreaterThan(90); expect(got).toBeLessThan(150);
    // a summer with one: play it, and it is done
    save.year = year0;
    while (!inviteKind(save)) save.year++;
    expect(charityDue(save)).toBe(true);
    const c = save.credits;
    settleCharity(save, true, 'Pier Kings');
    expect(save.credits).toBe(c + 3);
    expect(charityDue(save)).toBe(false);
    // the next summer with one: turn it down, and it does not come back
    save.year++;
    while (!inviteKind(save)) save.year++;
    expect(charityDue(save)).toBe(true);
    declineInvite(save);
    expect(charityDue(save)).toBe(false);
  });
});
