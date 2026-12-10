// Inside the club's buildings, in pixels: what you see when you tap one on the Facilities screen (or tour
// another coach's). Each room fills up with every level, wears down when it is run down, has work going on
// while an upgrade is under way, and is painted in the style the club picked.
import type { FacilityKey, Player } from '../core/types';
import { drawText, textWidth } from './font';
import { TOP, drawCrowd, drawHoop, drawPlayer, shade } from './render';

export const IW = 240, IH = 150;
/** Where the back wall meets the floor. */
const WY = 60;

/** How a room is painted. `auto` grows with the level: bare concrete, then cream, then the club's colors. */
export type DecorId = 'auto' | 'team' | 'classic' | 'retro' | 'dark' | 'marble';

export interface RoomOpts {
  key: FacilityKey; level: number; condition: number; pending?: number;
  p1: string; p2: string; abbr: string;
  /** Title years and retired numbers, for the Trophy Room (and the arena's rafters, via `court`). */
  titles: number[]; retired: number[];
  decor?: DecorId | string;
  /** People in the room: the club's players (their looks), in order. */
  people: Player[];
  /** The club's home floor, already built (makeCourt): the arena shows it. */
  court?: HTMLCanvasElement;
  t: number;
}

/** A short line under each room: what this level is. */
export const ROOM_TAG: Record<FacilityKey, string[]> = {
  arena: ['A HALF-EMPTY GYM', 'A LOUDER CROWD', 'PACKED MOST NIGHTS', 'A REAL HOME EDGE', 'THE FORTRESS'],
  training: ['BASIC GYM', 'A PROPER WEIGHT ROOM', 'CARDIO AND COACHING', 'RECOVERY ZONE', 'ELITE DEVELOPMENT'],
  medical: ['A FIRST-AID KIT', 'A TREATMENT ROOM', 'SCANS ON SITE', 'A FULL CLINIC', 'THE BEST CARE THERE IS'],
  scouting: ['ONE DESK, ONE TV', 'A REAL OFFICE', 'THE DRAFT BOARD', 'A WALL OF SCREENS', 'NOTHING STAYS HIDDEN'],
  store: ['A MERCH CART', 'A REAL SHOP', 'JERSEYS IN THE WINDOW', 'TWO FLOORS OF GEAR', 'THE FLAGSHIP MEGASTORE'],
  trophy: ['A HALLWAY CASE', 'BANNERS GO UP', 'NUMBERS ON THE WALL', 'A ROOM OF GLASS', 'A HALL OF LEGENDS'],
};
export const ROOM_NAME: Record<FacilityKey, string> = {
  arena: 'ARENA', training: 'TRAINING CENTER', medical: 'MEDICAL CENTER', scouting: 'SCOUTING OFFICE', store: 'TEAM STORE', trophy: 'TROPHY ROOM',
};

