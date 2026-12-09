// Looking back at a draft: grading a club's class on draft night, and calling out the steals and the
// busts once a class has had a few seasons to show what it is.
import { clamp, ovr, stars } from '../ratings';
import type { Player, Save } from '../types';
import { NUM_TEAMS } from '../constants';
import { prospectCeiling, pushNews } from './economy';

const overall = (p: Player): number => (p.draft!.round - 1) * NUM_TEAMS + p.draft!.pick;
const classOf = (save: Save, year: number): Player[] => Object.values(save.players).filter(p => p.draft && p.draft.year === year);
const starWords = (v: number): string => `${String(stars(v)).replace('.5', ' and a half')}-star`;

export interface DraftGrade { grade: string; line: string }
/** The ceiling the user's scouts showed him on draft night: exact once scouted, the middle of the range before. */
const seenCeiling = (save: Save, p: Player): number => { const c = prospectCeiling(save, p); return c.known ? c.lo : (c.lo + c.hi) / 2; };
const GRADES = ['F', 'D', 'C', 'B', 'A'];
/**
 * A club's draft-night grade: the stars its picks' ceilings showed, against where it picked them. Equal stars
 * rank equal (a 5-star taken second is never a reach), early picks count far more than late ones, and landing
 * a 4.5- or 5-star ceiling is never worse than a B.
 */
export function gradeDraft(save: Save, teamId: number, year = save.year): DraftGrade | null {
  const all = classOf(save, year);
  const mine = all.filter(p => p.draft!.teamId === teamId);
  if (!mine.length) return null;
  const st = (p: Player) => stars(seenCeiling(save, p));
  // his rank in the class by stars: one more than the number with strictly more stars
  const rank = (p: Player) => 1 + all.filter(q => st(q) > st(p)).length;
  const delta = (p: Player) => clamp(overall(p) - rank(p), -12, 12);
  // positive: you found more than the slot promised; the first picks of the night count the most
  let sum = 0, wsum = 0;
  for (const p of mine) { const w = 1 / overall(p); sum += w * (delta(p) / Math.sqrt(overall(p))); wsum += w; }
  const score = sum / wsum;
  let gi = score >= 1.2 ? 4 : score >= 0.4 ? 3 : score >= -0.4 ? 2 : score >= -1.2 ? 1 : 0;
  const topStars = Math.max(...mine.map(st));
  if (topStars >= 4.5) gi = Math.max(gi, 3);
  const best = mine.slice().sort((a, b) => delta(b) - delta(a) || st(b) - st(a))[0];
  const line = delta(best) >= 3
    ? `${best.name} at #${overall(best)} could be a steal: the scouts see a ${starWords(seenCeiling(save, best))} ceiling.`
    : (() => { const top = mine.slice().sort((a, b) => st(b) - st(a))[0]; return `Your best prospect, ${top.name}, has a ${starWords(seenCeiling(save, top))} ceiling.`; })();
  return { grade: GRADES[gi], line };
}

/** Two and four seasons on, the papers say who the steals and busts of a draft class were. */
export function draftLookback(save: Save): void {
  for (const back of [2, 4]) {
    const year = save.year - back;
    const cls = classOf(save, year).filter(p => !p.retired || p.seasons.length > 0);
    if (cls.length < 10) continue;
    const now = (p: Player) => Math.max(ovr(p), ...p.seasons.slice(-1).map(s => s.ovr));
    const sorted = cls.slice().sort((a, b) => now(b) - now(a));
    const top5 = sorted.slice(0, 5).map(p => p.id);
    // a steal: one of the five best of the class, taken outside the top ten
    const steal = sorted.slice(0, 5).filter(p => overall(p) > 10).sort((a, b) => overall(b) - overall(a))[0];
    // a bust: a top-three pick who is not even in the better half of his class
    const bust = cls.filter(p => overall(p) <= 3 && !top5.includes(p.id) && sorted.indexOf(p) >= cls.length / 2).sort((a, b) => overall(a) - overall(b))[0];
    for (const [p, what] of [[steal, 'steal'], [bust, 'bust']] as const) {
      if (!p) continue;
      const by = save.teams[p.draft!.teamId];
      const mine = p.draft!.teamId === save.userTeamId || p.teamId === save.userTeamId;
      const text = what === 'steal'
        ? `The steal of the Season ${year} draft: ${p.name}, taken #${overall(p)} by the ${by?.name ?? 'league'}, is now a ${starWords(now(p))} player.`
        : `The bust of the Season ${year} draft: ${p.name}, the #${overall(p)} pick of the ${by?.name ?? 'league'}, has never become more than a ${starWords(now(p))} player.`;
      pushNews(save, 'draft', text, mine, mine);
    }
  }
}

/**
 * A young player's surprise shows over his first two summers: half after his first season, the rest after his
 * second. A big one makes the news: the bust everyone saw coming too late, the steal nobody saw at all.
 * Call before he develops for the summer, so the new ceiling is the one he grows toward.
 */
export function revealFate(save: Save, p: Player): void {
  if (p.fate === undefined || p.retired || save.draftClass.includes(p.id)) return;
  const second = !!p.fateHalf;
  const part = second ? p.fate : Math.trunc(p.fate / 2);
  // a bust's ceiling falls, but never below what he already is
  p.potential = clamp(p.potential + part, Math.min(ovr(p), p.potential), 99);
  if (!second) { p.fate -= part; p.fateHalf = true; return; }
  delete p.fate; delete p.fateHalf;
  // the big ones make the news: always for your own players, and for first-round picks around the league
  const mine = p.teamId === save.userTeamId;
  if (!mine && !(p.draft && p.draft.round === 1)) return;
  const team = p.teamId !== null ? save.teams[p.teamId] : null;
  const who = `${p.name}${team ? ` (${team.name})` : ''}`;
  if (part >= 4) pushNews(save, 'draft', `${who} has blown past what the scouts saw: he looks like a ${starWords(p.potential)} talent now.`, mine, mine);
  else if (part <= -4) pushNews(save, 'draft', `${who} has stalled. The ceiling the scouts saw is not there: ${starWords(p.potential)} at best now.`, mine, mine);
}
