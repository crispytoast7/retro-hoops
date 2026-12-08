import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { acceptOffer, makeJobOffers, stayPut } from '../src/core/org/jobs';
import { MILESTONES, addToHall, hallEntry, legacyOf, newMilestones } from '../src/core/org/legacy';
import { Rng } from '../src/core/rng';
import type { Save } from '../src/core/types';

function mk(seed = 3): Save {
  const save = newLeague({ seed, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 2, new Rng(save.rng));
  return save;
}

describe('job offers', () => {
  test('rare: never after a missed playoffs, at most two, and most good summers nobody calls', () => {
    const save = mk();
    save.coach.rep = 70;
    const rng = new Rng(11);
    expect(Array.from({ length: 200 }, () => makeJobOffers(save, rng, 'none')).every(o => o.length === 0)).toBe(true);
    for (const finish of ['R1', 'F', 'champ'] as const) {
      const runs = Array.from({ length: 400 }, () => makeJobOffers(save, rng, finish));
      expect(runs.every(o => o.length <= 2)).toBe(true);
      const any = runs.filter(o => o.length).length / runs.length;
      expect(any, finish).toBeLessThan(0.5);
      expect(any, finish).toBeGreaterThan(0.05);
      for (const o of runs.flat()) { expect(o.teamId).not.toBe(save.userTeamId); if (o.kind === 'rebuild') expect(o.bonus).toBeGreaterThanOrEqual(6); }
    }
  });
  test('taking one moves you with the bonus; staying pleases the owner', () => {
    const save = mk();
    save.phase = 'offseason';
    save.offseason = { step: 'awards', draftOrder: [], draftIdx: 0, prospects: [], faDay: 1, userOffers: {}, retired: [], campSpent: 0, log: [], offers: [{ teamId: 5, kind: 'rebuild', bonus: 8, pitch: '' }] } as Save['offseason'];
    const owner = save.owner.approval;
    stayPut(save);
    expect(save.owner.approval).toBe(Math.min(100, owner + 5));
    expect(save.offseason!.offers).toEqual([]);
    const credits = save.credits;
    acceptOffer(save, { teamId: 5, kind: 'rebuild', bonus: 8, pitch: '' });
    expect(save.userTeamId).toBe(5);
    expect(save.credits).toBe(credits + 8);
    expect(save.coach.stops.length).toBe(2);
  });
});

describe('legacy', () => {
  test('a new coach is Unknown; wins, titles and milestones lift him, and each milestone is announced once', () => {
    const save = mk();
    expect(legacyOf(save).tier).toBe('Unknown');
    expect(newMilestones(save)).toEqual([]);
    save.coach.w = 120; save.coach.playoffW = 12; save.coach.titles = 1; save.coach.stops[0].titles = 1;
    const l = legacyOf(save);
    expect(l.pts).toBeGreaterThan(250);
    expect(['Respected', 'Elite']).toContain(l.tier);
    const fresh = newMilestones(save).map(m => m.id);
    expect(fresh).toEqual(expect.arrayContaining(['win1', 'po1', 'w100', 'champ']));
    expect(newMilestones(save)).toEqual([]);
    expect(MILESTONES.length).toBeGreaterThanOrEqual(12);
  });
  test('the Hall keeps one entry per career, best first', () => {
    const a = mk(3), b = mk(4);
    a.coach.w = 50; b.coach.w = 10; b.createdAt = a.createdAt + 1;
    let hall = addToHall([], hallEntry(a));
    hall = addToHall(hall, hallEntry(b));
    a.coach.w = 60;
    hall = addToHall(hall, hallEntry(a));
    expect(hall.length).toBe(2);
    expect(hall[0].w).toBe(60);
  });
});

import { awardsLine, groupAwards } from '../src/core/awards';
describe('awards', () => {
  test('grouped by name with counts, biggest first', () => {
    const a = ['All-Star (Y1)', 'MVP (Y2)', 'All-Star (Y2)', 'MVP (Y3)', 'Dunk Champion (Y3)', 'All-Star (Y3)'];
    const g = groupAwards(a);
    expect(g[0]).toEqual({ name: 'MVP', count: 2, years: [2, 3] });
    expect(g.map(x => x.name)).toEqual(['MVP', 'All-Star', 'Dunk Champion']);
    expect(awardsLine(a)).toBe('MVP ×2 · All-Star ×3 · Dunk Champion');
    expect(awardsLine(a, 2)).toBe('MVP ×2 · All-Star ×3 · +1 more');
  });
});

import { askingPricePick, validateTrade } from '../src/core/gm/trade';
import { payroll } from '../src/core/org/finance';
describe('trades between clubs over the cap, and buying picks', () => {
  test('two clubs over the cap can swap players whose salaries are close', () => {
    const save = mk(8);
    const me = save.teams[save.userTeamId], other = save.teams.find(t => t.id !== me.id)!;
    const pad = (t: typeof me, to: number) => { const p = save.players[t.roster[t.roster.length - 1]]; p.contract.salary += to - payroll(save, t); };
    pad(me, 165); pad(other, 165);
    const a = save.players[me.roster[0]], b = save.players[other.roster[0]];
    a.contract = { salary: 20, years: 2 }; b.contract = { salary: 24, years: 2 };
    pad(me, 165); pad(other, 165);
    const swap = { aId: me.id, bId: other.id, aGives: { players: [a.id], picks: [] }, bGives: { players: [b.id], picks: [] } };
    expect(validateTrade(save, swap)).toBeNull();
    b.contract.salary = 30; pad(other, 165);
    expect(validateTrade(save, swap)).toMatch(/at most/);
  });
  test('you can ask what another club wants for one of its picks', () => {
    const save = mk(9);
    const other = save.teams.find(t => t.id !== save.userTeamId)!;
    const pk = other.picks.find(p => p.round === 1)!;
    const r = askingPricePick(save, pk);
    expect(r.offers.length + (r.blocker ? 1 : 0)).toBeGreaterThan(0);
    for (const o of r.offers) { expect(o.aId).toBe(other.id); expect(o.aGives.picks).toEqual([pk]); expect(validateTrade(save, o)).toBeNull(); }
  });
});

import { aiOfferToUser } from '../src/core/gm/trade';
import { teamRatings } from '../src/core/sim/team';
import { autoLineup } from '../src/core/lineup';
import { pickValue, playerValue } from '../src/core/gm/value';
describe('trade offers that come to you', () => {
  test('about fair to you or better, never a giveaway, and they still come', () => {
    const ratios: number[] = [], fives: number[] = [];
    let tries = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const save = mk(seed);
      const o = aiOfferToUser(save, new Rng(seed * 7));
      tries++;
      if (!o) continue;
      const val = (s: { players: number[]; picks: typeof save.teams[0]['picks'] }) => s.players.reduce((a, id) => a + Math.max(0, playerValue(save, save.players[id])), 0) + s.picks.reduce((a, pk) => a + pickValue(save, pk), 0);
      ratios.push(val(o.aGives) / Math.max(1, val(o.bGives)));
      const me = save.teams[save.userTeamId];
      const now = me.roster.map(id => save.players[id]);
      const after = [...now.filter(p => !o.bGives.players.includes(p.id)), ...o.aGives.players.map(id => save.players[id])];
      const f = (ps: typeof now) => teamRatings(ps, autoLineup(ps)).ovr;
      fives.push(f(after) - f(now));
    }
    console.log(`offers ${ratios.length}/${tries}; get/give ratio min ${Math.min(...ratios).toFixed(2)} avg ${(ratios.reduce((a, b) => a + b, 0) / ratios.length).toFixed(2)} max ${Math.max(...ratios).toFixed(2)}; best five change avg ${(fives.reduce((a, b) => a + b, 0) / fives.length).toFixed(2)}, worse by 2+ in ${fives.filter(x => x <= -2).length}`);
    expect(ratios.length).toBeGreaterThan(15);
    expect(ratios.reduce((a, b) => a + b, 0) / ratios.length).toBeGreaterThan(0.85);
    expect(Math.max(...ratios)).toBeLessThan(1.8);
  });
});
