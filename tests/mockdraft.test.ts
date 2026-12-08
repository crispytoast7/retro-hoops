import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { doChores, scoutTargets } from '../src/core/org/chores';
import { inRange, lotteryOdds, mockDraft, projectedPicks } from '../src/core/org/mockdraft';
import { prog } from '../src/core/org/progress';
import { Rng } from '../src/core/rng';
import { CALENDARS, cal } from '../src/core/season/calendar';
import type { Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 7, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.classic });
  chooseTeam(save, 1, new Rng(save.rng));
  return save;
}

describe('mock draft and scouting', () => {
  test('the worst record projects to the first pick, with the lottery in play', () => {
    const save = mk();
    for (const t of save.teams) t.record.w = 5, t.record.l = 2;
    const me = save.teams[save.userTeamId];
    me.record.w = 0; me.record.l = 7;
    const picks = projectedPicks(save);
    expect(picks[0]).toMatchObject({ overall: 1, round: 1, lottery: true });
    expect(picks.some(pk => pk.round === 2 && pk.overall === 17)).toBe(true);
  });

  test('every prospect gets a distinct spot, and a pick has prospects in range', () => {
    const save = mk();
    const rank = mockDraft(save, save.draftClass);
    expect(new Set(rank.values()).size).toBe(save.draftClass.length);
    const picks = projectedPicks(save);
    expect(save.draftClass.some(id => inRange(rank.get(id)!, picks))).toBe(true);
  });

  test('the assistant keeps the reports until the deadline, then scouts only near your picks', () => {
    const save = mk();
    save.scoutPoints = 6;
    prog(save).seen.push('practice_done');
    save.coach.w = 10; // scouting is open
    save.week = 1;
    expect(scoutTargets(save)).toEqual([]);
    doChores(save, 'scout');
    expect(save.scoutPoints).toBe(6);
    save.week = cal(save).deadlineWeek + 1;
    const targets = scoutTargets(save);
    expect(targets.length).toBeGreaterThan(0);
    const rank = mockDraft(save, save.draftClass), picks = projectedPicks(save);
    expect(targets.every(p => inRange(rank.get(p.id)!, picks))).toBe(true);
    doChores(save, 'scout');
    expect(save.scoutPoints).toBe(Math.max(0, 6 - targets.length));
  });

  test('lottery odds: the worst record has a quarter of the balls, and the odds add up', () => {
    const save = mk();
    save.teams.forEach((t, i) => { t.record.w = i; t.record.l = 15 - i; });
    const all = save.teams.map(t => lotteryOdds(save, t.id));
    const inIt = all.filter((o): o is { first: number; top3: number } => !!o);
    expect(inIt.length).toBe(8);
    expect(inIt.reduce((a, o) => a + o.first, 0)).toBeCloseTo(1, 6);
    expect(inIt.reduce((a, o) => a + o.top3, 0)).toBeCloseTo(3, 6);
    expect(lotteryOdds(save, save.teams[0].id)!.first).toBeCloseTo(0.25, 6);
    expect(Math.max(...inIt.map(o => o.top3))).toBeLessThan(1);
    // a playoff club is not in it
    expect(lotteryOdds(save, save.teams[15].id)).toBeNull();
  });
});
