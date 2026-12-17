// The user's rivalry. It starts with a club in his conference, runs hot or cold with the games
// between them, and can move: a club that knocks him out of the playoffs, or keeps beating him
// in close games, can take its place. The rival plays hard ball off the court too (it bids for
// the players he wants and asks more in trades), and once in a long while, it boils over.
import type { Player, Rivalry, Save, ScheduledGame } from '../types';
import type { Rng } from '../rng';
import { clamp, ovr } from '../ratings';
import { pushNews } from './economy';
import { bumpFans, bumpOwner } from './people';
import { prog } from './progress';

/** The club each team was paired with in its conference before any grudges. */
export function pairRival(save: Save, teamId: number): number {
  const conf = save.teams.filter(t => t.conf === save.teams[teamId].conf).map(t => t.id).sort((a, b) => a - b);
  const i = conf.indexOf(teamId);
  return conf[i ^ 1] ?? conf[0];
}

/** The rivalry as it stands, without starting it (safe to read from the screens). */
export function peekRivalry(save: Save): Rivalry {
  const r = save.rivalry;
  if (r && save.teams[r.teamId] && r.teamId !== save.userTeamId) return r;
  return { teamId: pairRival(save, save.userTeamId), heat: 30, since: save.year, h2h: r?.h2h ?? {}, grudge: {} };
}
/** The rivalry, started on first use. */
export function rivalry(save: Save): Rivalry {
  if (!save.rivalry || !save.teams[save.rivalry.teamId] || save.rivalry.teamId === save.userTeamId) {
    save.rivalry = { teamId: pairRival(save, save.userTeamId), heat: 30, since: save.year, h2h: save.rivalry?.h2h ?? {}, grudge: {} };
  }
  return save.rivalry;
}
export const rivalId = (save: Save): number => peekRivalry(save).teamId;

export type HeatLevel = 'CALM' | 'SIMMERING' | 'HEATED' | 'BLOOD FEUD';
export const heatLevel = (heat: number): HeatLevel => (heat >= 75 ? 'BLOOD FEUD' : heat >= 50 ? 'HEATED' : heat >= 25 ? 'SIMMERING' : 'CALM');
export const HEAT_CLASS: Record<HeatLevel, string> = { CALM: 'dim', SIMMERING: 'gold', HEATED: 'warn', 'BLOOD FEUD': 'bad' };

/** All-time record against a club. */
export const headToHead = (save: Save, teamId: number): { w: number; l: number } => peekRivalry(save).h2h[teamId] ?? { w: 0, l: 0 };
export function h2hText(save: Save, teamId: number): string {
  const { w, l } = headToHead(save, teamId);
  if (w + l === 0) return 'First meeting';
  return w > l ? `You lead ${w}-${l}` : w < l ? `They lead ${l}-${w}` : `All square ${w}-${l}`;
}

/** What winning or losing the rivalry game is worth to the fans: more the hotter it runs. */
export function rivalStakes(save: Save): { win: number; lose: number } {
  const lv = heatLevel(peekRivalry(save).heat);
  return lv === 'BLOOD FEUD' ? { win: 5, lose: -4 } : lv === 'HEATED' ? { win: 4, lose: -3 } : { win: 3, lose: -2 };
}

/** After every game the user plays: the record, and the heat with the rival or a grudge with anyone else. */
export function noteMeeting(save: Save, oppId: number, won: boolean, margin: number, playoff: boolean): string | null {
  const r = rivalry(save);
  const rec = (r.h2h[oppId] ??= { w: 0, l: 0 });
  if (won) rec.w++; else rec.l++;
  const close = margin <= 5;
  if (oppId === r.teamId) {
    // a career count of wins over whoever the rival was at the time (it unlocks a kit)
    if (won) { const c = prog(save).counters; c.rivalWins = (c.rivalWins ?? 0) + 1; }
    const before = heatLevel(r.heat);
    r.heat = clamp(r.heat + 5 + (close ? 6 : 0) + (playoff ? 8 : 0), 0, 100);
    const after = heatLevel(r.heat);
    return after !== before ? `The rivalry is ${after === 'BLOOD FEUD' ? 'a blood feud now' : `${after.toLowerCase()} now`}.` : null;
  }
  // bad blood: losing close ones stings, a playoff meeting more
  const add = (playoff ? 6 : 0) + (!won && close ? 5 : close ? 2 : !won ? 1 : 0);
  if (add) r.grudge[oppId] = (r.grudge[oppId] ?? 0) + add;
  return null;
}

/** A playoff series against the user is over. */
export function noteSeries(save: Save, oppId: number, userWon: boolean): void {
  const r = rivalry(save);
  if (oppId === r.teamId) { r.heat = clamp(r.heat + (userWon ? 15 : 25), 0, 100); return; }
  // the club that ends your season is not forgotten
  r.grudge[oppId] = (r.grudge[oppId] ?? 0) + (userWon ? 10 : 35);
}

