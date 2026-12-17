import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import {
  adaptChallenge, challenge,
  COURTS, KITS, MAX_LEVEL, PERKS, courtFor, kitChoice, myKit, TROPHIES, buyPerk, checkTrophies, coachLevel, courtStyle, gamesToUnlock, isUnlocked,
  levelOf, markTip, nextTip, WHATS_NEW, perk, perkPoints, prog, resignDiscount, tutorialNeeded, xpFor,
} from '../src/core/org/progress';
import { Rng } from '../src/core/rng';
import { CALENDARS } from '../src/core/season/calendar';
import { advance } from '../src/core/season/flow';
import type { Save } from '../src/core/types';

function mk(): { save: Save; rng: Rng } {
  const save = newLeague({ seed: 4, coachName: 'T', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false }, calendar: CALENDARS.classic });
  const rng = new Rng(save.rng);
  chooseTeam(save, 2, rng);
  return { save, rng };
}

describe('coach progression', () => {
  test('levels rise with xp and cap out', () => {
    expect(levelOf(0)).toBe(1);
    for (let l = 2; l <= MAX_LEVEL; l++) { expect(xpFor(l)).toBeGreaterThan(xpFor(l - 1)); expect(levelOf(xpFor(l))).toBe(l); expect(levelOf(xpFor(l) - 1)).toBe(l - 1); }
    expect(levelOf(1e9)).toBe(MAX_LEVEL);
  });

  test('perks need a point, the right level, and stop at max rank', () => {
    const { save } = mk();
    expect(perkPoints(save)).toBe(0);
    expect(buyPerk(save, 'shooting')).toMatch(/perk point/i);
    prog(save).xp = xpFor(4);
    expect(perkPoints(save)).toBe(3);
    expect(buyPerk(save, 'clutch')).toMatch(/level 5/);
    expect(buyPerk(save, 'negotiator')).toBeNull();
    expect(resignDiscount(save)).toBeCloseTo(0.95);
    expect(buyPerk(save, 'develop')).toBeNull();
    expect(buyPerk(save, 'develop')).toMatch(/top rank/);
    expect(perk(save, 'develop')).toBe(1);
    expect(perkPoints(save)).toBe(1);
    // there are more ranks to buy than points to spend, so choices matter
    expect(PERKS.reduce((s, p) => s + p.max, 0)).toBeGreaterThan(MAX_LEVEL - 1);
  });

  test('a coach who has unlocked everything but never had the lessons gets them next time', () => {
    const { save } = mk();
    save.coach.seasons = 3;
    for (const id of ['practice_done', 'welcome']) markTip(save, id);
    const got: string[] = [];
    for (let t = nextTip(save); t && got.length < 12; t = nextTip(save)) { got.push(t.id); markTip(save, t.id); }
    expect(got).toEqual(expect.arrayContaining(['h_ratings', 'h_energy', 'h_cap']));
    // and once each
    for (const id of ['h_ratings', 'h_energy', 'h_cap']) expect(got.filter(x => x === id).length).toBe(1);
  });
  test('the hub opens up as things become useful, with one short card at a time', () => {
    const { save, rng } = mk();
    expect(isUnlocked(save, 'roster')).toBe(true);
    expect(isUnlocked(save, 'trades')).toBe(false);
    expect(gamesToUnlock(save, 'trades')).toBe(4);
    // a brand-new coach does the controls tutorial before anything is explained
    expect(tutorialNeeded(save)).toBe(true);
    expect(nextTip(save)).toBeNull();
    markTip(save, 'practice_done');
    expect(tutorialNeeded(save)).toBe(false);
    const welcome = nextTip(save)!;
    expect(welcome.id).toBe('welcome');
    // one card, one line: then the first game
    expect(welcome.text.length).toBe(1);
    markTip(save, 'welcome');
    // then how to read the stars, before the first game: a line at a time
    const stars = nextTip(save)!;
    expect(stars.id).toBe('h_ratings');
    expect(stars.pages).toBe(true);
    for (const line of stars.text) expect(line.length).toBeLessThanOrEqual(100);
    markTip(save, 'h_ratings');
    expect(nextTip(save)).toBeNull();
    const seen: string[] = [];
    const deadline = CALENDARS.classic.deadlineWeek;
    let scoutWeek = 0;
    for (let i = 0; i < 9; i++) {
      save.pendingEvent = null;
      advance(save, rng, 'simGame');
      let cards = 0;
      for (let t = nextTip(save); t; t = nextTip(save)) {
        seen.push(t.id); cards++;
        // a lesson goes a line at a time; any other card is a single line
        if (t.id.startsWith('h_')) expect(t.pages).toBe(true); else expect(t.text.length).toBe(1);
        for (const line of t.text) expect(line.length).toBeLessThanOrEqual(100);
        if (t.id === 'u_scouting') scoutWeek = save.week;
        markTip(save, t.id);
      }
      expect(cards).toBeLessThanOrEqual(2);
    }
    expect(isUnlocked(save, 'trades')).toBe(true);
    // nothing is introduced before there is something to do with it
    expect(seen).not.toContain('u_stats');
    expect(seen).not.toContain('u_history');
    expect(isUnlocked(save, 'history')).toBe(false);
    expect(seen).toEqual(expect.arrayContaining(['u_sim', 'u_staff', 'u_trades', 'h_energy', 'h_cap']));
    // the sim card comes after the first game, never before it, and a new coach never gets the what's-new list
    expect(seen.indexOf('u_sim')).toBe(0);
    expect(seen).not.toContain('whatsnew');
    expect(scoutWeek === 0 || scoutWeek > deadline).toBe(true);
    expect(save.tradeOffer === null || isUnlocked(save, 'trades')).toBe(true);
  });

  test("a coach who was already playing gets what's new once, a line at a time", () => {
    const { save } = mk();
    markTip(save, 'practice_done');
    // an older save: welcomed long ago, before any of the list existed
    prog(save).seen.push('welcome');
    const t = nextTip(save)!;
    expect(t.id).toBe('whatsnew');
    expect(t.pages).toBe(true);
    expect(t.text.length).toBe(WHATS_NEW.length);
    for (const line of t.text) expect(line.length).toBeLessThanOrEqual(110);
    markTip(save, t.id);
    expect(nextTip(save)?.id).not.toBe('whatsnew');
    // and the next new thing reaches him on its own
    WHATS_NEW.push({ id: 'n_test', text: 'Something new.' });
    try { expect(nextTip(save)!.text).toEqual(['Something new.']); } finally { WHATS_NEW.pop(); }
  });

  test('trophies pay out once', () => {
    const { save } = mk();
    save.coach.w = 1;
    const credits = save.credits;
    expect(checkTrophies(save)).toContain('first_win');
    expect(save.credits).toBe(credits + TROPHIES.find(t => t.id === 'first_win')!.credits);
    expect(checkTrophies(save)).not.toContain('first_win');
    expect(prog(save).fresh).toContain('first_win');
    expect(new Set(TROPHIES.map(t => t.id)).size).toBe(TROPHIES.length);
  });

  test('court styles unlock and fall back to the default', () => {
    const { save } = mk();
    prog(save).court = 'gold';
    expect(courtStyle(save).id).toBe('classic');
    save.coach.titles = 1;
    expect(courtStyle(save).id).toBe('gold');
    expect(COURTS[0].ok(save)).toBe(true);
    expect(coachLevel(save)).toBe(1);
  });

  test('every club has its floor with its name on it, and the user can take the name off', () => {
    const { save } = mk();
    expect(new Set(COURTS.map(c => c.id)).size).toBe(COURTS.length);
    const mine = courtFor(save, save.userTeamId);
    expect(mine.design.wordmark?.abbr).toBe(save.teams[save.userTeamId].abbr);
    prog(save).floorName = false;
    expect(courtFor(save, save.userTeamId).design.wordmark).toBeUndefined();
    const other = (save.userTeamId + 1) % save.teams.length;
    expect(courtFor(save, other).design.wordmark?.name).toBe(save.teams[other].name);
    // a locked design is not used even when chosen
    prog(save).court = 'neon';
    expect(courtFor(save, save.userTeamId).design.floor).toBeUndefined();
  });

  test('kits: home, road and a rival kit, and locked kits are not worn', () => {
    const { save } = mk();
    const team = save.teams[save.userTeamId].colors;
    expect(new Set(KITS.map(k => k.id)).size).toBe(KITS.length);
    expect(kitChoice(save)).toEqual({ home: 'home', away: 'home', rival: null });
    expect(myKit(save, false, true)).toEqual(team);
    prog(save).kits = { home: 'home', away: 'white', rival: 'city' };
    expect(myKit(save, false, false).primary).toBe('#f4f4f4');
    expect(myKit(save, true, true)).toEqual(team); // city is still locked: the home kit it is
    prog(save).counters.rivalWins = 3;
    expect(myKit(save, true, true).primary).toBe('#1d1a24');
    expect(myKit(save, true, false)).toEqual(team);
  });

  test('difficulty adapts to how often you score in your key moments', () => {
    const { save } = mk();
    expect(challenge(save)).toBe(0.85); // a new coach starts a little below the baseline
    adaptChallenge(save, 10, 12);
    const up = challenge(save);
    expect(up).toBeGreaterThan(1);
    adaptChallenge(save, 2, 12);
    expect(challenge(save)).toBeLessThan(up);
    adaptChallenge(save, 3, 3); // too few moments to judge
    for (let i = 0; i < 30; i++) adaptChallenge(save, 12, 12);
    expect(challenge(save)).toBeLessThanOrEqual(2.6);
    for (let i = 0; i < 30; i++) adaptChallenge(save, 0, 12);
    expect(challenge(save)).toBe(0.65);
  });
});
