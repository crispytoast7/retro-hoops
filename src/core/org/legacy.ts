// A coach's legacy: points for what he has won, a rank that grows from Unknown to Hall of Famer, and
// milestones that say what to chase next. Finished careers go to the Hall of Coaches, which outlives saves.
import type { Save } from '../types';
import { pushNews } from './economy';

export interface Milestone { id: string; text: string; pts: number; done: (s: Save) => boolean }

type Stop = Save['coach']['stops'][number];
const seasonsAt = (s: Save, stop: Stop) => s.history.filter(h => h.userTeamId === stop.teamId && h.year >= stop.from && (stop.to == null || h.year <= stop.to));
/** The first club is always the weakest roster in the league. */
const lowStart = (s: Save, stop: Stop, i: number) => stop.low ?? i === 0;

export const MILESTONES: Milestone[] = [
  { id: 'win1', text: 'First win', pts: 10, done: s => s.coach.w >= 1 },
  { id: 'po1', text: 'First playoff win', pts: 20, done: s => s.coach.playoffW >= 1 },
  { id: 'w100', text: '100 career wins', pts: 30, done: s => s.coach.w >= 100 },
  { id: 'champ', text: 'Champion', pts: 60, done: s => s.coach.titles >= 1 },
  { id: 'turn', text: 'Turnaround: take one of the weakest clubs to the playoffs', pts: 50,
    done: s => s.coach.stops.some((st, i) => lowStart(s, st, i) && seasonsAt(s, st).some(h => h.userPlayoff !== 'none')) },
  { id: 'dominant', text: 'Win three of every four games in a season', pts: 40,
    done: s => s.history.some(h => h.userW + h.userL >= 10 && h.userW / (h.userW + h.userL) >= 0.75) },
  { id: 'b2b', text: 'Back-to-back titles', pts: 80,
    done: s => s.history.some(h => h.userPlayoff === 'champ' && s.history.some(g => g.year === h.year + 1 && g.userPlayoff === 'champ')) },
  { id: 'bounce', text: 'Bounce back: make the playoffs after being fired', pts: 40,
    done: s => s.coach.stops.some(st => st.afterFire && seasonsAt(s, st).some(h => h.userPlayoff !== 'none')) },
  { id: 'icon', text: 'Franchise icon: turn down an offer, then give that club five seasons', pts: 60,
    done: s => s.coach.stops.some(st => (st.turnedDown ?? 0) > 0 && seasonsAt(s, st).length >= 5) },
  { id: 'loyal', text: 'Five seasons at one club', pts: 40, done: s => s.coach.stops.some(st => seasonsAt(s, st).length >= 5) },
  { id: 'two', text: 'Win titles at two clubs', pts: 80, done: s => s.coach.stops.filter(st => st.titles > 0).length >= 2 },
  { id: 'w250', text: '250 career wins', pts: 60, done: s => s.coach.w >= 250 },
  { id: 'dynasty', text: 'Dynasty: three titles at one club', pts: 100, done: s => s.coach.stops.some(st => st.titles >= 3) },
  { id: 'five', text: 'Five titles', pts: 120, done: s => s.coach.titles >= 5 },
];

export const TIERS = [
  { name: 'Unknown', at: 0 }, { name: 'Journeyman', at: 100 }, { name: 'Respected', at: 250 },
  { name: 'Elite', at: 500 }, { name: 'Legend', at: 900 }, { name: 'Hall of Famer', at: 1400 },
];

/** Points: every win, more for playoff wins and titles, and each milestone reached. */
export function legacyPoints(s: Save): number {
  const c = s.coach;
  // a title won after taking over one of the weakest clubs counts half as much again
  const lowTitles = c.stops.reduce((n, st, i) => n + (lowStart(s, st, i) ? st.titles : 0), 0);
  return c.w + c.playoffW * 3 + c.titles * 40 + Math.min(lowTitles, c.titles) * 20 + (c.coy?.length ?? 0) * 25 + MILESTONES.filter(m => m.done(s)).reduce((t, m) => t + m.pts, 0);
}
export function legacyOf(s: Save): { pts: number; tier: string; next: { name: string; need: number } | null; pct: number } {
  const pts = legacyPoints(s);
  const i = TIERS.reduce((k, t, j) => (pts >= t.at ? j : k), 0);
  const nxt = TIERS[i + 1];
  const pct = nxt ? Math.round(((pts - TIERS[i].at) / (nxt.at - TIERS[i].at)) * 100) : 100;
  return { pts, tier: TIERS[i].name, next: nxt ? { name: nxt.name, need: nxt.at - pts } : null, pct };
}

