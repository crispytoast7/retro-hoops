import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { recordChases, recordTargets, settleRecords } from '../src/core/org/records';
import { Rng } from '../src/core/rng';
import { emptyStats } from '../src/core/ratings';

function mk() {
  const save = newLeague({ seed: 12, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 4, new Rng(save.rng));
  const me = save.teams[save.userTeamId];
  me.record.w = 5; me.record.l = 3; // eight games in, six to go
  const p = save.players[me.lineup[0]];
  p.season = { ...emptyStats(), gp: 8, pts: 180 };
  save.records['season.pts'] = { value: 200, playerId: 999999, name: 'Old Legend', year: 1, teamId: me.id };
  return { save, p };
}

describe('record watch', () => {
  test('a record in reach is a chase; one out of reach is not', () => {
    const { save, p } = mk();
    const c = recordChases(save);
    expect(c.length).toBe(1);
    expect(c[0]).toMatchObject({ playerId: p.id, key: 'season.pts', need: 21, holder: 'Old Legend' });
    p.season.pts = 100;
    expect(recordChases(save).length).toBe(0);
    // the game screen gets the number he needs tonight
    p.season.pts = 180;
    expect(recordTargets(save).find(t => t.playerId === p.id && t.stat === 'pts' && t.label.includes('SEASON'))?.need).toBe(21);
  });

  test('the chase makes the news once; breaking it makes a headline and rewrites the book', () => {
    const { save, p } = mk();
    p.season.pts = 190;
    const n0 = save.news.length;
    expect(settleRecords(save)).toEqual([]);
    expect(save.news.length).toBe(n0 + 1);
    expect(save.news[0].text).toContain('RECORD WATCH');
    settleRecords(save);
    expect(save.news.length).toBe(n0 + 1);
    p.season.pts = 205;
    const lines = settleRecords(save);
    expect(lines[0]).toContain('RECORD!');
    expect(save.records['season.pts']).toMatchObject({ value: 205, playerId: p.id });
    expect(save.news[0].big).toBe(true);
    // his own record is not a chase, and adding to it is not news
    p.season.pts = 230;
    expect(settleRecords(save)).toEqual([]);
    expect(save.records['season.pts'].value).toBe(230);
  });
});
