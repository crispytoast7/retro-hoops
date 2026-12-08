import { describe, expect, test } from 'vitest';
import { announce } from '../src/game/announcer';
import { fireOf, heatAfterMoment, heatAfterRun, heatLevel } from '../src/game/heat';

describe('heat', () => {
  test('scoring heats you up, two big ones in a row and you are on fire, a miss cools you off', () => {
    let h = 0;
    h = heatAfterMoment(h, 2, false); expect(heatLevel(h)).toBe(1);
    h = heatAfterMoment(h, 3, true); expect(heatLevel(h)).toBe(2);
    expect(fireOf(h)).toBe(1);
    h = heatAfterMoment(h, 2, true); expect(heatLevel(h)).toBe(3);
    expect(fireOf(h)).toBe(2);
    h = heatAfterMoment(h, 0, false); expect(heatLevel(h)).toBeLessThan(2);
    expect(heatAfterMoment(50, 0, false)).toBe(20);
  });
  test('a run by the other side drains it; a close stretch does not', () => {
    expect(heatAfterRun(60, 2, 12)).toBe(45);
    expect(heatAfterRun(60, 6, 10)).toBe(60);
    expect(heatAfterRun(5, 0, 20)).toBe(0);
  });
});

describe('the announcer', () => {
  const base = { points: 2, clutch: false, lead: 4, seed: 1, scorer: { name: 'Angelo Phan', pts: 12, tpm: 1, tpa: 2 } };
  test('calls the play, with no "oh"', () => {
    expect(announce({ ...base, highlights: ['posterdunk', 'dunk'] })!.big).toBe('PUT HIM ON A POSTER!');
    expect(announce({ ...base, highlights: ['ankles'] })!.big).toBe('PUT HIM ON SKATES!');
    expect(announce({ ...base, points: 3, highlights: ['andone'] })!.big).toBe('AND ONE!');
    expect(announce({ ...base, points: 3, highlights: ['three', 'perfect'] })!.big).toBe('NOTHING BUT NET!');
    for (let seed = 0; seed < 6; seed++) for (const hl of [['dunk'], ['three'], []]) {
      const c = announce({ ...base, seed, points: hl[0] === 'three' ? 3 : 2, highlights: hl })!;
      expect(c.big.startsWith('OH')).toBe(false);
      expect(c.caption).toContain('PHAN');
    }
  });
  test('says how his night is going, and the score when it is late and close', () => {
    expect(announce({ ...base, points: 3, highlights: ['three'], scorer: { name: 'A Phan', pts: 15, tpm: 4, tpa: 5 } })!.caption).toContain('4 FOR 5 FROM DEEP');
    expect(announce({ ...base, highlights: [], scorer: { name: 'A Phan', pts: 24, tpm: 0, tpa: 0 } })!.caption).toContain('HE HAS 24');
    expect(announce({ ...base, clutch: true, lead: 0, highlights: [] })!.caption).toContain('TIE GAME');
    expect(announce({ ...base, clutch: true, lead: 1, highlights: [] })!.caption).toContain('AND THE LEAD');
  });
  test('nothing to call on an empty trip', () => {
    expect(announce({ ...base, points: 0, highlights: ['ankles'] })).toBeNull();
  });
});
