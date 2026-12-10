import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { chasesTonight, settleMarks, snapshotMarks } from '../src/core/org/marks';
import { applyRingNight, ringNightDue, ringWinners } from '../src/core/org/rings';
import { emptyStats } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 7, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 2, new Rng(save.rng));
  save.phase = 'regular';
  return save;
}

describe('milestone chase', () => {
  test('a player one good night from a round number is called; one two games away is not', () => {
    const save = mk();
    const p = save.players[save.teams[save.userTeamId].lineup[0]];
    p.injury = null;
    // 20 a game this season, 990 for his career: ten to go
    p.season = { ...emptyStats(), gp: 5, pts: 100 };
    p.seasons = [{ year: 0, teamId: save.userTeamId, age: 24, ovr: 80, stats: { ...emptyStats(), gp: 40, pts: 890 } }];
    const c = chasesTonight(save).find(x => x.playerId === p.id && x.stat === 'pts');
    expect(c?.target).toBe(1000);
    expect(c?.need).toBe(10);
    // 950 career: 50 to go is two games away
    p.seasons[0].stats.pts = 850;
    expect(chasesTonight(save).some(x => x.playerId === p.id && x.stat === 'pts')).toBe(false);
  });

  test('getting there is news', () => {
    const save = mk();
    const p = save.players[save.teams[save.userTeamId].lineup[0]];
    p.season = { ...emptyStats(), gp: 5, pts: 100 };
    p.seasons = [{ year: 0, teamId: save.userTeamId, age: 24, ovr: 80, stats: { ...emptyStats(), gp: 40, pts: 890 } }];
    const chases = chasesTonight(save), before = snapshotMarks(save);
    p.season.pts += 24; p.season.gp++;
    const lines = settleMarks(save, before, chases);
    expect(lines.some(l => l.includes(`${p.name} reaches 1,000 career points`))).toBe(true);
    expect(save.news[0].text).toContain('MILESTONE');
  });
});

describe('ring night', () => {
  test('the first home game after a title, once', () => {
    const save = mk();
    const me = save.teams[save.userTeamId];
    const home = { id: 1, week: 1, homeId: me.id, awayId: (me.id + 1) % 16, played: false } as unknown as Save['schedule'][number];
    const away = { ...home, homeId: home.awayId, awayId: me.id };
    expect(ringNightDue(save, home)).toBe(false);
    me.titles.push(save.year - 1);
    expect(ringNightDue(save, away)).toBe(false);
    expect(ringNightDue(save, home)).toBe(true);
    const p = save.players[me.roster[0]];
    p.seasons.push({ year: save.year - 1, teamId: me.id, age: 25, ovr: 75, stats: emptyStats() });
    expect(ringWinners(save)).toContain(p.name);
    const fans = save.fans;
    applyRingNight(save);
    expect(save.fans).toBeGreaterThan(fans);
    expect(ringNightDue(save, home)).toBe(false);
  });
});
