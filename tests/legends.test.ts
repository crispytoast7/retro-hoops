import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { REP_FOR_STARS, canHire, hireStaff } from '../src/core/org/economy';
import { legendsApply } from '../src/core/org/legends';
import { Rng } from '../src/core/rng';
import type { Player, Save } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 21, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 5, new Rng(save.rng));
  return save;
}
const star = (save: Save, p: Player, teamId: number, n: number) => {
  p.seasons = Array.from({ length: n }, (_, i) => ({ year: i + 1, teamId, age: 25 + i, ovr: 86, stats: { ...p.season, pts: 1500 } }));
  p.retired = true; p.teamId = null;
};

describe('legends come back to coach', () => {
  test('only somebodies apply; your own come back more often; and coaching is a gamble', () => {
    const save = mk();
    const ids = save.teams.flatMap(t => t.roster).slice(0, 120);
    // nobodies never apply
    expect(legendsApply(save, ids.slice(0, 20).map(id => { const p = save.players[id]; p.seasons = []; return id; }), new Rng(1)).length).toBe(0);
    let theirs = 0, ours = 0;
    const stars: number[] = [];
    for (let k = 0; k < 40; k++) {
      const a = save.players[ids[k * 2]], b = save.players[ids[k * 2 + 1]];
      star(save, a, (save.userTeamId + 1) % 16, 8); star(save, b, save.userTeamId, 8);
      const got = legendsApply(save, [a.id, b.id], new Rng(100 + k));
      theirs += got.filter(s => !s.legend!.ours).length; ours += got.filter(s => s.legend!.ours).length;
      stars.push(...got.map(s => s.stars));
    }
    expect(ours).toBeGreaterThan(theirs);
    expect(Math.min(...stars)).toBe(1);
    expect(Math.max(...stars)).toBeGreaterThanOrEqual(4);
  });

  test('an unknown legend needs a three-star reputation whatever he turns out to be; hiring him reveals it and brings the fans', () => {
    const save = mk();
    const p = save.players[save.teams[save.userTeamId].roster[0]];
    star(save, p, save.userTeamId, 9);
    let s = null;
    for (let k = 0; k < 50 && !s; k++) s = legendsApply(save, [p.id], new Rng(k))[0] ?? null;
    expect(s).toBeTruthy();
    s!.stars = 5;
    save.staffPool.push(s!);
    save.coach.rep = REP_FOR_STARS[3]; save.credits = 50;
    expect(canHire(save, s!)).toBeNull();
    const fans = save.fans;
    expect(hireStaff(save, s!.id)).toBeNull();
    expect(s!.legend!.known).toBe(true);
    expect(save.fans).toBeGreaterThan(fans);
    // once known, he is judged like anyone else
    save.coach.rep = REP_FOR_STARS[3];
    expect(canHire(save, s!)).toContain('reputation');
  });
});
