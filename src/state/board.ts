// The world leaderboard, from the game's side. The game never needs it: legacy is counted on the device as
// always, and the board is only fetched (and your best career sent, if you joined) when the game opens online.
// The last board seen is kept, so offline it still shows.
import type { Save } from '../core/types';
import { hallEntry, hallWorthy } from '../core/org/legacy';
import type { CareerDetail } from '../core/org/legacy';
import { loadHall } from './hall';
import { isNative } from './native';
import { loadMe } from './coach';
import { courtStyle, decorOf, logoChoice, prog } from '../core/org/progress';
import { FACILITY_KEYS } from '../core/types';

export const BOARD_API = 'https://retrohoops-api.austinf.me';
export interface BoardLook { skin: number; hair: number; hairColor: number; primary: string; secondary: string;
  /** His home court: the floor style, the club's name on it, and the title years in the rafters. */
  court?: string; club?: string; abbr?: string; titles?: number[];
  /** A floor they put together (the court is then its wood), the centre logo, retired numbers, and their buildings: levels and paint. */
  pat?: string; logo?: string; retired?: number[]; fac?: number[]; decor?: string[] }
export interface BoardRow { detail?: CareerDetail | null; name: string; pts: number; tier: string; titles: number; w: number; l: number; seasons: number; clubs: string[]; active: boolean; me?: boolean; look?: BoardLook | null }
export interface BoardCache { at: number; rows: BoardRow[]; rank: number | null; total: number }

const KEY = 'retro-hoops-board-key', JOIN = 'retro-hoops-board', CACHE = 'retro-hoops-board-cache', LEAVE = 'retro-hoops-board-leave';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } };

/** This device's own key: random, made once, never shown. The board files your row under a hash of it. */
function deviceKey(): string {
  let k = get(KEY);
  if (!k || k.length < 32) {
    const b = crypto.getRandomValues(new Uint8Array(32));
    k = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    set(KEY, k);
  }
  return k;
}

/** Every coach is on the board unless they left it in Settings. */
export const boardChoice = (): 'yes' | 'no' => (get(JOIN) === 'no' ? 'no' : 'yes');
/** The one-time note that you are on the board (and how to leave) has been shown. */
export const boardTold = (): boolean => get('retro-hoops-board-told') === '1';
export const markBoardTold = (): void => set('retro-hoops-board-told', '1');
export const loadBoard = (): BoardCache | null => { try { return JSON.parse(get(CACHE) ?? 'null'); } catch { return null; } };

/** Your best career ever on this device: any finished one in the Hall of Coaches, or the one you are playing. */
export function bestCareer(save: Save | null) {
  const now = save && hallWorthy(save) ? { ...hallEntry(save), active: true } : null;
  const best = [...loadHall().map(h => ({ ...h, active: false })), ...(now ? [now] : [])].sort((a, b) => b.pts - a.pts)[0];
  if (!best) return null;
  // the one being played is the same career as its Hall entry (kept when it ends): it is active
  const active = !!now && (best.id === now.id || best.pts === now.pts && best.name === now.name);
  // how you look on the podium: your coach, in your club's colors
  const me = loadMe(save), team = save ? save.teams[save.userTeamId] : null;
  const look = me ? { ...me.look, primary: team?.colors.primary ?? '#ff8a3c', secondary: team?.colors.secondary ?? '#f4e9d0',
    ...(save && team ? clubLook(save) : {}) } : null;
  return { name: best.name, pts: best.pts, tier: best.tier, titles: best.titles, w: best.w, l: best.l, seasons: Math.max(1, best.seasons), clubs: best.clubs, active, look, detail: best.detail ?? null };
}

/** The club's side of the look: its floor, its banners and numbers, and its buildings for a tour. */
function clubLook(save: Save): Partial<BoardLook> {
  const team = save.teams[save.userTeamId], p = prog(save);
  const custom = p.court === 'custom' && p.floor;
  const logo = logoChoice(save);
  return {
    court: custom ? p.floor!.wood : courtStyle(save).id, ...(custom ? { pat: p.floor!.pattern } : {}), ...(logo !== 'letters' ? { logo } : {}),
    club: team.name, abbr: team.abbr, titles: team.titles.slice(-12), retired: (team.retired ?? []).map(r => r.num).slice(0, 6),
    fac: FACILITY_KEYS.map(k => Math.max(1, Math.min(5, team.facilities[k]?.level ?? 1))), decor: FACILITY_KEYS.map(k => decorOf(save, k)),
  };
}

let busy: Promise<BoardCache | null> | null = null;
/** Fetch the board, sending your best career first if you joined. Quietly does nothing offline. */
export function syncBoard(save: Save | null): Promise<BoardCache | null> {
  if (busy) return busy;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(loadBoard());
  // on a phone on mobile data, read the board you have; it updates next time you are on Wi-Fi
  const conn = (navigator as Navigator & { connection?: { type?: string } }).connection;
  if (isNative() && conn?.type === 'cellular' && loadBoard()) return Promise.resolve(loadBoard());
  const entry = boardChoice() === 'yes' ? bestCareer(save) : null;
  busy = (async () => {
    try {
      // a leave that did not get through last time (offline): send it now
      if (boardChoice() !== 'yes' && get(LEAVE)) await leave();
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`${BOARD_API}/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: deviceKey(), ...(entry ? { entry } : {}) }), signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) return loadBoard();
      const j = (await r.json()) as { rows: BoardRow[]; rank: number | null; total: number };
      const c: BoardCache = { at: Date.now(), rows: j.rows ?? [], rank: boardChoice() === 'yes' ? j.rank ?? null : null, total: j.total ?? 0 };
      set(CACHE, JSON.stringify(c));
      listeners.forEach(f => f(c));
      return c;
    } catch { return loadBoard(); } finally { busy = null; }
  })();
  return busy;
}

/** Join (sends your best career) or leave (takes your row off the board). */
export async function setBoardChoice(join: boolean, save: Save | null): Promise<void> {
  set(JOIN, join ? 'yes' : 'no');
  if (join) { set(LEAVE, null); await syncBoard(save); return; }
  const c = loadBoard();
  if (c) set(CACHE, JSON.stringify({ ...c, rank: null, rows: c.rows.filter(r => !r.me) }));
  listeners.forEach(f => f(loadBoard()!));
  set(LEAVE, '1');
  try { await leave(); } catch { /* offline: sent next time the game opens online */ }
}
async function leave(): Promise<void> {
  const r = await fetch(`${BOARD_API}/leave`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: deviceKey() }) });
  if (r.ok) set(LEAVE, null);
}

const listeners = new Set<(c: BoardCache) => void>();
export const onBoard = (f: (c: BoardCache) => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
