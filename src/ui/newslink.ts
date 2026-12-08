// Where a story comes from: tapping a headline takes you to the player it is about, or else to the screen
// that deals with it (a trade to Trades, a hire to Staff), so a notification is never a dead end.
import { isUnlocked } from '../core/org/progress';
import type { Feature } from '../core/org/progress';
import type { Player, Save } from '../core/types';

type News = Save['news'][number];
export interface NewsLink { to: string; params?: Record<string, unknown> }

/** The player a story names: yours first, then anyone still playing, then anyone at all. Full names, then "B. Bowman". */
export function namedPlayer(save: Save, text: string): Player | null {
  const mine = new Set(save.teams[save.userTeamId].roster);
  const all = Object.values(save.players);
  const rank = (p: Player) => (mine.has(p.id) ? 0 : !p.retired ? 1 : 2);
  const full = all.filter(p => text.includes(p.name)).sort((a, b) => rank(a) - rank(b) || b.name.length - a.name.length);
  if (full.length) return full[0];
  const short = all.filter(p => { const i = p.name.indexOf(' '); return i > 0 && text.includes(`${p.name[0]}. ${p.name.slice(i + 1)}`); }).sort((a, b) => rank(a) - rank(b));
  return short.length && rank(short[0]) === 0 ? short[0] : null;
}

const BY_KIND: Partial<Record<News['kind'], string>> = {
  trade: 'trades', signing: 'roster', injury: 'roster', staff: 'staff', draft: 'scouting', award: 'history', game: 'schedule',
};

export function newsLink(save: Save, n: News): NewsLink | null {
  if (n.list) return { to: 'rankings', params: { list: n.list } };
  const p = namedPlayer(save, n.text);
  if (p) return { to: 'player', params: { id: p.id } };
  const to = BY_KIND[n.kind];
  if (!to) return null;
  const gated: string[] = ['trades', 'staff', 'scouting', 'history', 'schedule', 'roster'];
  if (gated.includes(to) && !isUnlocked(save, to as Feature)) return null;
  // the draft board lives in the offseason once the draft is on
  if (to === 'scouting' && save.phase === 'offseason') return { to: 'offseason' };
  return { to };
}
