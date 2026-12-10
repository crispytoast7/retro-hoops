import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { Rng } from '../src/core/rng';
import { advance } from '../src/core/season/flow';
import { userGame } from '../src/core/season/schedule';
import type { Save } from '../src/core/types';

function mk(seed: number): Save {
  const save = newLeague({ seed, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 15, new Rng(save.rng)); // the best roster: it would usually win a simmed game
  return save;
}
const iWon = (save: Save, id: number) => { const g = save.schedule.find(x => x.id === id)!; const home = g.homeId === save.userTeamId; return home ? g.homeScore! > g.awayScore! : g.awayScore! > g.homeScore!; };

describe('walking out of a game', () => {
  test('left while behind: finished without you, and always a loss', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const save = mk(seed), g = userGame(save)!;
      save.liveGame = { gameId: g.id, me: 20, them: 34 };
      const posts = advance(save, new Rng(seed * 7), 'simGame');
      expect(posts.length).toBe(1);
      expect(iWon(save, g.id)).toBe(false);
      expect(save.liveGame).toBeUndefined();
      expect(save.news.some(n => n.text.includes('You left the game'))).toBe(true);
    }
  });
  test('left while ahead: the sim decides, at simmed pay', () => {
    let wins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const save = mk(seed), g = userGame(save)!;
      save.liveGame = { gameId: g.id, me: 30, them: 20 };
      advance(save, new Rng(seed * 7), 'simGame');
      if (iWon(save, g.id)) wins++;
    }
    expect(wins).toBeGreaterThan(0);
  });
});
