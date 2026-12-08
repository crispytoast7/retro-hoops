import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { Rng } from '../src/core/rng';
import { startLiveGame } from '../src/core/season/flow';
import type { LiveGame } from '../src/core/sim/api';

function play(seed: number, foul: boolean): { crunched: boolean; userTrips: number; defense: number; fouls: number; ftAfterFoul: boolean; finished: boolean } {
  const save = newLeague({ seed, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 4, new Rng(save.rng));
  const me = save.teams[save.userTeamId];
  const g = save.schedule.find(x => x.homeId === me.id || x.awayId === me.id)!;
  const live: LiveGame = startLiveGame(save, g, new Rng(seed * 31));
  let crunched = false, userTrips = 0, defense = 0, fouls = 0, ftAfterFoul = true, steps = 0, finished = false;
  while (steps++ < 2000) {
    if (!crunched && live.crunchDue()) { crunched = true; live.startCrunch(); }
    const st = live.next();
    if (st.kind === 'final') { finished = true; break; }
    if (st.kind === 'user') { if (crunched) userTrips++; live.simUser(); }
    else if (st.kind === 'defense') {
      defense++;
      expect(crunched).toBe(true);
      if (foul && st.userScore < st.oppScore) {
        fouls++;
        const r = live.defend('foul');
        // two free throws, and nothing else
        if (!r.text || r.points > 2) ftAfterFoul = false;
      } else live.defend('play');
    }
  }
  return { crunched, userTrips, defense, fouls, ftAfterFoul, finished };
}

describe('crunch time', () => {
  test('a close game goes live in the last two minutes: every trip is called, and the game still finishes', () => {
    let any = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = play(seed, seed % 2 === 0);
      expect(r.finished).toBe(true);
      if (!r.crunched) { expect(r.defense).toBe(0); continue; }
      any++;
      // both ends come to you: your own trips and theirs
      expect(r.userTrips + r.defense).toBeGreaterThanOrEqual(2);
      expect(r.ftAfterFoul).toBe(true);
    }
    // close games are common enough to see it most nights
    expect(any).toBeGreaterThan(5);
  });
});
