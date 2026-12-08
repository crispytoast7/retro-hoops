import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { askingPrice, dealMeter, evaluateTrade, shopPick, validateTrade } from '../src/core/gm/trade';
import { pickOutlook } from '../src/core/org/mockdraft';
import type { TradeOffer } from '../src/core/gm/trade';
import { ovr } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { CALENDARS } from '../src/core/season/calendar';

function mk() {
  const save = newLeague({ seed: 12, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.classic });
  chooseTeam(save, 2, new Rng(save.rng));
  return save;
}

describe('buying a player', () => {
  test('what it would take: every deal is valid and his club says yes, cheapest first', () => {
    const save = mk();
    const others = save.teams.filter(t => t.id !== save.userTeamId).flatMap(t => t.roster).map(id => save.players[id]).filter(p => p.contract.years > 0);
    let asked = 0, priced = 0;
    for (const p of others.sort((a, b) => ovr(b) - ovr(a)).slice(0, 40)) {
      asked++;
      const { offers: asks, blocker } = askingPrice(save, p.id);
      if (asks.length) priced++;
      // no deal always comes with a reason
      else expect(blocker).toBeTruthy();
      for (const o of asks) {
        expect(o.aId).toBe(p.teamId);
        expect(o.aGives.players).toEqual([p.id]);
        expect(validateTrade(save, o)).toBeNull();
        expect(evaluateTrade(save, o, o.aId).accept).toBe(true);
      }
    }
    expect(priced).toBeGreaterThan(0);
    // never for your own players
    expect(askingPrice(save, save.teams[save.userTeamId].roster[0]).offers).toEqual([]);
  });

  test('the deal meter reads a yes exactly when they would say yes, and way off for nothing', () => {
    const save = mk();
    const me = save.teams[save.userTeamId];
    const star = save.teams.filter(t => t.id !== me.id).flatMap(t => t.roster).map(id => save.players[id]).sort((a, b) => ovr(b) - ovr(a))[0];
    const nothing: TradeOffer = { aId: star.teamId!, bId: me.id, aGives: { players: [star.id], picks: [] }, bGives: { players: [], picks: [] } };
    expect(dealMeter(evaluateTrade(save, nothing, star.teamId!))).toBe(0);
    const ask = askingPrice(save, star.id).offers[0];
    if (ask) expect(dealMeter(evaluateTrade(save, ask, star.teamId!))).toBe(3);
  });

  test('a draft pick can be shopped, and every pick says how it looks', () => {
    const save = mk();
    const me = save.teams[save.userTeamId];
    let offers = 0;
    for (const pk of me.picks) {
      const o = pickOutlook(save, pk);
      expect(['EARLY', 'MID', 'LATE']).toContain(o.word);
      if (pk.year === save.year) expect(o.slot).toBeGreaterThan(0);
      for (const off of shopPick(save, pk)) {
        offers++;
        expect(off.bGives).toEqual({ players: [], picks: [pk] });
        expect(validateTrade(save, off)).toBeNull();
        expect(evaluateTrade(save, off, off.aId).accept).toBe(true);
      }
    }
    expect(offers).toBeGreaterThan(0);
  });
});
