import { describe, expect, it } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { cal, isFinals } from '../src/core/season/calendar';

describe('the Championship is played, not simmed', () => {
  it('only Championship games count as finals', () => {
    const save = newLeague({ seed: 3, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
    const reg = cal(save).regWeeks;
    const base = { id: 1, day: 1, homeId: 0, awayId: 1, played: false };
    expect(isFinals(save, { ...base, week: reg })).toBe(false);
    expect(isFinals(save, { ...base, week: reg + 1, playoff: true })).toBe(false);
    expect(isFinals(save, { ...base, week: reg + 2, playoff: true })).toBe(false);
    expect(isFinals(save, { ...base, week: reg + 3, playoff: true })).toBe(true);
  });
});