/** A new season: heat cools a little, grudges fade, and a club with enough bad blood can become the rival. */
export function rivalrySeasonTurn(save: Save): void {
  const r = rivalry(save);
  r.heat = Math.max(10, r.heat - 12);
  let top: { id: number; g: number } | null = null;
  for (const [k, g] of Object.entries(r.grudge)) { const id = Number(k); if (id !== r.teamId && id !== save.userTeamId && (!top || g > top.g)) top = { id, g }; }
  if (top && top.g >= 30 && top.g > r.heat) {
    const was = save.teams[r.teamId], now = save.teams[top.id];
    r.teamId = top.id; r.heat = clamp(top.g, 30, 80); r.since = save.year;
    delete r.grudge[top.id];
    pushNews(save, 'team', `There is a new rivalry in town: the ${now.name} have taken over from the ${was.name} as the club your fans love to hate.`, true, true);
  }
  for (const k of Object.keys(r.grudge)) { r.grudge[+k] = Math.floor(r.grudge[+k] / 2); if (!r.grudge[+k]) delete r.grudge[+k]; }
}

// ---- off the court -----------------------------------------------------------------------
/** How much more the rival wants in a trade with you, as a share of what it gives up. */
export function rivalTradeTax(save: Save, teamId: number): number {
  const r = peekRivalry(save);
  if (teamId !== r.teamId) return 0;
  const h = r.heat;
  return h >= 75 ? 0.3 : h >= 50 ? 0.2 : 0.12;
}
/** The rival bids against you for a free agent once it runs warm or hotter. */
export const rivalBids = (save: Save, teamId: number): boolean => { const r = peekRivalry(save); return teamId === r.teamId && r.heat >= 25; };

// ---- when it boils over -------------------------------------------------------------------
/** level: 1 a shoving match, 2 a real scrap, 3 the benches clear. It sets the ban and the fine. */
export interface Fight { mine: number; theirs: number; at: number; level?: FightLevel }
export type FightLevel = 1 | 2 | 3;
/** How it ended: pulled apart, the coach stood by him, or he broke free of the men holding him. */
export type FightEnd = 'calm' | 'stand' | 'broke';
export const FIGHT_NAMES: Record<FightLevel, string> = { 1: 'SHOVING MATCH', 2: 'IT BOILS OVER', 3: 'BENCHES CLEAR' };
/** Games banned, credits fined. */
export const fightBan = (level: FightLevel): number => level;
export const fightFine = (level: FightLevel): number => 2 + 2 * level;
/** Hotheads and a hot rivalry make it worse. */
function rollLevel(rng: Rng, hotheads: number, heat: number): FightLevel {
  const v = rng.next() + 0.22 * hotheads + (heat >= 75 ? 0.18 : 0);
  return v > 1.05 ? 3 : v > 0.6 ? 2 : 1;
}

/** Very rarely, a hot rivalry game boils over. Decided at tip-off: which of your key moments it follows, and who. */
export function rollFight(save: Save, g: ScheduledGame, rng: Rng, moments: number): Fight | null {
  const r = peekRivalry(save);
  const opp = g.homeId === save.userTeamId ? g.awayId : g.homeId;
  if (opp !== r.teamId || r.heat < 50 || g.playoff) return null;
  // not two in a season
  if (r.lastFight && r.lastFight.year === save.year) return null;
  const mine = save.teams[save.userTeamId].lineup.map(id => save.players[id]).filter((p): p is Player => !!p && !p.injury);
  const theirs = save.teams[opp].lineup.map(id => save.players[id]).filter((p): p is Player => !!p && !p.injury);
  if (!mine.length || !theirs.length) return null;
  const hot = (ps: Player[]) => ps.filter(p => p.trait === 'Hothead');
  const hotheads = hot(mine).length + hot(theirs).length;
  const chance = 0.035 * (r.heat / 75) * (1 + hotheads);
  if (!rng.chance(chance)) return null;
  const pick = (ps: Player[]) => (hot(ps).length ? rng.pick(hot(ps)) : rng.pick(ps));
  return { mine: pick(mine).id, theirs: pick(theirs).id, at: rng.int(3, Math.max(3, moments - 2)), level: rollLevel(rng, hotheads, r.heat) };
}

/** Right after one of yours posterizes or crosses up one of theirs in a rivalry game, tempers can go: far likelier
 *  than out of nowhere (and hotter rivalries, hotheads, likelier still). Not twice in a season. */
