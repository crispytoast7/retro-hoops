import { describe, expect, test } from 'vitest';
import { newLeague } from '../src/core/gen/league';
import { chooseTeam } from '../src/core/offseason/offseason';
import { freshNumber, jerseyClub, jerseyClubs, retireJersey } from '../src/core/org/jerseys';
import { movePlayer } from '../src/core/org/roster';
import { Rng } from '../src/core/rng';
import type { Player, Save } from '../src/core/types';

function mk() {
  const save = newLeague({ seed: 4, coachName: 'Test Coach', coachLook: { skin: 0, hair: 0, hairColor: 0 }, settings: { sound: false, difficulty: 'normal', haptics: false } });
  chooseTeam(save, 2, new Rng(save.rng));
  return save;
}
const career = (p: Player, teamId: number, n: number, o: number) => {
  p.seasons = Array.from({ length: n }, (_, i) => ({ year: i + 1, teamId, age: 24 + i, ovr: o, stats: p.seasons[0]?.stats ?? ({} as Player['seasons'][number]['stats']) }));
};

describe('retired numbers', () => {
  test('a long career of real quality at one club earns it; a short or ordinary one does not', () => {
    const save = mk();
    const p = save.players[save.teams[0].roster[0]];
    career(p, 0, 7, 86); p.awards = [];
    expect(jerseyClub(p, false)).toEqual({ teamId: 0, seasons: 7 });
    // a Hall of Famer always has one where he played the most, from three seasons up
    career(p, 0, 3, 90);
    expect(jerseyClub(p, true)).toEqual({ teamId: 0, seasons: 3 });
    career(p, 0, 2, 90);
    expect(jerseyClub(p, true)).toBeNull();
    expect(jerseyClub(p, false)).toBeNull();
    career(p, 0, 7, 74);
    expect(jerseyClub(p, false)).toBeNull();
    // the loyal servant: eight good years
    career(p, 0, 10, 80);
    expect(jerseyClub(p, false)?.teamId).toBe(0);
  });

  test('a great career split across clubs is honoured where he was great, even when the number is already up', () => {
    const save = mk();
    const p = save.players[save.teams[0].roster[0]];
    // 13 seasons: 5 at club 0 (MVP there), 5 at club 1, 3 at club 2; a Hall of Famer
    p.seasons = [...Array(13)].map((_, i) => ({ year: i + 1, teamId: i < 5 ? 0 : i < 10 ? 1 : 2, age: 22 + i, ovr: 85, stats: p.seasons[0]?.stats ?? ({} as Player['seasons'][number]['stats']) }));
    p.awards = ['MVP (Y3)', 'Finals MVP (Y8)', 'All-League (Y4)'];
    const clubs = jerseyClubs(p, true).map(c => c.teamId).sort();
    expect(clubs).toEqual([0, 1]); // MVP at 0, Finals MVP (and his main club) at 1; not the 3-year stop
    p.num = 7;
    save.teams[1].retired = [{ num: 7, playerId: -5, name: 'Old Legend', year: 1, seasons: 9 }];
    save.teams[0].roster = save.teams[0].roster.filter(id => id !== p.id);
    expect(retireJersey(save, p, true).sort()).toEqual([0, 1]);
    expect(save.teams[1].retired!.map(r => r.name)).toContain(p.name);
    // without the honours, four or five years is not enough
    p.awards = [];
    expect(jerseyClubs(p, false)).toEqual([]);
  });

  test('once retired, nobody who joins the club can wear it', () => {
    const save = mk();
    const legend = save.players[save.teams[1].roster[0]];
    career(legend, 1, 7, 86);
    legend.num = 23;
    // he retires: off the roster; a teammate who also wore 23 has to change
    save.teams[1].roster = save.teams[1].roster.filter(id => id !== legend.id);
    const mate = save.players[save.teams[1].roster[0]];
    mate.num = 23;
    expect(retireJersey(save, legend, false)).toEqual([1]);
    expect(save.teams[1].retired?.map(r => r.num)).toEqual([23]);
    expect(mate.num).not.toBe(23);
    // the same player is never hung twice
    expect(retireJersey(save, legend, false)).toEqual([]);
    const newcomer = save.players[save.teams[2].roster[0]];
    newcomer.num = 23;
    movePlayer(save, newcomer.id, 1);
    expect(newcomer.num).not.toBe(23);
    expect(save.teams[1].roster.filter(id => id !== newcomer.id).map(id => save.players[id].num)).not.toContain(newcomer.num);
    // and a number nobody there wears is left alone
    const other = save.players[save.teams[3].roster[0]];
    other.num = 99 % 56;
    const taken = new Set(save.teams[1].roster.map(id => save.players[id].num));
    if (!taken.has(other.num)) { const before = other.num; freshNumber(save, 1, other); expect(other.num).toBe(before); }
  });
});

import { JERSEY_COST, honorJersey, jerseyCandidate, jerseyChoices, passJersey } from '../src/core/org/jerseys';
describe('your club decides', () => {
  test('a long servant can be honoured for a price; a short stay is not even asked', () => {
    const save = mk();
    const me = save.teams[save.userTeamId];
    const p = save.players[me.roster[0]];
    career(p, me.id, 2, 90);
    expect(jerseyCandidate(p, me.id, false)).toBeNull();
    career(p, me.id, 4, 80);
    expect(jerseyCandidate(p, me.id, false)).toEqual({ seasons: 4, deserved: false });
    career(p, me.id, 7, 86);
    expect(jerseyCandidate(p, me.id, false)?.deserved).toBe(true);
    // still playing: not asked yet
    expect(jerseyChoices(save).map(x => x.id)).not.toContain(p.id);
    // retired (now, or long ago in an older save): asked
    me.roster = me.roster.filter(id => id !== p.id); p.retired = true; p.teamId = null;
    expect(jerseyChoices(save).map(x => x.id)).toContain(p.id);
    save.credits = JERSEY_COST - 1;
    expect(honorJersey(save, p.id)).toMatch(/credits/);
    expect(me.retired ?? []).toEqual([]);
    save.credits = 10; const fans = save.fans;
    expect(honorJersey(save, p.id)).toBeNull();
    expect(save.credits).toBe(10 - JERSEY_COST);
    expect(me.retired!.map(r => r.playerId)).toEqual([p.id]);
    expect(save.fans).toBe(Math.min(100, fans + 3));
    expect(jerseyChoices(save).map(x => x.id)).not.toContain(p.id);
    // passing on another one: never asked about him again
    const q = save.players[me.roster[0]];
    career(q, me.id, 6, 80); me.roster = me.roster.filter(id => id !== q.id); q.retired = true; q.teamId = null;
    expect(jerseyChoices(save).map(x => x.id)).toContain(q.id);
    passJersey(save, q.id);
    expect(jerseyChoices(save).map(x => x.id)).not.toContain(q.id);
  });
});
