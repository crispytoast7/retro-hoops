import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import {
  COURTS, DECORS, FLOOR_COST, LOGOS, PATTERNS, courtFor, courtStyle, decorOf, layFloor, logoChoice, patternOf, patternOk, pickDecor, pickLogo, prog, woodOk,
} from '../src/core/org/progress';
import { LOGO_ART } from '../src/game/render';
import { Rng } from '../src/core/rng';
import { CALENDARS } from '../src/core/season/calendar';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 7, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.full });
  chooseTeam(save, 1, new Rng(save.rng));
  return save;
}

describe('your own floor', () => {
  test('only earned woods and patterns, and it costs the floor crew', () => {
    const s = mk();
    s.credits = 10;
    expect(woodOk(s, 'classic')).toBe(true);
    expect(woodOk(s, 'gold')).toBe(false);
    expect(patternOk(s, 'planks')).toBe(true);
    expect(patternOk(s, 'neon')).toBe(false);
    expect(layFloor(s, 'gold', 'planks')).toMatch(/locked/);
    expect(layFloor(s, 'classic', 'neon')).toMatch(/locked/);
    expect(s.credits).toBe(10);
    // earn the stripes floor (two seasons): stripes on maple is now yours to lay
    s.coach.seasons = 2;
    expect(layFloor(s, 'classic', 'stripes')).toBeNull();
    expect(s.credits).toBe(10 - FLOOR_COST);
    expect(courtStyle(s).id).toBe('custom');
    expect(courtFor(s, s.userTeamId).design.stripes).toBe(true);
    // laying the same floor again is not charged
    expect(layFloor(s, 'classic', 'stripes')).toMatch(/floor you have/);
    s.credits = 1;
    expect(layFloor(s, 'classic', 'planks')).toMatch(/credits/);
  });
  test('every floor has a known pattern', () => {
    for (const c of COURTS) expect(PATTERNS.map(p => p.id)).toContain(patternOf(c));
  });
});

describe('center-court logo', () => {
  test('bought once, then free; the crown needs a title', () => {
    const s = mk();
    s.credits = 6;
    expect(logoChoice(s)).toBe('letters');
    expect(pickLogo(s, 'flame')).toBeNull();
    expect(s.credits).toBe(3);
    expect(courtFor(s, s.userTeamId).design.logo).toBe('flame');
    expect(pickLogo(s, 'letters')).toBeNull();
    expect(courtFor(s, s.userTeamId).design.logo).toBeUndefined();
    expect(pickLogo(s, 'flame')).toBeNull();
    expect(s.credits).toBe(3);
    s.credits = 50;
    expect(pickLogo(s, 'crown')).toMatch(/Locked/);
    s.coach.titles = 1;
    expect(pickLogo(s, 'crown')).toBeNull();
    // other clubs keep their letters
    const other = (s.userTeamId + 1) % s.teams.length;
    expect(courtFor(s, other).design.logo).toBeUndefined();
  });
  test('every logo has art, and the art is square-cut', () => {
    for (const l of LOGOS) if (l.id !== 'letters') {
      const a = LOGO_ART[l.id];
      expect(a).toBeTruthy();
      expect(new Set(a.rows.map(r => r.length)).size).toBe(1);
      expect(a.rows.length).toBeLessThanOrEqual(16);
    }
  });
});

describe('building styles', () => {
  test('a style is bought once and then paints any building for free', () => {
    const s = mk();
    s.credits = 5;
    expect(decorOf(s, 'training')).toBe('auto');
    expect(pickDecor(s, 'training', 'team')).toBeNull();
    expect(s.credits).toBe(5 - DECORS.find(d => d.id === 'team')!.cost);
    expect(pickDecor(s, 'medical', 'team')).toBeNull();
    expect(s.credits).toBe(2);
    expect(decorOf(s, 'medical')).toBe('team');
    expect(pickDecor(s, 'store', 'marble')).toMatch(/credits/);
    expect(decorOf(s, 'store')).toBe('auto');
    expect(prog(s).decor!.owned).toEqual(['team']);
  });
});