type G = CanvasRenderingContext2D;
const R = (g: G, x: number, y: number, w: number, h: number, c: string): void => {
  g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
const hash = (n: number): number => {
  let h = Math.imul(n | 0, 2654435761) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
/** Stand-ins when a club has no players to show (a tour with no roster). */
const GUESTS: Player[] = [0, 1, 2, 3, 4, 5].map(i => ({ id: -50 - i, num: [3, 11, 24, 7, 32, 15][i], look: { skin: (i * 2 + 1) % 5, hair: (i * 3) % 6, hairColor: i % 5, height: [1, 0, 2, 1, 2, 0][i] } }) as unknown as Player);

interface Paint { wall: string; wallD: string; trim: string; floor: string; floorD: string; tiles?: boolean; carpet?: boolean; stripes?: string }
interface Ctx { g: G; o: RoomOpts; t: number; pn: Paint; who: (i: number) => Player }

// ---- the room's shell ---------------------------------------------------------------------
function paintFor(o: RoomOpts): Paint {
  const d = o.decor ?? 'auto', L = o.level;
  const floorOf = (k: FacilityKey): Pick<Paint, 'floor' | 'floorD' | 'tiles' | 'carpet'> =>
    k === 'medical' ? { floor: '#d8dce4', floorD: '#c2c8d2', tiles: true }
    : k === 'scouting' ? { floor: '#4a5068', floorD: '#40465c', carpet: true }
    : k === 'trophy' ? { floor: '#7a3434', floorD: '#6a2c2c', carpet: true }
    : k === 'store' ? { floor: '#cfc6b4', floorD: '#bdb4a2', tiles: true }
    : { floor: '#c89a5a', floorD: '#b4864a' };
  const base = floorOf(o.key);
  if (d === 'team') return { ...base, wall: o.p1, wallD: shade(o.p1, 0.8), trim: o.p2 };
  if (d === 'classic') return { ...base, wall: '#d8ccb0', wallD: '#c4b89c', trim: '#8a6a4a' };
  if (d === 'retro') return { ...base, wall: '#c8642a', wallD: '#b05420', trim: '#f0c860', stripes: '#7a3a1a', ...(base.carpet ? { floor: '#8a5a2a', floorD: '#7a4e22' } : {}) };
  if (d === 'dark') return { ...base, wall: '#24222e', wallD: '#1c1a26', trim: o.p1, floor: shade(base.floor, 0.45), floorD: shade(base.floorD, 0.45) };
  if (d === 'marble') return { ...base, wall: '#e8e4ec', wallD: '#d4d0dc', trim: '#d4a82a', floor: '#e0dce6', floorD: '#a8a4b4', tiles: true };
  // as built: concrete, then cream, then the club's own colors
  if (L <= 2) return { ...base, wall: '#6a6470', wallD: '#585260', trim: '#4a4450', ...(o.key === 'training' || o.key === 'arena' ? { floor: '#8a7a68', floorD: '#7a6a58' } : {}) };
  if (L === 3) return { ...base, wall: '#b8ae98', wallD: '#a49a84', trim: o.p1 };
  return { ...base, wall: o.p1, wallD: shade(o.p1, 0.8), trim: o.p2 };
}

function shell(c: Ctx): void {
  const { g, pn } = c;
  R(g, 0, 0, IW, WY, pn.wall);
  for (let x = 0; x < IW; x += 24) R(g, x, 0, 1, WY - 4, pn.wallD);
  if (pn.stripes) { R(g, 0, 34, IW, 3, pn.stripes); R(g, 0, 39, IW, 2, pn.trim); R(g, 0, 43, IW, 1, pn.stripes); }
  R(g, 0, WY - 4, IW, 4, pn.wallD);
  R(g, 0, WY - 5, IW, 1, pn.trim);
  R(g, 0, WY, IW, IH - WY, pn.floor);
  if (pn.tiles) {
    for (let y = WY + 8; y < IH; y += 9) R(g, 0, y, IW, 1, pn.floorD);
    for (let y = WY, k = 0; y < IH; y += 9, k++) for (let x = (k % 2) * 6; x < IW; x += 12) R(g, x, y, 1, 9, pn.floorD);
    if (c.o.decor === 'marble') for (let i = 0; i < 18; i++) R(g, hash(i + 3) * IW, WY + hash(i + 9) * (IH - WY), 5, 1, '#c8c4d2');
  } else if (pn.carpet) {
    for (let i = 0; i < 160; i++) R(g, hash(i + 11) * IW, WY + hash(i + 17) * (IH - WY), 1, 1, pn.floorD);
    R(g, 0, WY, IW, 2, shade(pn.floor, 0.85));
  } else {
    for (let y = WY + 4; y < IH; y += 6) R(g, 0, y, IW, 1, pn.floorD);
    for (let y = WY, k = 0; y < IH; y += 6, k++) for (let x = (k % 2) * 20; x < IW; x += 40) R(g, x, y, 1, 6, pn.floorD);
  }
}

// ---- furniture ------------------------------------------------------------------------------
const lamp = (g: G, x: number, on: boolean): void => { R(g, x, 0, 1, 4, '#3a3848'); R(g, x - 4, 4, 9, 2, '#3a3848'); if (on) R(g, x - 3, 6, 7, 1, '#fff4b0'); };
const plant = (g: G, x: number, y: number): void => { R(g, x, y + 6, 6, 6, '#8a5a3a'); R(g, x - 1, y, 8, 6, '#3c8c3c'); R(g, x + 1, y - 3, 4, 3, '#4aa84a'); };
const poster = (g: G, x: number, y: number, txt: string, c1: string, c2: string): void => {
  R(g, x, y, 22, 16, c1); R(g, x + 1, y + 1, 20, 14, shade(c1, 0.7)); drawText(g, txt, x + 11, y + 5, c2, { align: 'center' });
};
const sign = (g: G, cx: number, y: number, txt: string, c1: string, c2: string): void => {
  const w = textWidth(txt) + 8; R(g, cx - w / 2 - 1, y - 1, w + 2, 11, c2); R(g, cx - w / 2, y, w, 9, c1); drawText(g, txt, cx, y + 2, c2, { align: 'center' });
};
const bench = (g: G, x: number, y: number, c = '#a03030'): void => { R(g, x, y, 20, 4, c); R(g, x + 2, y + 4, 2, 4, '#3a3a48'); R(g, x + 16, y + 4, 2, 4, '#3a3a48'); };
const rack = (g: G, x: number, y: number): void => {
  R(g, x, y, 2, 22, '#5a5a6a'); R(g, x + 16, y, 2, 22, '#5a5a6a'); R(g, x - 2, y + 6, 22, 2, '#c8c8d0');
  R(g, x - 4, y + 3, 3, 8, '#2a2840'); R(g, x + 19, y + 3, 3, 8, '#2a2840');
};
const dumbbells = (g: G, x: number, y: number, n: number): void => {
  R(g, x, y + 8, n * 6 + 2, 2, '#3a3a48');
  for (let i = 0; i < n; i++) { R(g, x + 1 + i * 6, y + 4, 5, 2, '#2a2840'); R(g, x + 1 + i * 6, y, 5, 2, '#2a2840'); R(g, x + 3 + i * 6, y + 2, 1, 2, '#c8c8d0'); }
};
const treadmill = (g: G, x: number, y: number, t: number): void => {
  R(g, x, y, 14, 22, '#2a2840'); R(g, x + 2, y + 2, 10, 18, '#4a4a5a');
  for (let k = 0; k < 4; k++) R(g, x + 2, y + 2 + ((k * 5 + Math.floor(t * 20)) % 18), 10, 1, '#6a6a7a');
  R(g, x + 1, y - 8, 12, 4, '#5a5a6a'); R(g, x + 4, y - 7, 6, 2, '#5fd35f');
};
const mat = (g: G, x: number, y: number, c: string): void => { R(g, x, y, 26, 10, c); R(g, x, y, 26, 1, shade(c, 1.2)); };
const pool = (g: G, x: number, y: number, w: number, h: number, t: number): void => {
  R(g, x - 2, y - 2, w + 4, h + 4, '#e8e4f0'); R(g, x, y, w, h, '#3aa0d8');
  for (let k = 0; k < 5; k++) R(g, x + 3 + ((k * 13 + Math.floor(t * 6)) % (w - 8)), y + 3 + ((k * 3) % (h - 4)), 5, 1, '#8fd8f8');
};
const tub = (g: G, x: number, y: number, t: number): void => {
  R(g, x, y, 18, 10, '#c8ccd8'); R(g, x + 2, y + 2, 14, 5, '#8fd8f8');
  if (Math.floor(t * 3) % 2) R(g, x + 5, y + 1, 1, 1, '#ffffff'); else R(g, x + 11, y + 1, 1, 1, '#ffffff');
};
const bed = (g: G, x: number, y: number): void => { R(g, x, y, 26, 8, '#e8e8f0'); R(g, x, y, 7, 4, '#ffffff'); R(g, x + 1, y + 8, 2, 4, '#7a7a8a'); R(g, x + 23, y + 8, 2, 4, '#7a7a8a'); R(g, x + 7, y + 2, 19, 5, '#8fb8e0'); };
const cabinet = (g: G, x: number, y: number): void => { R(g, x, y, 14, 16, '#f0f0f4'); R(g, x + 1, y + 1, 12, 14, '#dcdce4'); R(g, x + 5, y + 4, 4, 8, '#e04040'); R(g, x + 3, y + 6, 8, 4, '#e04040'); };
const screen = (g: G, x: number, y: number, w: number, h: number, t: number, seed: number, c: string): void => {
  R(g, x - 1, y - 1, w + 2, h + 2, '#1b1726'); R(g, x, y, w, h, '#1e3a2a');
  // a tiny court with dots moving on it
  R(g, x + 1, y + h - 3, w - 2, 1, '#3a6a4a');
  for (let k = 0; k < 3; k++) {
    const px = x + 2 + ((Math.sin(t * (1 + k * 0.3) + seed + k) + 1) / 2) * (w - 5);
    R(g, px, y + 2 + ((k * 3 + seed) % Math.max(1, h - 5)), 2, 2, k === 0 ? c : '#e8e4f8');
  }
};
const desk = (g: G, x: number, y: number, w = 30): void => { R(g, x, y, w, 5, '#8a6a4a'); R(g, x, y, w, 1, '#a8885a'); R(g, x + 1, y + 5, 2, 7, '#6a4a2a'); R(g, x + w - 3, y + 5, 2, 7, '#6a4a2a'); };
const chair = (g: G, x: number, y: number): void => { R(g, x, y, 7, 3, '#2a2840'); R(g, x + 1, y - 6, 5, 6, '#3a3858'); R(g, x + 3, y + 3, 1, 3, '#2a2840'); };
const trophy = (g: G, x: number, y: number, c = '#ffd23c'): void => {
  R(g, x + 1, y, 6, 4, c); R(g, x, y, 1, 2, c); R(g, x + 7, y, 1, 2, c); R(g, x + 3, y + 4, 2, 2, c); R(g, x + 1, y + 6, 6, 2, '#6a4a2a'); R(g, x + 2, y + 1, 1, 2, '#fff4b0');
};
const banner = (g: G, x: number, y: number, yr: number, c1: string, c2: string): void => {
  R(g, x, y, 14, 20, c1); R(g, x, y + 20, 7, 3, c1); R(g, x + 7, y + 20, 7, 3, c1); R(g, x + 1, y + 1, 12, 1, c2);
  drawText(g, String(yr).slice(-3), x + 7, y + 8, c2, { align: 'center' });
};
const jersey = (g: G, x: number, y: number, n: number, c1: string, c2: string): void => {
  R(g, x, y, 16, 18, c2); R(g, x + 3, y, 10, 3, shade(c2, 0.85)); R(g, x - 2, y + 1, 3, 5, c2); R(g, x + 15, y + 1, 3, 5, c2);
  drawText(g, String(n), x + 8, y + 7, c1, { align: 'center' });
};
const glassCase = (g: G, x: number, y: number, w: number, cups: number, seed: number): void => {
  R(g, x, y, w, 26, '#2a2030'); R(g, x + 2, y + 2, w - 4, 20, 'rgba(160,210,240,0.22)'); R(g, x, y + 26, w, 4, '#8a6a4a');
  R(g, x + 3, y + 3, 1, 6, 'rgba(255,255,255,0.35)');
  const n = Math.min(cups, Math.floor((w - 6) / 11));
  for (let k = 0; k < n; k++) trophy(g, x + 4 + k * 11, y + 13, hash(seed + k) < 0.2 ? '#c8c8d0' : '#ffd23c');
};
const rail = (g: G, x: number, y: number, w: number, c1: string, c2: string, n: number): void => {
  R(g, x, y, w, 1, '#c8c8d0'); R(g, x, y, 1, 24, '#8a8a9a'); R(g, x + w - 1, y, 1, 24, '#8a8a9a');
  for (let k = 0; k < n; k++) { const jx = x + 3 + k * Math.floor((w - 6) / n); R(g, jx, y + 1, 8, 10, k % 3 === 2 ? '#f4f4f4' : k % 2 ? c2 : c1); R(g, jx + 2, y + 1, 4, 2, shade(k % 2 ? c2 : c1, 0.8)); }
};
const shelf = (g: G, x: number, y: number, w: number, kind: 'balls' | 'hats' | 'shoes', c1: string, c2: string): void => {
  R(g, x, y + 7, w, 2, '#8a6a4a');
  for (let k = 0; k + 6 <= w; k += 7) {
    if (kind === 'balls') { R(g, x + k + 1, y + 2, 5, 5, '#e07a30'); R(g, x + k + 3, y + 2, 1, 5, '#7a3a10'); }
    else if (kind === 'hats') { R(g, x + k + 1, y + 3, 5, 4, k % 14 ? c1 : c2); R(g, x + k, y + 6, 4, 1, k % 14 ? c1 : c2); }
    else { R(g, x + k + 1, y + 4, 5, 3, k % 14 ? '#f4f4f4' : c1); R(g, x + k + 1, y + 6, 6, 1, '#2a2840'); }
  }
};
/** A person in staff clothes (the game's own player sprite in a polo). */
function staff(c: Ctx, i: number, x: number, y: number, pose: 'stand' | 'shoot' | 'celebrate' = 'stand', polo = '#e8e4f8', face = 0): void {
  drawPlayer(c.g, { x, y, player: c.who(i), jersey: polo, trim: '#4a4766', run: -1, face, lift: 0, pose });
}
function athlete(c: Ctx, i: number, x: number, y: number, extra: Partial<Parameters<typeof drawPlayer>[1]> = {}): void {
  drawPlayer(c.g, { x, y, player: c.who(i), jersey: c.o.p1, trim: c.o.p2, run: -1, face: 0, lift: 0, ...extra });
}
/** Someone strolling back and forth between two points. */
function stroll(c: Ctx, i: number, x0: number, x1: number, y: number, speed: number, polo?: string): void {
  const span = x1 - x0, ph = ((c.t * speed + i * 37) % (span * 2) + span * 2) % (span * 2);
  const right = ph < span, x = right ? x0 + ph : x1 - (ph - span);
  drawPlayer(c.g, { x, y, player: c.who(i), jersey: polo ?? c.o.p1, trim: polo ? '#4a4766' : c.o.p2, run: (c.t * 2.2 + i * 0.3) % 1, face: right ? 1 : -1, lift: 0 });
}
const pulse = (t: number, period: number, off = 0): boolean => Math.floor(t / period + off) % 2 === 0;

// ---- the rooms ------------------------------------------------------------------------------
function training(c: Ctx): void {
  const { g, o, t, pn } = c, L = o.level;
  if (L >= 5) { R(g, 0, 20, IW, 2, pn.trim); drawText(g, 'ELITE PERFORMANCE', IW / 2, 28, pn.trim, { align: 'center' }); }
  else if (L >= 2) sign(g, 120, 16, `${o.abbr} TRAINING`, o.p1, o.p2);
  else { R(g, 30, 18, 14, 18, '#c8c0a8'); drawText(g, 'GYM', 37, 24, '#4a4450', { align: 'center' }); }
  if (L >= 4) { poster(g, 8, 32, String(c.who(0).num), o.p1, o.p2); poster(g, 210, 32, String(c.who(2).num), o.p1, o.p2); }
  if (L <= 2) R(g, 180, 30, 10, 26, '#4a4450');
  // a wall hoop from level 2
  if (L >= 2) { R(g, 64, 22, 18, 12, '#f4f4f4'); R(g, 69, 26, 8, 5, '#e04040'); R(g, 68, 33, 10, 1, '#ff8a3c'); }
  dumbbells(g, L >= 5 ? 118 : 160, 62, Math.min(5, 2 + L));
  // the lifter: up, down
  const up = pulse(t, 0.8);
  bench(g, L >= 5 ? 80 : 96, 98); rack(g, L >= 5 ? 82 : 98, 80);
  athlete(c, 4, L >= 5 ? 90 : 106, 104, { pose: up ? 'shoot' : 'stand' });
  if (L >= 2) { const bx = L >= 5 ? 118 : 150; bench(g, bx, 116, '#3a3a8a'); athlete(c, 1, bx + 10, 126, { pose: pulse(t, 0.9, 0.5) ? 'shoot' : 'stand' }); }
  if (L >= 3) { treadmill(g, 14, 70, t); treadmill(g, 34, 70, t + 0.4); athlete(c, 2, 21, 90, { run: (t * 2.4) % 1 }); athlete(c, 3, 41, 90, { run: (t * 2.4 + 0.5) % 1 }); }
  if (L >= 3) staff(c, 5, 60, 128, pulse(t, 1.6) ? 'celebrate' : 'stand', '#2a2840');
  if (L >= 4) { mat(g, 190, 122, '#5a8a5a'); tub(g, L >= 5 ? 200 : 190, 70, t); }
  if (L >= 5) { pool(g, 160, 84, 64, 30, t); plant(g, 6, 124); plant(g, 228, 66); }
  if (L === 1) athlete(c, 0, 60, 120);
}

function medical(c: Ctx): void {
  const { g, o, t, pn } = c, L = o.level;
  // a red cross on the wall
  R(g, 112, 12, 16, 6, '#e04040'); R(g, 117, 7, 6, 16, '#e04040');
  cabinet(g, 14, 34);
  bed(g, 40, 92);
  athlete(c, 0, 52, 96, { pose: 'dejected' });
  if (L >= 2) { bed(g, 150, 92); athlete(c, 1, 160, 96); staff(c, 4, 184, 106, 'stand', '#ffffff', -1); }
  if (L >= 3) {
    // an X-ray on a light box
    R(g, 160, 18, 26, 20, '#1b1726'); R(g, 162, 20, 22, 16, '#c8e0f0');
    R(g, 172, 22, 2, 12, '#ffffff'); R(g, 168, 24, 10, 1, '#ffffff'); R(g, 169, 28, 8, 1, '#ffffff'); R(g, 170, 32, 6, 1, '#ffffff');
    // a curtain
    R(g, 34, 66, 1, 26, '#c8c8d0'); for (let k = 0; k < 4; k++) R(g, 35, 66 + k * 6, 8, 5, '#8fb8e0');
  }
  if (L >= 4) { tub(g, 90, 124, t); staff(c, 5, 30, 132, 'stand', '#5fa8d8', 1); R(g, 200, 34, 30, 18, '#f0f0f4'); drawText(g, 'REHAB', 215, 40, pn.trim === '#4a4450' ? '#4a4766' : '#4a4766', { align: 'center' }); }
  if (L >= 5) {
    // the scanner: a big ring with a bed through it
    R(g, 96, 30, 44, 34, '#e8e8f0'); R(g, 106, 38, 24, 20, '#2a2840'); R(g, 108, 40, 20, 16, '#3a3858');
    R(g, 92, 56, 52, 4, '#c8c8d8'); R(g, 115, 32, 6, 2, pulse(t, 0.5) ? '#5fd35f' : '#2a8a3a');
    plant(g, 226, 120);
    // a heart monitor
    R(g, 192, 72, 22, 14, '#1b1726');
    for (let k = 0; k < 20; k++) { const ph = (k + Math.floor(t * 12)) % 20; R(g, 193 + k, 79 - (ph === 5 ? 4 : ph === 6 ? -2 : 0), 1, 1, '#5fd35f'); }
  }
}

function scouting(c: Ctx): void {
  const { g, o, t, pn } = c, L = o.level;
  // the desk with its little TV
  desk(g, 20, 92); R(g, 26, 80, 16, 12, '#3a3848'); screen(g, 28, 82, 12, 8, t, 1, o.p1); chair(g, 34, 112);
  staff(c, 3, 38, 116, 'stand', '#8a6a4a', 0);
  R(g, 48, 84, 6, 8, '#2a2840'); R(g, 49, 82, 4, 2, '#2a2840'); // a stack of tapes
  if (L >= 2) {
    // whiteboard with a play drawn on it
    R(g, 70, 14, 40, 28, '#f4f4f8'); R(g, 70, 14, 40, 1, '#8a8a9a');
    for (const [x, y] of [[78, 22], [90, 30], [100, 20]]) { R(g, x, y, 3, 1, '#e04040'); R(g, x + 1, y - 1, 1, 3, '#e04040'); }
    for (const [x, y] of [[82, 32], [96, 26]]) { R(g, x, y, 3, 3, '#4060c0'); R(g, x + 1, y + 1, 1, 1, '#f4f4f8'); }
    desk(g, 150, 100); chair(g, 160, 120); staff(c, 2, 164, 124, 'stand', '#4a6aa8', 0); R(g, 156, 92, 10, 8, '#c8c8d0');
  }
  if (L >= 3) {
    // the draft board: rows of name cards
    R(g, 126, 8, 72, 44, '#8a6a4a'); R(g, 128, 10, 68, 40, '#f0e8d0');
    drawText(g, 'DRAFT', 162, 12, '#4a4450', { align: 'center' });
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) R(g, 131 + k * 16, 20 + r * 7, 13, 5, hash(r * 4 + k) < 0.35 ? o.p1 : '#ffffff');
  }
  if (L >= 4) { for (let k = 0; k < 3; k++) screen(g, 10 + k * 18, 20, 15, 11, t, k + 3, o.p1); for (let k = 0; k < 3; k++) screen(g, 10 + k * 18, 36, 15, 11, t, k + 6, o.p1); }
  if (L >= 5) {
    // the video wall: a game playing big
    screen(g, 206, 14, 28, 34, t, 9, o.p1);
    stroll(c, 5, 90, 200, 140, 14, '#2a2840');
    plant(g, 112, 122);
  }
  if (L <= 1) R(g, 150, 20, 22, 16, '#c8c0a8');
  void pn;
}

function store(c: Ctx): void {
  const { g, o, t, pn } = c, L = o.level;
  if (L === 1) {
    // a cart in a corridor
    sign(g, 120, 14, 'MERCH', o.p1, o.p2);
    R(g, 96, 96, 48, 18, '#8a6a4a'); R(g, 96, 96, 48, 2, '#a8885a'); R(g, 100, 114, 6, 6, '#2a2840'); R(g, 134, 114, 6, 6, '#2a2840');
    rail(g, 98, 74, 44, o.p1, o.p2, 4);
    staff(c, 5, 150, 120, 'stand', o.p1, -1);
    stroll(c, 2, 20, 80, 136, 10, '#6a8a4a');
    return;
  }
  sign(g, 111, 13, L >= 5 ? `${o.abbr} FLAGSHIP` : `${o.abbr} STORE`, o.p1, o.p2);
  // the counter and register
  R(g, 170, 96, 50, 14, '#8a6a4a'); R(g, 170, 96, 50, 2, '#a8885a'); R(g, 200, 88, 10, 8, '#3a3848'); R(g, 202, 89, 6, 3, '#5fd35f');
  staff(c, 5, 190, 98, 'stand', o.p1, -1);
  shelf(g, 10, 24, 50, 'balls', o.p1, o.p2);
  rail(g, 20, 68, 60, o.p1, o.p2, 5);
  stroll(c, 2, 20, 150, 134, 9, '#6a8a4a');
  if (L >= 3) {
    // the window with jerseys on show, and a mannequin
    R(g, 76, 26, 70, 26, '#86b9dc'); R(g, 76, 26, 70, 2, pn.trim); R(g, 76, 50, 70, 2, pn.trim);
    jersey(g, 84, 30, c.who(0).num, o.p1, o.p2); jersey(g, 104, 30, c.who(1).num, o.p2, o.p1); jersey(g, 124, 30, c.who(2).num, o.p1, '#f4f4f4');
    shelf(g, 160, 24, 60, 'hats', o.p1, o.p2);
    stroll(c, 3, 60, 160, 118, 11, '#a84a6a');
  }
  if (L >= 4) {
    // stairs up to the second floor
    for (let k = 0; k < 6; k++) R(g, 226 - k * 4, 70 + k * 6, 14, 6, k % 2 ? '#8a6a4a' : '#a8885a');
    shelf(g, 10, 40, 50, 'shoes', o.p1, o.p2);
    rail(g, 100, 106, 50, o.p2, o.p1, 4);
  }
  if (L >= 5) {
    // a second clerk and a crowd of shoppers
    plant(g, 6, 124); plant(g, 150, 60);
    staff(c, 3, 210, 98, 'stand', o.p1, -1);
    stroll(c, 4, 40, 210, 146, 13, '#4a6aa8');
    stroll(c, 0, 100, 220, 126, 8, '#e8e0c0');
    if (pulse(t, 0.6)) R(g, 203, 89, 4, 1, '#ffd23c');
  }
}

function trophyRoom(c: Ctx): void {
  const { g, o, t } = c, L = o.level;
  const titles = o.titles.slice(-9);
  if (L <= 1) {
    // a hallway with one case
    R(g, 40, 18, 30, 10, '#c8c0a8'); drawText(g, o.abbr, 55, 20, '#4a4450', { align: 'center' });
    glassCase(g, 90, 66, 60, Math.max(1, titles.length), 1);
    if (!titles.length) { R(g, 108, 79, 24, 8, '#8a6a4a'); R(g, 110, 81, 20, 4, '#c8a050'); }
    stroll(c, 1, 20, 220, 134, 10, '#6a8a4a');
    return;
  }
  // banners: every title the club has won (the years)
  // banners in the club's colors, flipped when the wall is already the main color
  const onTeamWall = c.pn.wall === o.p1;
  titles.forEach((yr, i) => banner(g, 14 + i * 18, 13, yr, onTeamWall ? o.p2 : o.p1, onTeamWall ? o.p1 : o.p2));
  if (!titles.length) drawText(g, 'ROOM FOR BANNERS', 60, 20, shade(c.pn.wall, 1.4), { align: 'center' });
  if (L >= 3) o.retired.slice(0, 3).forEach((n, i) => jersey(g, 182 + i * 18, 16, n, o.p1, o.p2));
  const cases = L >= 4 ? 3 : 2;
  const cups = Math.max(1, titles.length);
  for (let k = 0; k < cases; k++) glassCase(g, (L >= 4 ? 22 : 50) + k * (L >= 4 ? 70 : 90), 66, 50, k === 0 ? cups : Math.max(1, cups - 3 * k), k * 7);
  if (L >= 5) {
    // a legend in bronze, under a spotlight
    g.fillStyle = 'rgba(255,250,210,0.16)'; g.beginPath(); g.moveTo(112, 0); g.lineTo(128, 0); g.lineTo(140, 128); g.lineTo(100, 128); g.closePath(); g.fill();
    R(g, 108, 118, 24, 9, '#a8a8b0'); R(g, 108, 118, 24, 1, '#d8d8e0');
    drawPlayer(g, { x: 120, y: 118, player: c.who(0), jersey: '#b08a5a', trim: '#d8b878', run: -1, face: 0, up: false, lift: 0, pose: 'shoot', noShadow: true });
  }
  stroll(c, 1, 10, 100, 136, 9, '#6a8a4a');
  if (L >= 3) stroll(c, 4, 140, 230, 132, 7, '#a84a6a');
  if (L >= 4 && pulse(t, 2)) R(g, 70, 76, 1, 1, '#ffffff');
}

function arena(c: Ctx): void {
  const { g, o, t } = c, L = o.level;
  if (c.o.court) {
    g.drawImage(c.o.court, 0, 0, IW, IH, 0, 0, IW, IH);
    g.save(); g.translate(0, TOP);
    drawCrowd(g, t, [25, 45, 65, 85, 100][L - 1], o.p1, o.p2, 0, IW);
    drawHoop(g, 0, 0, t, 0);
    g.restore();
  } else shell(c);
  // two players shooting around
  const ph = (t * 0.35) % 1;
  athlete(c, 0, 96, 112, { up: true, pose: ph < 0.25 ? 'shoot' : 'stand', lift: ph < 0.25 ? Math.round(Math.sin(ph * 4 * Math.PI) * 6) : 0 });
  athlete(c, 1, 150, 124, { up: true, run: (t * 1.5) % 1, face: -1 });
  if (L >= 5) {
    // the scoreboard hanging over the floor
    R(g, 4, 13, 50, 16, '#1b1726'); R(g, 6, 15, 46, 12, '#2a2840');
    drawText(g, pulse(t, 1) ? 'DEFENSE' : o.abbr, 29, 18, pulse(t, 1) ? '#ff5a5a' : '#ffd23c', { align: 'center' });
  }
}

// ---- wear and work ------------------------------------------------------------------------
function rundown(c: Ctx): void {
  const { g, t } = c;
  for (let i = 0; i < 4; i++) {
    const x = 10 + hash(i + 71) * 220, y = 8 + hash(i + 81) * 40;
    for (let k = 0; k < 6; k++) R(g, x + k * (hash(i * 9 + k) < 0.5 ? 1 : -1) * 0.5 + k, y + k * 2, 1, 2, 'rgba(20,18,31,0.45)');
  }
  // a bucket under a drip
  R(g, 206, 126, 10, 9, '#7a7a8a'); R(g, 207, 126, 8, 2, '#3aa0d8');
  const drip = (t * 1.2) % 1; R(g, 210, 10 + drip * 112, 1, 2, '#8fd8f8');
  // a light on the blink
  g.fillStyle = 'rgba(10,8,20,0.28)'; g.fillRect(0, 0, IW, IH);
  if (Math.sin(t * 13) > 0.6) { g.fillStyle = 'rgba(10,8,20,0.18)'; g.fillRect(0, 0, IW, IH); }
  // cobweb in the corner
  for (let k = 0; k < 8; k++) { R(g, 0, k, 8 - k, 1, 'rgba(230,230,240,0.35)'); }
}
function underway(c: Ctx): void {
  const { g, t } = c;
  // scaffolding up one side, tape and cones
  for (let y = 4; y < WY + 10; y += 14) R(g, 196, y, 40, 2, '#c8a050');
  R(g, 198, 0, 2, WY + 30, '#a88a40'); R(g, 232, 0, 2, WY + 30, '#a88a40');
  for (let x = 0; x < IW; x += 8) R(g, x, WY + 2, 4, 2, '#ffd23c'), R(g, x + 4, WY + 2, 4, 2, '#1b1726');
  for (const x of [186, 224]) { R(g, x, 136, 8, 2, '#ff8a3c'); R(g, x + 2, 128, 4, 8, '#ff8a3c'); R(g, x + 2, 131, 4, 2, '#f4f4f4'); }
  // a worker with a hammer going
  drawPlayer(g, { x: 214, y: 132, player: GUESTS[3], jersey: '#ff8a3c', trim: '#ffd23c', run: -1, face: -1, lift: 0, pose: pulse(t, 0.3) ? 'shoot' : 'stand' });
}

/** Draw one room into a 240x150 context. */
export function drawInterior(g: G, o: RoomOpts): void {
  const people = o.people.length >= 3 ? o.people : GUESTS;
  const c: Ctx = { g, o, t: o.t, pn: paintFor(o), who: i => people[i % people.length] };
  g.save();
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, IW, IH);
  if (o.key !== 'arena' || !o.court) shell(c);
  const room = { arena, training, medical, scouting, store, trophy: trophyRoom }[o.key];
  if (o.key !== 'arena' && o.level >= 2) { lamp(g, 40, true); lamp(g, 200, true); }
  room(c);
  if (o.condition < 50) rundown(c);
  if (o.pending) underway(c);
  // name across the top, the level in pips
  R(g, 0, 0, IW, 11, 'rgba(20,18,31,0.85)');
  drawText(g, ROOM_NAME[o.key], 4, 3, '#ffffff');
  for (let i = 0; i < 5; i++) R(g, IW - 22 + i * 4, 4, 3, 3, i < o.level ? '#ffd23c' : o.pending === i + 1 && pulse(o.t, 0.4) ? '#ffd23c' : '#4a4766');
  R(g, 0, IH - 11, IW, 11, 'rgba(20,18,31,0.85)');
  const tag = o.pending ? `BUILDING LEVEL ${o.pending}` : o.condition < 50 ? 'RUN DOWN: NEEDS WORK' : ROOM_TAG[o.key][o.level - 1];
  drawText(g, tag, IW / 2, IH - 8, o.condition < 50 && !o.pending ? '#ff9a7a' : '#ffd23c', { align: 'center' });
  g.restore();
}