/** Milestones reached since last asked, so each one is announced once (in the news). */
export function newMilestones(s: Save): Milestone[] {
  const seen = ((s as Save & { legacySeen?: string[] }).legacySeen ??= []);
  const fresh = MILESTONES.filter(m => !seen.includes(m.id) && m.done(s));
  seen.push(...fresh.map(m => m.id));
  return fresh;
}

/** Put any milestone just reached in the news, once. */
export function noteLegacy(s: Save): void {
  for (const m of newMilestones(s)) pushNews(s, 'team', `Coach ${s.coach.name} reaches a milestone: ${m.text.split(':')[0].toLowerCase()} (legacy +${m.pts}).`, true);
}

// ---- the Hall of Coaches: finished careers, kept across saves ------------------------------------
/** The story of a career, for the leaderboard: where he coached, what he won, and the best players he had. */
export interface CareerDetail {
  clubs: { name: string; seasons: number; titles: number }[];
  coy: number; mvps: number; hofs: number;
  stars: { name: string; pos: string; peak: number; mvps: number; hof: boolean }[];
}
export interface HallEntry { id: string; name: string; seasons: number; w: number; l: number; titles: number; fired: number; tier: string; pts: number; clubs: string[]; ended: number; detail?: CareerDetail }

export function careerDetail(s: Save): CareerDetail {
  const c = s.coach;
  const byClub = new Map<number, { name: string; seasons: number; titles: number }>();
  for (const st of c.stops) {
    const t = s.teams[st.teamId]; if (!t) continue;
    const e = byClub.get(t.id) ?? { name: t.name, seasons: 0, titles: 0 };
    e.seasons += seasonsAt(s, st).length; e.titles += st.titles;
    byClub.set(t.id, e);
  }
  // the players he coached: seasons spent at his club while he was there
  const coached = (teamId: number, year: number) => c.stops.some(st => st.teamId === teamId && year >= st.from && (st.to == null || year <= st.to));
  const hof = new Set(s.hallOfFame.map(h => h.playerId));
  const rows: (CareerDetail['stars'][number] & { score: number })[] = [];
  let mvps = 0, hofs = 0;
  for (const id in s.players) {
    const p = s.players[id];
    const mine = p.seasons.filter(ps => coached(ps.teamId, ps.year));
    if (!mine.length) continue;
    const peak = Math.max(...mine.map(ps => ps.ovr));
    const m = p.awards.filter(a => { const y = /^MVP \(Y(\d+)\)$/.exec(a); return y && mine.some(ps => ps.year === Number(y[1])); }).length;
    mvps += m; if (hof.has(p.id)) hofs++;
    rows.push({ name: p.name, pos: p.pos, peak, mvps: m, hof: hof.has(p.id), score: peak + m * 6 + (hof.has(p.id) ? 4 : 0) + mine.length * 0.3 });
  }
  const stars = rows.sort((a, b) => b.score - a.score).slice(0, 5).map(({ score: _s, ...r }) => r);
  return { clubs: [...byClub.values()].sort((a, b) => b.seasons - a.seasons), coy: c.coy?.length ?? 0, mvps, hofs, stars };
}

/** One career, as the Hall keeps it. The id stays the same for a save, so a career is never listed twice. */
export function hallEntry(s: Save, ended = Date.now()): HallEntry {
  const c = s.coach;
  const clubs: string[] = [];
  for (const st of c.stops) { const t = s.teams[st.teamId]; if (t && !clubs.includes(t.name)) clubs.push(t.name); }
  const l = legacyOf(s);
  return { id: `${s.createdAt}-${c.name}`, name: c.name, seasons: c.seasons, w: c.w + c.playoffW, l: c.l + c.playoffL, titles: c.titles, fired: c.fired, tier: l.tier, pts: l.pts, clubs, ended, detail: careerDetail(s) };
}
/** Worth keeping: a career that got past its first game. */
export const hallWorthy = (s: Save): boolean => s.coach.w + s.coach.l > 0;
/** Add or update a career in a hall list, best first. */
export function addToHall(hall: HallEntry[], e: HallEntry): HallEntry[] {
  return [...hall.filter(h => h.id !== e.id), e].sort((a, b) => b.pts - a.pts).slice(0, 30);
}