export function provokedFight(save: Save, g: ScheduledGame, rng: Rng, byId: number | undefined): Fight | null {
  const r = peekRivalry(save);
  const opp = g.homeId === save.userTeamId ? g.awayId : g.homeId;
  if (opp !== r.teamId || g.playoff || (r.lastFight && r.lastFight.year === save.year)) return null;
  const mine = byId !== undefined ? save.players[byId] : undefined;
  const theirs = save.teams[opp].lineup.map(id => save.players[id]).filter((p): p is Player => !!p && !p.injury);
  if (!mine || mine.injury || !theirs.length) return null;
  const hot = theirs.filter(p => p.trait === 'Hothead');
  const hotheads = hot.length + (mine.trait === 'Hothead' ? 1 : 0);
  const chance = (r.heat >= 50 ? 0.12 : 0.07) * (1 + 0.5 * hotheads);
  if (!rng.chance(Math.min(0.3, chance))) return null;
  return { mine: mine.id, theirs: (hot.length ? rng.pick(hot) : rng.pick(theirs)).id, at: 0, level: rollLevel(rng, hotheads, r.heat) };
}

/** How it ends. Pulled apart: nobody goes, but the fans wanted more. Thrown out (stood by him, or he broke free):
 *  both banned by how bad it was, a fine, the owner furious and the fans loving it; standing by him also fires the room up.
 *  With an rng, either man can come out of it hurt. */
export function settleFight(save: Save, f: Fight, how: FightEnd | boolean, rng?: Rng): string {
  const end: FightEnd = how === true ? 'stand' : how === false ? 'calm' : how;
  const r = rivalry(save);
  const p = save.players[f.mine], q = save.players[f.theirs];
  const me = save.teams[save.userTeamId], opp = save.teams[r.teamId];
  const level = f.level ?? 1;
  r.lastFight = { year: save.year, week: save.week };
  if (end === 'calm') {
    r.heat = clamp(r.heat + 5, 0, 100);
    bumpFans(save, -2);
    // a hothead wanted a piece of him
    if (p.trait === 'Hothead') p.morale = clamp(p.morale - 3, 0, 100);
    pushNews(save, 'team', `Tempers flare between the ${me.name} and the ${opp.name}: ${p.name} and ${q.name} have to be pulled apart. Nobody is thrown out.`, true);
    return `You pulled ${p.name} back. Nobody is thrown out. Fans -2.`;
  }
  const ban = fightBan(level), fine = fightFine(level), fans = end === 'stand' ? 2 + level : 1, owner = 1 + level;
  r.heat = Math.max(80, clamp(r.heat + 10 + 5 * level, 0, 100));
  bumpFans(save, fans);
  bumpOwner(save, -owner);
  if (end === 'stand') for (const id of me.roster) { const x = save.players[id]; if (x) x.morale = clamp(x.morale + 3, 0, 100); }
  save.credits = Math.max(0, save.credits - fine);
  const games = `${ban} game${ban > 1 ? 's' : ''}`;
  const hurt: string[] = [];
  for (const x of [p, q]) {
    if (x.injury && !x.injury.desc.startsWith('Suspended')) continue;
    // a real scrap can leave a mark: hurt for a week or two, on top of the ban
    const sore = rng ? rng.chance(0.05 * level) : false;
    const extra = sore ? rng!.int(1, 2) : 0;
    x.injury = { weeks: ban + extra, desc: sore ? `Suspended ${games}, hurt in the fight` : `Suspended ${games} (fight)`, fresh: true };
    if (sore) hurt.push(x.name);
  }
  pushNews(save, 'team', `It boils over: ${p.name} and ${q.name} are thrown out as the ${me.name} and the ${opp.name} square off.`, true, true);
  pushNews(save, 'league', `League review: ${p.name} and ${q.name} are banned ${games} each. The ${me.name} are fined ${fine} credits.${hurt.length ? ` ${hurt.join(' and ')} also came out of it hurt.` : ''}`, true);
  const lead = end === 'stand' ? `${p.name} and ${q.name} are thrown out.` : `${p.name} broke free and went after him. Both are thrown out.`;
  return `${lead} Banned ${games}, fined ${fine} credits, owner -${owner}, fans +${fans}${end === 'stand' ? ', the team is fired up: morale +3' : ''}.${hurt.length ? ` ${hurt.join(' and ')} got hurt too.` : ''}`;
}

/** A simmed rivalry game can boil over too: you hear about it afterwards, and cooler heads prevailed. */
export function simFight(save: Save, g: ScheduledGame, rng: Rng): string | null {
  const f = rollFight(save, g, rng, 10);
  return f ? settleFight(save, f, false) : null;
}

/** The two names for the scene: yours first. */
export const fightNames = (save: Save, f: Fight): [Player, Player] => [save.players[f.mine], save.players[f.theirs]];
export const bestOf = (ps: Player[]): Player | undefined => ps.slice().sort((a, b) => ovr(b) - ovr(a))[0];
