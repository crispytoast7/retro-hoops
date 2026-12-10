import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { coachName, coyRace } from '../src/core/org/coy';
import { emptyStats } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 3, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 0, new Rng(save.rng));
  return save;
}

describe('coach of the year', () => {
  test('a stacked team winning as expected loses it to a club that did more with less', () => {
    const save = mk();
    const me = save.teams[save.userTeamId], dark = save.teams[5];
    for (const t of save.teams) { t.record = { ...t.record, w: 7, l: 7 }; t.history.push({ year: save.year - 1, w: 7, l: 7, playoff: 'none' }, { year: save.year, w: 7, l: 7, playoff: 'none' }); }
    save.expect = { year: save.year, pct: save.teams.map(() => 0.5) };
    // you: picked to win it all, and did (13-1, same as last year)
    save.expect.pct[me.id] = 0.76; me.record.w = 13; me.record.l = 1; me.history[me.history.length - 2] = { year: save.year - 1, w: 13, l: 1, playoff: 'champ' };
    me.history[me.history.length - 1].playoff = 'champ';
    // a dark horse: picked last, 10-4, up from 3-11, carried by new players
    save.expect.pct[dark.id] = 0.25; dark.record.w = 10; dark.record.l = 4; dark.history[dark.history.length - 2] = { year: save.year - 1, w: 3, l: 11, playoff: 'none' };
    for (const id of dark.roster) { const p = save.players[id]; p.tenure = 1; p.season = { ...emptyStats(), gp: 14, pts: 140, drb: 40, ast: 30 }; }
    for (const id of me.roster) { const p = save.players[id]; p.tenure = 4; p.season = { ...emptyStats(), gp: 14, pts: 160, drb: 40, ast: 30 }; }
    let mine = 0;
    for (let i = 0; i < 50; i++) if (coyRace(save, new Rng(i + 1))[0].teamId === me.id) mine++;
    expect(mine).toBe(0);
    expect(coyRace(save, new Rng(1))[0].teamId).toBe(dark.id);
  });

  test('every club has a coach with a name, the same one every time', () => {
    const save = mk();
    const t = save.teams[4];
    const a = coachName(save, t);
    expect(a.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(coachName(save, t)).toBe(a);
    expect(coachName(save, save.teams[save.userTeamId])).toBe('Test Coach');
  });
});
