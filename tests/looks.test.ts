import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import {
  COURTS, DECORS, FLOOR_COST, LOGOS, PATTERNS, courtFor, courtStyle, decorOf, setFloor, floorFree, floorParts, myFloor, presetFor, logoChoice, patternOf, patternOk, pickDecor, pickLogo, prog, woodOk,
} from '../src/core/org/progress';
import { LOGO_ART } from '../src/game/render';
import { Rng } from '../src/core/rng';
import { CALENDARS } from '../src/core/season/calendar';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 7, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.classic });
  chooseTeam(save, 1, new Rng(save.rng));
  return save;
}

describe('your own floor', () => {
  test('only earned woods and patterns; earned floors are free, a new mix costs once', () => {
    const s = mk();
    s.credits = 10;
    expect(woodOk(s, 'classic')).toBe(true);
    expect(woodOk(s, 'gold')).toBe(false);
    expect(patternOk(s, 'planks')).toBe(true);
    expect(patternOk(s, 'neon')).toBe(false);
    expect(setFloor(s, 'gold', 'planks')).toMatch(/locked/);
    expect(setFloor(s, 'classic', 'neon')).toMatch(/locked/);
    expect(s.credits).toBe(10);
    // earn the stripes floor (two seasons): honey with stripes is that floor, so it is free
    s.coach.seasons = 2;
    expect(floorFree(s, 'honey', 'stripes')).toBe(true);
    expect(setFloor(s, 'honey', 'stripes')).toBeNull();
    expect(s.credits).toBe(10);
    expect(courtStyle(s).id).toBe('stripes');
    // maple with stripes is a new floor: the crew charges once
    expect(floorFree(s, 'classic', 'stripes')).toBe(false);
    expect(setFloor(s, 'classic', 'stripes')).toBeNull();
    expect(s.credits).toBe(10 - FLOOR_COST);
    expect(courtStyle(s).id).toBe('custom');
    expect(courtFor(s, s.userTeamId).design.stripes).toBe(true);
    expect(setFloor(s, 'classic', 'stripes')).toMatch(/floor you have/);
    // going back to an earned floor and then to the one you paid for costs nothing
    expect(setFloor(s, 'classic', 'planks')).toBeNull();
    expect(courtStyle(s).id).toBe('classic');
    expect(setFloor(s, 'classic', 'stripes')).toBeNull();
    expect(s.credits).toBe(10 - FLOOR_COST);
    expect(myFloor(s)).toEqual({ wood: 'classic', pattern: 'stripes' });
    s.credits = 1;
    expect(setFloor(s, 'honey', 'planks')).toMatch(/credits/);
  });
  test('every finished floor reads back as its own wood and pattern', () => {
    for (const c of COURTS) { const f = floorParts(c); expect(presetFor(f.wood, f.pattern)?.id).toBe(c.id); }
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
