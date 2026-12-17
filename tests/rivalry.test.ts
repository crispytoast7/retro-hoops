import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { fightBan, fightFine, heatLevel, noteMeeting, noteSeries, peekRivalry, rivalTradeTax, rivalry, rivalrySeasonTurn, rollFight, settleFight } from '../src/core/org/rivalry';
import { isRivalGame, rivalOf } from '../src/core/org/week';
import { Rng } from '../src/core/rng';
import { startLiveGame } from '../src/core/season/flow';
import type { Save, ScheduledGame } from '../src/core/types';

function mk(): Save {
  const save = newLeague({ seed: 9, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 2, new Rng(save.rng));
  return save;
}
const game = (save: Save, opp: number, id = 999999): ScheduledGame => ({ id, week: save.week, day: 1, homeId: save.userTeamId, awayId: opp, played: false });

describe('rivalry', () => {
  test('starts with the paired club in the conference, both ways round', () => {
    const save = mk();
    const r = peekRivalry(save);
    expect(save.teams[r.teamId].conf).toBe(save.teams[save.userTeamId].conf);
    expect(rivalOf(save, save.userTeamId)).toBe(r.teamId);
    expect(rivalOf(save, r.teamId)).toBe(save.userTeamId);
    expect(isRivalGame(save, game(save, r.teamId))).toBe(true);
    expect(heatLevel(r.heat)).toBe('SIMMERING');
    // reading it from a screen does not write anything
    expect(save.rivalry).toBeUndefined();
  });

  test('close games heat it up and the record is kept against everyone', () => {
    const save = mk();
    const rid = peekRivalry(save).teamId, other = save.teams.find(t => t.id !== rid && t.id !== save.userTeamId)!.id;
    const h0 = rivalry(save).heat;
    noteMeeting(save, rid, true, 3, false);
    noteMeeting(save, rid, false, 2, false);
    expect(rivalry(save).heat).toBe(h0 + 22);
    expect(rivalry(save).h2h[rid]).toEqual({ w: 1, l: 1 });
    noteMeeting(save, other, false, 2, false);
    expect(rivalry(save).h2h[other]).toEqual({ w: 0, l: 1 });
    expect(rivalry(save).grudge[other]).toBeGreaterThan(0);
  });

  test('the club that knocks you out of the playoffs becomes the new rival; otherwise it cools', () => {
    const save = mk();
    const r = rivalry(save), first = r.teamId;
    const other = save.teams.find(t => t.id !== first && t.id !== save.userTeamId)!.id;
    rivalrySeasonTurn(save);
    expect(rivalry(save).teamId).toBe(first);
    expect(rivalry(save).heat).toBe(18);
    noteSeries(save, other, false);
    rivalrySeasonTurn(save);
    expect(rivalry(save).teamId).toBe(other);
    expect(rivalOf(save, other)).toBe(save.userTeamId);
    expect(rivalOf(save, first)).not.toBe(save.userTeamId);
    expect(save.news[0].text).toContain('new rivalry');
  });

  test('the rival charges more in trades, more the hotter it is', () => {
    const save = mk();
    const r = rivalry(save);
    expect(rivalTradeTax(save, (r.teamId + 3) % 16 === save.userTeamId ? (r.teamId + 4) % 16 : (r.teamId + 3) % 16)).toBe(0);
    r.heat = 30; const warm = rivalTradeTax(save, r.teamId);
    r.heat = 90; const feud = rivalTradeTax(save, r.teamId);
    expect(warm).toBeGreaterThan(0);
    expect(feud).toBeGreaterThan(warm);
  });

  test('a fight is rare, only when it runs hot, and standing by him costs both a game', () => {
    const save = mk();
    const r = rivalry(save);
    const g = game(save, r.teamId);
    const rng = new Rng(5);
    r.heat = 40;
    let n = 0;
    for (let i = 0; i < 2000; i++) if (rollFight(save, g, rng, 11)) n++;
    expect(n).toBe(0);
    r.heat = 80;
    for (const id of [...save.teams[save.userTeamId].roster, ...save.teams[r.teamId].roster]) save.players[id].trait = 'Quiet Pro';
    n = 0;
    for (let i = 0; i < 4000; i++) if (rollFight(save, g, rng, 11)) n++;
    expect(n / 4000).toBeGreaterThan(0.02);
    expect(n / 4000).toBeLessThan(0.06);
    // hotheads make it likelier
    save.players[save.teams[save.userTeamId].lineup[0]].trait = 'Hothead';
    let hot = 0;
    for (let i = 0; i < 4000; i++) if (rollFight(save, g, rng, 11)) hot++;
    expect(hot).toBeGreaterThan(n * 1.4);
    let f = null;
    while (!f) f = rollFight(save, g, rng, 11);
    expect(f.at).toBeGreaterThanOrEqual(3);
    expect(f.at).toBeLessThanOrEqual(9);
    const credits = save.credits = 10;
    settleFight(save, f, true);
    expect(save.players[f.mine].injury?.desc).toContain('Suspended');
    expect(save.players[f.theirs].injury?.desc).toContain('Suspended');
    expect(f.level).toBeGreaterThanOrEqual(1);
    expect(save.credits).toBe(credits - fightFine(f.level!));
    expect(save.players[f.mine].injury!.weeks).toBeGreaterThanOrEqual(fightBan(f.level!));
    expect(rivalry(save).heat).toBeGreaterThanOrEqual(80);
    // and not twice in a season
    expect(Array.from({ length: 2000 }, () => rollFight(save, g, rng, 11)).some(Boolean)).toBe(false);
  });

  test('how a fight ends: pulled apart, stood by, or he broke free', () => {
    const save = mk();
    const me = save.teams[save.userTeamId];
    const opp = save.teams.find(t => t.id !== me.id)!;
    rivalry(save).teamId = opp.id;
    const f = { mine: me.lineup[0], theirs: opp.lineup[0], at: 3, level: 3 as const };
    const base = () => ({ credits: save.credits, owner: save.owner.approval, fans: save.fans });
    // pulled apart: nobody banned, nothing fined, the fans wanted more
    save.credits = 50; let b = base();
    settleFight(save, f, 'calm');
    expect(save.players[f.mine].injury).toBeFalsy();
    expect(save.credits).toBe(b.credits);
    expect(save.fans).toBeLessThan(b.fans);
    // he broke free: thrown out like standing by him, but nobody rallies
    b = base(); const morale = save.players[me.lineup[1]].morale;
    settleFight(save, f, 'broke', new Rng(5));
    expect(save.players[f.mine].injury!.desc).toContain('Suspended 3 games');
    expect(save.players[f.theirs].injury!.weeks).toBeGreaterThanOrEqual(3);
    expect(save.credits).toBe(b.credits - fightFine(3));
    expect(save.owner.approval).toBeLessThan(b.owner);
    expect(save.players[me.lineup[1]].morale).toBe(morale);
    expect(save.news.some(n => n.text.startsWith('League review'))).toBe(true);
    // stood by him: the room is fired up
    save.players[f.mine].injury = null; save.players[f.theirs].injury = null;
    settleFight(save, f, 'stand', new Rng(6));
    expect(save.players[me.lineup[1]].morale).toBe(Math.min(100, morale + 3));
  });

  test('a player thrown out plays no more minutes, and the game still finishes', () => {
    const save = mk();
    const me = save.teams[save.userTeamId];
    const g = save.schedule.find(x => x.homeId === me.id || x.awayId === me.id)!;
    const live = startLiveGame(save, g, new Rng(3));
    let steps = 0;
    while (live.quarter < 2 && steps++ < 400) { const st = live.next(); if (st.kind === 'user') live.simUser(); }
    const star = me.lineup[0];
    live.eject([star]);
    const minsAt = () => { const box = live.result().box; return [...box.home, ...box.away].find(l => l.playerId === star)?.min ?? 0; };
    const before = minsAt();
    while (!live.done && steps++ < 2000) { const st = live.next(); if (st.kind === 'user') live.simUser(); }
    expect(live.done).toBe(true);
    expect(minsAt()).toBe(before);
  });
});
