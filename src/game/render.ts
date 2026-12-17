// Court and sprite drawing for the low-resolution game canvas. Everything is drawn in
// code with whole-pixel rectangles; there are no image assets.
import type { Player } from '../core/types';
import { drawText, textWidth } from './font';

export const W = 240;
export const H = 270;
/** Rows above the court for the stands and the backboard. Court coordinates start below it. */
export const TOP = 24;
export const VIEW_H = H + TOP;
export const HOOP = { x: 120, y: 44 };
export const BASE_Y = 20;
export const SIDE_L = 8;
export const SIDE_R = 232;
export const HALF_Y = 230;
/** 4.48 px per foot. */
export const ARC_R = 106;
export const CORNER_DX = 98.5;
export const CORNER_Y = HOOP.y + 39;
export const PAINT = { x0: 84, x1: 156, y0: BASE_Y, y1: 105 };

export const PAL = {
  bg: '#14121f', wood: '#d9a066', wood2: '#cf955a', woodDark: '#b97f47', line: '#f4e9d0',
  shadow: 'rgba(20,18,31,0.35)', rim: '#ff5a3c', net: '#f4f4f4', board: '#e8e8f0',
  ball: '#ff8a3c', ballDark: '#b4521e', white: '#ffffff', ink: '#14121f',
  green: '#5fd35f', yellow: '#ffd23c', red: '#ff4d4d', blue: '#4da6ff',
};
export const SKIN = ['#f6d3b3', '#e0ac7e', '#c68642', '#8d5524', '#5c3a1e'];
export const HAIR = ['#1a1a1a', '#4a2f1b', '#8a5a2b', '#d6b370', '#b33a2b'];

export function isThree(x: number, y: number): boolean {
  const dx = x - HOOP.x, dy = y - HOOP.y;
  if (Math.abs(dx) >= CORNER_DX && y <= CORNER_Y) return true;
  return Math.hypot(dx, dy) > ARC_R;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w = 1, h = 1): void {
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
function pxArc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, a0: number, a1: number): void {
  const steps = Math.ceil(Math.abs(a1 - a0) * r * 1.5);
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    px(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

/** Pre-render the static court (floor, lines, paint) once per game. */
/** What hangs from the rafters: a banner per title (with its year) on the left, retired numbers on the right. */
export interface Rafters { years?: number[]; retired?: number[] }
// as many as fit before the backboard: a tenth would hang behind it
export const BANNERS_MAX = 9, JERSEYS_MAX = 6;
/** How far in from each side the rafters reach, so the crowd keeps clear of them. */
export function raftersSpan(banners: number, retired = 0): { left: number; right: number } {
  return { left: banners ? 4 + Math.min(banners, BANNERS_MAX) * 11 : 0, right: retired ? W - 7 - Math.min(retired, JERSEYS_MAX) * 14 : W + 10 };
}
/** A court's look beyond the wood: the floor's pattern, a stained arc, the team's name on the floor, retro stripes. */
export interface CourtDesign {
  floor?: 'planks' | 'parquet' | 'asphalt' | 'neon';
  /** Darker stain inside the three-point arc. */
  twoTone?: boolean;
  /** The team's name across the floor between the arc and half court, and its letters in the centre circle. */
  wordmark?: { name: string; abbr: string };
  /** Seventies stripes down the aprons and across the paint. */
  stripes?: boolean;
  /** A picture in the centre circle instead of the letters (see LOGO_ART). */
  logo?: string;
}

/** Centre-court logos in pixels. o: outline, a: the club's second colour, b: the detail colour, h: a highlight. */
export const LOGO_ART: Record<string, { rows: string[]; b: string; a?: string }> = {
  star: { b: '#fff4b0', rows: [
    '.......o.......', '......oao......', '......oao......', '.....oaaao.....', 'oooooaahaaooooo', 'oaaaaaahaaaaaao', '.oaaaaaaaaaaao.',
    '..oaaaaaaaaao..', '...oaaaaaaao...', '...oaaaoaaao...', '..oaaao.oaaao..', '..oaao...oaao..', '.oaao.....oaao.', '.ooo.......ooo.'] },
  flame: { b: '#ffd23c', rows: [
    '......o......', '.....oao.....', '.....oaao....', '....oaaao....', '...oaaaaao...', '..oaaabaaao..', '..oaabbaaao.o', '.oaaabbbaaoao',
    '.oaabbbbbaaao', 'oaaabbbbbaaao', 'oaabbbbbbbaao', 'oaabbhbbbbaao', '.oaabbbbbaao.', '..oaaabaaao..', '...ooooooo...'] },
  bolt: { b: '#ffd23c', rows: [
    '......oooo.', '.....oaao..', '....oaao...', '...oaao....', '..oaaaoooo.', '.oaaaaaaao.', '.ooooaaao..', '....oaao...',
    '...oaao....', '..oaao.....', '.oaao......', '.oao.......', '.oo........'] },
  ball: { b: '#1b1726', a: '#e07a30', rows: [
    '....ooooo....', '..oaaabaaao..', '.oaaaabaaaao.', '.obaaabaaabo.', 'oaabaabaabaao', 'oaaabbbbbaaao', 'obbbbbbbbbbbo',
    'oaaabbbbbaaao', 'oaabaabaabaao', '.obaaabaaabo.', '.oaaaabaaaao.', '..oaaabaaao..', '....ooooo....'] },
  shield: { b: 'paint', rows: [
    'ooooooooooooo', 'oaaaaaaaaaaao', 'oabbbbabbbbao', 'oabbbbabbbbao', 'oaaaaaaaaaaao', 'oabbbbabbbbao', 'oabbbbabbbbao',
    '.oabbbabbbao.', '.oaaaaaaaaao.', '..oabbabbao..', '...oaaaaao...', '....oaaao....', '.....oao.....', '......o......'] },
  diamond: { b: '#ffffff', rows: [
    '......o......', '.....oao.....', '....oabao....', '...oaabaao...', '..oaaabaaao..', '.oaaaabaaaao.', 'oaaaaabaaaaao',
    '.oaaaabaaaao.', '..oaaabaaao..', '...oaabaao...', '....oabao....', '.....oao.....', '......o......'] },
  crown: { b: '#e04040', a: '#ffd23c', rows: [
    '.o.....o.....o.', 'oao...oao...oao', 'oaao..oao..oaao', 'oaaao.oao.oaaao', 'oaaaaoaaaoaaaao', 'oaaaaaaaaaaaaao',
    'oabaabaaabaabao', 'oaaaaaaaaaaaaao', 'ooooooooooooooo'] },
};
/** Draw a logo centred at (cx, bottom). */
export function drawLogo(g: CanvasRenderingContext2D, id: string, cx: number, bottom: number, accent: string, paint: string, scale = 1): void {
  const art = LOGO_ART[id];
  if (!art) return;
  const h = art.rows.length, w = art.rows[0].length;
  const x0 = Math.round(cx - (w * scale) / 2), y0 = Math.round(bottom - h * scale);
  const col: Record<string, string> = { o: '#0e0c18', a: art.a ?? accent, b: art.b === 'paint' ? paint : art.b, h: '#ffffff' };
  for (let r = 0; r < h; r++) for (let k = 0; k < w; k++) {
    const ch = art.rows[r][k];
    if (ch === '.') continue;
    g.fillStyle = col[ch]; g.fillRect(x0 + k * scale, y0 + r * scale, scale, scale);
  }
}
/** The brightest true colour a club has, for lines that glow; a club in white and grey glows cyan. */
function neonOf(accent: string, paint: string): string {
  const sat = (h: string) => { const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b); };
  return sat(accent) >= 90 ? accent : sat(paint) >= 90 ? shade(paint, 1.4) : '#3cf0ff';
}
/** How light a colour looks, 0..1. */
export function lum(hex: string): number { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
/** A steady 0..1 from two numbers (for speckles that do not move). */
const speck = (x: number, y: number): number => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function makeCourt(paint: string, accent: string, banners: number, wood?: { wood: string; wood2: string; grain: string }, rafters: Rafters = {}, design: CourtDesign = {}): HTMLCanvasElement {
  const floor = design.floor ?? 'planks';
  const W1 = floor === 'neon' ? '#1d1a33' : floor === 'asphalt' ? '#55545e' : wood?.wood ?? PAL.wood;
  const W2 = floor === 'neon' ? '#221e3b' : floor === 'asphalt' ? '#5b5a64' : wood?.wood2 ?? PAL.wood2;
  const WG = floor === 'neon' ? '#17152a' : floor === 'asphalt' ? '#4a4952' : wood?.grain ?? PAL.woodDark;
  // the lines: cream on wood, white on the street, the team's own colour lit up on the night court
  const LC = floor === 'neon' ? neonOf(accent, paint) : floor === 'asphalt' ? '#f4f4f4' : PAL.line;
  const c = document.createElement('canvas');
  c.width = W; c.height = VIEW_H;
  const g = c.getContext('2d')!;
  g.translate(0, TOP);
  g.fillStyle = PAL.bg; g.fillRect(0, -TOP, W, VIEW_H);
  // stands, with a courtside board in front of them
  g.fillStyle = '#1e1b30'; g.fillRect(0, -TOP, W, TOP + BASE_Y - 3);
  for (let row = 0; row < 6; row++) { g.fillStyle = row % 2 ? '#262240' : '#201d36'; g.fillRect(0, -TOP + 1 + row * 6, W, 6); }
  if (floor === 'parquet') {
    // blocks of short boards, each block turned against its neighbours
    for (let bx = 0; bx < W; bx += 12) for (let by = BASE_Y - 2; by < H; by += 12) {
      const turn = ((bx / 12) + Math.floor((by - BASE_Y + 2) / 12)) % 2 === 0;
      for (let k = 0; k < 4; k++) {
        g.fillStyle = k % 2 ? W1 : W2;
        if (turn) g.fillRect(bx, by + k * 3, 12, 3); else g.fillRect(bx + k * 3, by, 3, 12);
      }
      g.fillStyle = WG; g.fillRect(bx, by, 12, 1); g.fillRect(bx, by, 1, 12);
    }
  } else if (floor === 'asphalt') {
    g.fillStyle = W1; g.fillRect(0, BASE_Y - 2, W, H);
    for (let x = 0; x < W; x += 2) for (let y = BASE_Y - 2; y < H; y += 2) {
      const v = speck(x, y);
      if (v < 0.18) { g.fillStyle = v < 0.07 ? WG : W2; g.fillRect(x, y, 1, 1); }
    }
    // a crack or two
    g.fillStyle = WG;
    for (let i = 0; i < 40; i++) { g.fillRect(186 + Math.round(Math.sin(i * 0.5) * 3) + i, 150 + i, 1, 1); g.fillRect(30 + i, 60 + Math.round(Math.sin(i * 0.4) * 2), 1, 1); }
  } else {
    // floor planks
    for (let x = 0; x < W; x += 12) {
      g.fillStyle = (x / 12) % 2 ? W1 : W2;
      g.fillRect(x, BASE_Y - 2, 12, H);
    }
    g.fillStyle = WG;
    for (let x = 0; x < W; x += 12) for (let y = BASE_Y + ((x * 7) % 40); y < H; y += 46) g.fillRect(x, y, 12, 1);
  }
  // a stain inside the arc
  if (design.twoTone) {
    g.fillStyle = floor === 'neon' ? 'rgba(255,255,255,0.04)' : 'rgba(40,20,10,0.13)';
    for (let y = BASE_Y; y < HOOP.y + ARC_R; y++) {
      const half = y <= CORNER_Y ? CORNER_DX : Math.sqrt(ARC_R * ARC_R - (y - HOOP.y) * (y - HOOP.y));
      g.fillRect(Math.round(HOOP.x - half), y, Math.round(half * 2) + 1, 1);
    }
  }
  // floor sheen: the middle of the court catches the light
  g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(48, BASE_Y, 144, H);
  g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(84, BASE_Y, 72, H);
  // out-of-bounds apron in team colour (on the street, just more street)
  if (floor !== 'asphalt') {
    g.fillStyle = shade(paint, floor === 'neon' ? 0.35 : 0.55);
    g.fillRect(0, BASE_Y - 2, SIDE_L, H); g.fillRect(SIDE_R + 1, BASE_Y - 2, W - SIDE_R, H);
    g.fillRect(0, BASE_Y - 2, W, 2);
    g.fillStyle = shade(paint, 0.42);
    if (design.stripes) {
      for (const [x, c] of [[1, accent], [3, PAL.line], [5, paint]] as const) { g.fillStyle = c; g.fillRect(x, BASE_Y, 1, H); g.fillRect(W - 1 - x, BASE_Y, 1, H); }
    } else for (let y = BASE_Y + 6; y < H; y += 14) { g.fillRect(2, y, 3, 6); g.fillRect(W - 5, y, 3, 6); }
  }
  // courtside advertising boards
  g.fillStyle = '#0e0c18'; g.fillRect(0, BASE_Y - 7, W, 5);
  const ads = [accent, paint, '#f4e9d0', paint, accent, '#f4e9d0', paint, accent];
  ads.forEach((c, i) => { g.fillStyle = c; g.fillRect(4 + i * 30, BASE_Y - 6, 24, 3); g.fillStyle = '#0e0c18'; for (let k = 0; k < 5; k++) g.fillRect(7 + i * 30 + k * 4, BASE_Y - 5, 2, 1); });
  // paint, a touch darker toward the baseline
  g.fillStyle = floor === 'neon' ? shade(paint, 0.5) : paint; g.fillRect(PAINT.x0, PAINT.y0, PAINT.x1 - PAINT.x0, PAINT.y1 - PAINT.y0);
  if (design.stripes) for (let y = PAINT.y0 + 8; y < PAINT.y1; y += 16) { g.fillStyle = accent; g.fillRect(PAINT.x0, y, PAINT.x1 - PAINT.x0, 3); g.fillStyle = PAL.line; g.fillRect(PAINT.x0, y + 4, PAINT.x1 - PAINT.x0, 1); }
  g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(PAINT.x0, PAINT.y0, PAINT.x1 - PAINT.x0, 26);
  g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(PAINT.x0, PAINT.y1 - 30, PAINT.x1 - PAINT.x0, 30);
  // the team's name across the floor, big and faint
  if (design.wordmark) {
    const t = design.wordmark.name.toUpperCase(), sc = textWidth(t, 2) <= 200 ? 2 : 1;
    g.globalAlpha = floor === 'neon' ? 0.55 : 0.32;
    drawText(g, t, HOOP.x, 172, floor === 'neon' ? LC : floor === 'asphalt' ? '#f4f4f4' : shade(paint, 0.7), { align: 'center', scale: sc });
    g.globalAlpha = 1;
  }
  g.fillStyle = LC;
  // boundary
  g.fillRect(SIDE_L, BASE_Y, SIDE_R - SIDE_L + 1, 1);
  g.fillRect(SIDE_L, BASE_Y, 1, H); g.fillRect(SIDE_R, BASE_Y, 1, H);
  g.fillRect(SIDE_L, HALF_Y, SIDE_R - SIDE_L + 1, 1);
  // paint outline + free-throw circle
  g.fillRect(PAINT.x0, PAINT.y0, 1, PAINT.y1 - PAINT.y0); g.fillRect(PAINT.x1, PAINT.y0, 1, PAINT.y1 - PAINT.y0);
  g.fillRect(PAINT.x0, PAINT.y1, PAINT.x1 - PAINT.x0 + 1, 1);
  pxArc(g, HOOP.x, PAINT.y1, 27, 0, Math.PI);
  for (let a = Math.PI; a < Math.PI * 2; a += 0.3) pxArc(g, HOOP.x, PAINT.y1, 27, a, a + 0.14);
  // three-point line
  g.fillRect(Math.round(HOOP.x - CORNER_DX), BASE_Y, 1, CORNER_Y - BASE_Y);
  g.fillRect(Math.round(HOOP.x + CORNER_DX), BASE_Y, 1, CORNER_Y - BASE_Y);
  const a0 = Math.asin((CORNER_Y - HOOP.y) / ARC_R);
  pxArc(g, HOOP.x, HOOP.y, ARC_R, a0, Math.PI - a0);
  // lane blocks and hash marks
  for (const yy of [48, 62, 74, 86]) { g.fillRect(PAINT.x0 - 3, yy, 3, yy === 48 ? 4 : 1); g.fillRect(PAINT.x1 + 1, yy, 3, yy === 48 ? 4 : 1); }
  // restricted arc, closed up to the backboard line so it hugs the basket
  pxArc(g, HOOP.x, HOOP.y, 18, 0, Math.PI);
  g.fillRect(HOOP.x - 18, HOOP.y - 8, 1, 9); g.fillRect(HOOP.x + 18, HOOP.y - 8, 1, 9);
  // centre circle: a team-colour disc with a ring (and the team's letters on it)
  for (let y = HALF_Y - 26; y < HALF_Y; y++) {
    const half = Math.floor(Math.sqrt(26 * 26 - (HALF_Y - y) * (HALF_Y - y)));
    g.fillStyle = floor === 'neon' ? shade(paint, 0.5) : paint; g.fillRect(HOOP.x - half, y, half * 2, 1);
  }
  if (design.logo && LOGO_ART[design.logo]) {
    const ink = Math.abs(lum(accent) - lum(paint)) >= 0.28 ? accent : '#f4e9d0';
    drawLogo(g, design.logo, HOOP.x, HALF_Y - 2, floor === 'neon' ? LC : ink, floor === 'neon' ? shade(paint, 0.5) : paint);
  } else if (design.wordmark) {
    // the letters glow on the night court; elsewhere the second colour, unless it would vanish into the circle
    const ink = floor === 'neon' ? LC : Math.abs(lum(accent) - lum(paint)) >= 0.28 ? accent : '#f4e9d0';
    drawText(g, design.wordmark.abbr, HOOP.x, HALF_Y - 17, ink, { align: 'center', scale: 2, outline: '#0e0c18' });
  } else for (let y = HALF_Y - 14; y < HALF_Y; y++) {
    const half = Math.floor(Math.sqrt(14 * 14 - (HALF_Y - y) * (HALF_Y - y)));
    g.fillStyle = accent; g.fillRect(HOOP.x - half, y, half * 2, 1);
  }
  g.fillStyle = LC; pxArc(g, HOOP.x, HALF_Y, 27, Math.PI, Math.PI * 2);
  g.fillRect(SIDE_L, HALF_Y, SIDE_R - SIDE_L + 1, 1);
  // darker corners so the eye goes to the basket
  g.fillStyle = 'rgba(10,8,20,0.10)';
  g.fillRect(0, HALF_Y + 12, W, H); g.fillRect(0, BASE_Y, 20, H); g.fillRect(W - 20, BASE_Y, 20, H);
  // championship banners, the year along the bottom
  const years = (rafters.years ?? []).slice(-BANNERS_MAX);
  for (let i = 0; i < Math.min(banners, BANNERS_MAX); i++) {
    const bx = 4 + i * 11, by = -TOP + 1, yr = years[i];
    g.fillStyle = '#0e0c18'; g.fillRect(bx - 1, by, 11, 18);
    g.fillStyle = paint; g.fillRect(bx, by, 9, 17);
    g.fillStyle = accent; g.fillRect(bx, by, 9, 2);
    g.fillRect(bx + 2, by + 4, 5, 1); g.fillRect(bx + 3, by + 5, 3, 2); g.fillRect(bx + 4, by + 7, 1, 1); g.fillRect(bx + 3, by + 8, 3, 1);
    if (yr !== undefined) drawText(g, String(yr % 100).padStart(2, '0'), bx + 1, by + 10, accent);
    g.fillStyle = '#0e0c18'; g.fillRect(bx + 4, by + 16, 1, 1);
  }
  // retired numbers, hung as jerseys from the right
  const nums = (rafters.retired ?? []).slice(0, JERSEYS_MAX);
  nums.forEach((n, i) => {
    const jx = W - 6 - (i + 1) * 14 + 1, jy = -TOP + 2;
    // a vest on a wire: straps, a scoop neck, armholes, then the body
    g.fillStyle = '#0e0c18';
    g.fillRect(jx + 5, -TOP, 2, 2); g.fillRect(jx + 1, jy - 1, 4, 3); g.fillRect(jx + 7, jy - 1, 4, 3);
    g.fillRect(jx + 1, jy + 1, 10, 5); g.fillRect(jx, jy + 4, 12, 11);
    g.fillStyle = paint;
    g.fillRect(jx + 2, jy, 2, 2); g.fillRect(jx + 8, jy, 2, 2); g.fillRect(jx + 2, jy + 2, 8, 3); g.fillRect(jx + 1, jy + 5, 10, 9);
    g.fillStyle = accent; g.fillRect(jx + 4, jy + 2, 4, 1); g.fillRect(jx + 1, jy + 13, 10, 1);
    g.fillStyle = '#0e0c18'; g.fillRect(jx + 5, jy + 2, 2, 1);
    const t = String(n), tw = textWidth(t);
    drawText(g, t, jx + 6 - Math.ceil(tw / 2), jy + 6, accent);
  });
  return c;
}

/** The crowd in the stands; `level` 0-100 controls how many are on their feet waving. */
export function drawCrowd(ctx: CanvasRenderingContext2D, t: number, level: number, a: string, b: string, skipLeft: number, skipRight = W + 10): void {
  const cols = ['#3a3558', '#4b4470', a, b, '#6b6490', '#55507a'];
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 31; i++) {
      const x = 1 + i * 8 + (row % 2) * 4;
      const y = -TOP + 3 + row * 6;
      if ((x < skipLeft || x + 6 > skipRight) && row < 3) continue;
      const seed = (i * 37 + row * 91) % 100;
      const hyped = seed < level * 0.9;
      const up = hyped && Math.sin(t * (6 + (seed % 5)) + seed) > 0.2 ? 1 : 0;
      ctx.fillStyle = cols[seed % 6];
      ctx.fillRect(x, y + 2 - up, 6, 4);
      ctx.fillStyle = SKIN[seed % 5];
      ctx.fillRect(x + 1, y - up, 4, 3);
      ctx.fillStyle = HAIR[(seed >> 2) % 5];
      ctx.fillRect(x + 1, y - up, 4, 1);
      if (up) { ctx.fillStyle = SKIN[seed % 5]; ctx.fillRect(x - 1, y - 1, 1, 3); ctx.fillRect(x + 6, y - 1, 1, 3); }
    }
  }
}

/** Screen height of the rim above its spot on the floor. */
export const RIM_Z = 29;

/**
 * The basket, drawn standing up like the players: stanchion, glass backboard with the
 * shooter's square, orange rim and a mesh net. `netKick` (0-1) stretches and sways the net
 * after a make; `shake` (0-1) rattles the whole thing on a dunk.
 */
/** A chain-link fence in front of the stands, for an outdoor court: diamonds of wire, a top rail, posts. */
export function drawFence(ctx: CanvasRenderingContext2D): void {
  const top = -TOP, bottom = BASE_Y - 8;
  ctx.fillStyle = 'rgba(205,211,224,0.72)';
  for (let y = top; y < bottom; y++) {
    const k = (y - top) % 8;
    for (let x = -8; x < W + 8; x += 8) { ctx.fillRect(x + k, y, 1, 1); ctx.fillRect(x + 8 - k, y, 1, 1); }
  }
  ctx.fillStyle = '#8a8f9c';
  ctx.fillRect(0, bottom - 1, W, 2);
  for (let x = 0; x < W; x += 48) ctx.fillRect(x, top, 2, bottom - top + 1);
}
export function drawHoop(ctx: CanvasRenderingContext2D, netKick: number, shake = 0, t = 0, glow = 0): void {
  const cx = HOOP.x + (shake > 0 ? Math.round(Math.sin(t * 60) * shake * 1.5) : 0);
  const ry = HOOP.y - RIM_Z + (shake > 0 ? Math.round(Math.abs(Math.sin(t * 45)) * shake * 2) : 0); // rim line
  // shadow on the floor under the rim
  // the rim's shadow on the floor: an oval ring right where the basket hangs
  ctx.fillStyle = 'rgba(20,18,31,0.28)';
  ctx.fillRect(HOOP.x - 4, HOOP.y - 3, 9, 1); ctx.fillRect(HOOP.x - 6, HOOP.y - 2, 2, 1); ctx.fillRect(HOOP.x + 5, HOOP.y - 2, 2, 1);
  ctx.fillRect(HOOP.x - 7, HOOP.y - 1, 1, 2); ctx.fillRect(HOOP.x + 7, HOOP.y - 1, 1, 2);
  ctx.fillRect(HOOP.x - 6, HOOP.y + 1, 2, 1); ctx.fillRect(HOOP.x + 5, HOOP.y + 1, 2, 1); ctx.fillRect(HOOP.x - 4, HOOP.y + 2, 9, 1);
  ctx.fillStyle = 'rgba(20,18,31,0.14)'; ctx.fillRect(HOOP.x - 13, HOOP.y - 8, 27, 2); // backboard shadow
  // stanchion: padded base behind the baseline and the arm up to the board
  ctx.fillStyle = '#2b2f4a'; ctx.fillRect(cx - 4, BASE_Y - 7, 8, 6);
  ctx.fillStyle = '#3d4266'; ctx.fillRect(cx - 4, BASE_Y - 7, 8, 1);
  ctx.fillStyle = '#6a7090'; ctx.fillRect(cx - 1, ry - 2, 2, BASE_Y - 7 - (ry - 2));
  // backboard: glass you can half see through, bright frame, red shooter's square
  const bx = cx - 15, by = ry - 19, bw = 30, bh = 18;
  ctx.fillStyle = 'rgba(214,228,246,0.62)'; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 6; i++) { ctx.fillRect(bx + 3 + i, by + 7 - i, 1, 1); ctx.fillRect(bx + 21 + i, by + 9 - i, 1, 1); }
  ctx.fillStyle = '#f6f8ff';
  ctx.fillRect(bx, by, bw, 1); ctx.fillRect(bx, by, 1, bh); ctx.fillRect(bx + bw - 1, by, 1, bh);
  ctx.fillStyle = '#9aa6c4'; ctx.fillRect(bx, by + bh - 1, bw, 1);
  ctx.fillStyle = '#e8463c';
  ctx.fillRect(cx - 5, ry - 10, 10, 1); ctx.fillRect(cx - 5, ry - 10, 1, 8); ctx.fillRect(cx + 4, ry - 10, 1, 8); ctx.fillRect(cx - 5, ry - 3, 10, 1);
  ctx.fillStyle = '#c53030'; ctx.fillRect(bx + 1, by + bh, bw - 2, 1); // bottom padding
  // bracket
  ctx.fillStyle = '#b4401c'; ctx.fillRect(cx - 1, ry - 1, 2, 2);
  // net: a tapering mesh hanging from the rim
  // after a make the net is punched down, flares at the bottom and swings
  const stretch = Math.round(netKick * 6);
  const sway = netKick > 0 ? Math.round(Math.sin(t * 26) * netKick * 3) : 0;
  const rows = 8 + stretch;
  for (let r = 0; r < rows; r++) {
    const flare = netKick > 0.25 && r > rows - 4 ? 1 : 0;
    const half = Math.max(2, 5 - Math.floor((r * 3.2) / rows)) + flare;
    const ox = Math.round((sway * r) / rows);
    const y = ry + 3 + r;
    for (let x = -half; x <= half; x++) {
      const edge = x === -half || x === half;
      if (!edge && (x + r) % 2 !== 0) continue;
      ctx.fillStyle = edge ? '#ffffff' : (r % 2 ? '#e6e9f5' : '#c9cee0');
      ctx.fillRect(cx + x + ox, y, 1, 1);
    }
  }
  // rim: an ellipse, far edge dark, near edge bright
  const lit = glow > 0 && Math.floor(t * 24) % 2 === 0;
  ctx.fillStyle = lit ? '#fff2a8' : '#b4401c';
  ctx.fillRect(cx - 3, ry, 7, 1); ctx.fillRect(cx - 5, ry + 1, 2, 1); ctx.fillRect(cx + 4, ry + 1, 2, 1);
  ctx.fillStyle = lit ? '#ffffff' : '#ff6a3c';
  ctx.fillRect(cx - 6, ry + 2, 1, 1); ctx.fillRect(cx + 6, ry + 2, 1, 1);
  ctx.fillRect(cx - 5, ry + 3, 2, 1); ctx.fillRect(cx + 4, ry + 3, 2, 1); ctx.fillRect(cx - 3, ry + 4, 7, 1);
  ctx.fillStyle = '#ffb08a'; ctx.fillRect(cx - 2, ry + 4, 3, 1);
}

export type Pose = 'stand' | 'dribble' | 'shoot' | 'jump' | 'defend'
  // actions: each one reads at a glance, even at game size
  | 'pass' | 'catch' | 'layup' | 'block' | 'steal' | 'rebound' | 'cross' | 'celebrate' | 'dejected';
/** Poses drawn low, knees bent. */
const LOW: Pose[] = ['defend', 'steal', 'cross', 'dejected'];
export interface SpriteOpts {
  x: number; y: number;
  player: Player;
  jersey: string; trim: string;
  /** 0..1 run cycle phase; <0 = standing still */
  run: number;
  /** -1 left, 0 straight, 1 right */
  face: number;
  /** Facing away from the camera (toward the basket): shows his back and number. */
  up?: boolean;
  pose?: Pose;
  /** Kept for callers that only know "arms up". */
  armsUp?: boolean;
  /** Height off the floor in px (jump). */
  lift: number;
  ring?: string;
  dim?: boolean;
  /** Where his hands are (same coordinates as x, y): the arms reach there. One hand or two. */
  hands?: { x: number; y: number }[];
  /** With one hand given, what the other arm does. */
  offArm?: 'down' | 'out' | 'up';
  /** Leave the floor shadow out (the caller draws it, e.g. when the sprite is turned or tilted). */
  noShadow?: boolean;
  /** Extra knee tuck in the air, in px. */
  tuck?: number;
  dizzy?: number;
}

const OUTLINE = '#1b1726';
/** Sprite height in px for a height class 0-2 (guards to centers). */
export const spriteHeight = (p: Player): number => [22, 24, 27][Math.max(0, Math.min(2, p.look.height))];

/** A player's shadow on the floor: smaller as he leaves it. */
export function drawShadow(ctx: CanvasRenderingContext2D, x: number, yb: number, lift: number): void {
  ctx.fillStyle = PAL.shadow;
  const sw = lift > 4 ? 3 : 5;
  ctx.fillRect(Math.round(x) - sw, Math.round(yb) - 1, sw * 2, 2); ctx.fillRect(Math.round(x) - sw + 1, Math.round(yb) + 1, sw * 2 - 2, 1);
}
/** Where a reaching arm really ends: arms stop 10 px from the shoulder, so a hand aimed further is drawn short of it.
 *  For putting the ball in the hand that is drawn. Matches drawPlayer for a jumping player that is not running. */
export function armEnd(o: { x: number; y: number; player: Player; lift: number; tuck?: number; hands: { x: number; y: number }[] }, h: { x: number; y: number }): { x: number; y: number } {
  const x = Math.round(o.x), tall = o.player.look.height;
  const legH = [5, 6, 8][tall] - (2 + (o.tuck ?? 0)), torsoH = [5, 6, 7][tall];
  const sh = Math.round(o.y) - Math.round(o.lift) - 2 - legH - 3 - torsoH;
  const minX = Math.min(...o.hands.map(k => k.x));
  const side = o.hands.length >= 2 ? (h.x === minX ? -5 : 5) : h.x >= x ? 5 : -5;
  const sx = x + side, sy = sh + 1;
  const dx = h.x - sx, dy = h.y - sy, d = Math.hypot(dx, dy) || 1, L = Math.min(10, d);
  return { x: sx + (dx / d) * L, y: sy + (dy / d) * L };
}
export function drawPlayer(ctx: CanvasRenderingContext2D, o: SpriteOpts): void {
  const x = Math.round(o.x), yb = Math.round(o.y);
  const pl = o.player;
  const tall = pl.look.height;
  const skin = SKIN[pl.look.skin % 5], skinD = shade(skin, 0.8);
  const hair = HAIR[pl.look.hairColor % 5];
  const pose: Pose = o.pose ?? (o.armsUp ? 'shoot' : 'stand');
  const up = !!o.up;
  const lift = Math.round(o.lift);
  // shadow shrinks as he leaves the floor
  if (!o.noShadow) drawShadow(ctx, x, yb, lift);
  if (o.ring && !o.noShadow) {
    ctx.fillStyle = o.ring;
    ctx.fillRect(x - 5, yb + 2, 10, 1); ctx.fillRect(x - 7, yb + 1, 2, 1); ctx.fillRect(x + 5, yb + 1, 2, 1);
    ctx.fillRect(x - 8, yb - 1, 1, 2); ctx.fillRect(x + 7, yb - 1, 1, 2);
    ctx.fillRect(x - 7, yb - 2, 2, 1); ctx.fillRect(x + 5, yb - 2, 2, 1);
  }
  const rects: [number, number, number, number, string][] = [];
  const R = (rx: number, ry: number, w: number, h: number, c: string) => { if (w > 0 && h > 0) rects.push([x + rx, ry, w, h, c]); };

  const frame = o.run >= 0 ? Math.floor((o.run % 1) * 4) : -1; // 0 left leg up, 2 right leg up
  const bob = frame === 1 || frame === 3 ? 1 : 0;
  const y = yb - lift;
  const crouch = LOW.includes(pose) ? 1 : 0;
  const tuck = pose === 'jump' ? 2 + (o.tuck ?? 0) : (pose === 'rebound' || pose === 'block') && lift > 2 ? 1 + (o.tuck ?? 0) : 0;
  // guards are compact, centers are long: 22, 24 and 27 px tall
  const legH = [5, 6, 8][tall] - crouch - tuck;
  const torsoH = [5, 6, 7][tall];
  const big = tall > 1 ? 1 : 0; // centers are broader too
  const wide = pose === 'defend' ? 1 : 0;
  // legs + shoes
  const lUp = frame === 0 ? 2 : 0, rUp = frame === 2 ? 2 : 0;
  const lx = -3 - wide, rx = 1 + wide;
  const legTop = y - 2 - legH;
  R(lx, legTop, 2, legH - lUp, skin); R(rx, legTop, 2, legH - rUp, skin);
  R(lx, y - 3 - lUp, 2, 1, '#f4f4f4'); R(rx, y - 3 - rUp, 2, 1, '#f4f4f4'); // socks
  R(lx - 1, y - 2 - lUp, 3, 2, '#f4f4f4'); R(rx, y - 2 - rUp, 3, 2, '#f4f4f4'); // shoes
  R(lx - 1, y - 1 - lUp, 3, 1, o.trim); R(rx, y - 1 - rUp, 3, 1, o.trim);
  // shorts
  const shortsTop = legTop - 3 + bob;
  R(-4, shortsTop, 8, 4, o.trim);
  R(-4, shortsTop, 1, 4, o.jersey); R(3, shortsTop, 1, 4, o.jersey);
  R(-1, shortsTop + 3, 2, 1, shade(o.trim, 0.6));
  // torso
  const torsoTop = shortsTop - torsoH;
  R(-4 - big, torsoTop, 8 + big * 2, torsoH, o.jersey);
  R(-4 - big, torsoTop + torsoH - 1, 8 + big * 2, 1, shade(o.jersey, 0.8));
  if (!up) R(-1, torsoTop, 2, 1, skin); // neckline
  // arms
  const armLen = 6;
  const sh = torsoTop;
  const f = o.face < 0 ? -1 : 1; // the side the action goes to
  const act: { hands: { x: number; y: number }[]; off?: 'down' | 'out' | 'up' } | null =
    pose === 'pass' ? { hands: [{ x: x + f * 12, y: sh + 1 }, { x: x + f * 12, y: sh + 4 }] }
    : pose === 'catch' ? { hands: [{ x: x - 7, y: sh - 6 }, { x: x + 7, y: sh - 6 }] }
    : pose === 'layup' ? { hands: [{ x: x + f * 3, y: sh - 12 }], off: 'down' }
    : pose === 'block' ? { hands: [{ x: x + f * 6, y: sh - 11 }], off: 'out' }
    : pose === 'steal' ? { hands: [{ x: x + f * 13, y: sh + 6 }], off: 'out' }
    : pose === 'rebound' ? { hands: [{ x: x - 6, y: sh - 10 }, { x: x + 6, y: sh - 10 }] }
    : pose === 'cross' ? { hands: [{ x: x - f * 8, y: sh + 9 }], off: 'out' }
    : pose === 'celebrate' ? { hands: [{ x: x + f * 3, y: sh - 10 }], off: 'down' }
    : pose === 'dejected' ? { hands: [{ x: x - 3, y: sh + 10 }, { x: x + 3, y: sh + 10 }] }
    : null;
  const hands = o.hands && o.hands.length ? o.hands : act?.hands;
  const offArm = o.hands && o.hands.length ? o.offArm : act?.off ?? o.offArm;
  if (hands && hands.length) {
    // arms that reach for a point: the ball in his hands, the rim he is hanging on
    const arm = (sx: number, tx: number, ty: number) => {
      let dx = tx - x - sx, dy = ty - (sh + 1);
      const d = Math.hypot(dx, dy) || 1, L = Math.min(10, d);
      dx /= d; dy /= d;
      for (let t = 0; t <= L; t++) R(Math.round(sx + dx * t) - 1, Math.round(sh + 1 + dy * t) - 1, 2, 2, skin);
    };
    const hs = hands.slice().sort((a, b) => a.x - b.x);
    if (hs.length >= 2) { arm(-5, hs[0].x, hs[0].y); arm(5, hs[hs.length - 1].x, hs[hs.length - 1].y); }
    else {
      const right = hs[0].x >= x, other = right ? -5 : 5;
      arm(right ? 5 : -5, hs[0].x, hs[0].y);
      if (offArm === 'out') arm(other, x + other * 2.4, sh - 1); else if (offArm === 'up') arm(other, x + other * 2, sh - 7); else arm(other, x + other, sh + 8);
    }
  } else if (pose === 'shoot' || pose === 'jump') {
    const reach = pose === 'jump' ? 8 : 7;
    R(-6, sh - reach + 2, 2, reach, skin); R(4, sh - reach + 2 - (pose === 'jump' ? 1 : 0), 2, reach + (pose === 'jump' ? 1 : 0), skin);
    R(-6, sh, 2, 2, skinD); R(4, sh, 2, 2, skinD);
  } else if (pose === 'defend') {
    R(-9, sh + 1, 5, 2, skin); R(4, sh + 1, 5, 2, skin);
    R(-10, sh, 2, 2, skin); R(8, sh, 2, 2, skin);
  } else if (pose === 'dribble') {
    const side = o.face < 0 ? -1 : 1;
    // dribbling arm reaches out and down, the other swings
    if (side > 0) { R(-6, sh, 2, armLen, skin); R(4, sh, 2, 4, skin); R(5, sh + 4, 2, 4, skin); }
    else { R(4, sh, 2, armLen, skin); R(-6, sh, 2, 4, skin); R(-7, sh + 4, 2, 4, skin); }
  } else {
    // running: the arms swing with the legs, opposite arm to opposite leg
    const ls = frame === 0 ? -2 : frame === 2 ? 2 : 0;
    R(-6, sh + Math.max(0, ls), 2, armLen - Math.abs(ls), skin); R(4, sh + Math.max(0, -ls), 2, armLen - Math.abs(ls), skin);
    if (ls) { R(ls < 0 ? -7 : 5, sh + armLen - 2, 2, 2, skin); }
  }
  // head
  const headTop = torsoTop - 7 + (pose === 'dejected' ? 1 : 0);
  R(-1, torsoTop - 1, 2, 1, skinD); // neck
  R(-3, headTop, 6, 6, skin);
  const hs = pl.look.hair % 6;
  if (up) {
    // back of the head
    if (hs !== 5) R(-3, headTop, 6, hs === 0 ? 3 : 4, hair);
    if (hs === 2) { R(-4, headTop - 2, 8, 5, hair); }
    if (hs === 3) R(-2, headTop - 3, 4, 3, hair);
    if (hs === 4) R(-3, headTop + 2, 6, 1, o.trim);
  } else {
    if (hs === 0) { R(-3, headTop, 6, 1, hair); }
    else if (hs === 1) { R(-3, headTop, 6, 2, hair); R(-3, headTop + 2, 1, 1, hair); R(2, headTop + 2, 1, 1, hair); }
    else if (hs === 2) { R(-4, headTop - 2, 8, 4, hair); R(-4, headTop + 2, 1, 2, hair); R(3, headTop + 2, 1, 2, hair); }
    else if (hs === 3) { R(-2, headTop - 3, 4, 3, hair); R(-3, headTop, 6, 1, hair); }
    else if (hs === 4) { R(-3, headTop, 6, 1, hair); R(-3, headTop + 1, 6, 1, o.trim); }
  }
  // outline pass, then fills
  ctx.fillStyle = OUTLINE;
  for (const [rx2, ry2, w, h] of rects) ctx.fillRect(rx2 - 1, ry2 - 1, w + 2, h + 2);
  for (const [rx2, ry2, w, h, c] of rects) { ctx.fillStyle = c; ctx.fillRect(rx2, ry2, w, h); }
  // face or number on top of the fills
  if (!up) {
    const ex = o.face > 0 ? 1 : o.face < 0 ? -1 : 0;
    ctx.fillStyle = OUTLINE;
    const ey = pose === 'dejected' ? 4 : 3; // eyes on the floor
    ctx.fillRect(x - 2 + ex, headTop + ey, 1, 1); ctx.fillRect(x + 1 + ex, headTop + ey, 1, 1);
    if (pose === 'celebrate') ctx.fillRect(x - 1 + ex, headTop + 5, 2, 1); // shouting
    ctx.fillStyle = o.trim; ctx.fillRect(x - 1, torsoTop + 2, 2, 3);
  } else {
    const num = String(pl.num);
    const tw = textWidth(num);
    if (tw <= 7) drawText(ctx, num, x - Math.floor(tw / 2), torsoTop + (torsoH > 5 ? 1 : 0), o.trim);
    else { ctx.fillStyle = o.trim; ctx.fillRect(x - 2, torsoTop + 1, 4, 4); }
  }
  if (o.dizzy && o.dizzy > 0) {
    ctx.fillStyle = PAL.yellow;
    const a = o.dizzy * 12;
    for (let k = 0; k < 3; k++) {
      const aa = a + (k * Math.PI * 2) / 3;
      ctx.fillRect(Math.round(x + Math.cos(aa) * 6), headTop - 4 + Math.round(Math.sin(aa) * 2), 2, 2);
    }
  }
  if (o.dim) { ctx.fillStyle = 'rgba(20,18,31,0.25)'; ctx.fillRect(x - 7, headTop - 3, 14, y - headTop + 3); }
}

export function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, z: number): void {
  const bx = Math.round(x), by = Math.round(y);
  // the shadow stays on the floor: smaller and fainter the higher the ball is
  ctx.fillStyle = z > 24 ? 'rgba(20,18,31,0.22)' : PAL.shadow;
  if (z > 12) ctx.fillRect(bx - 1, by, 3, 1); else { ctx.fillRect(bx - 2, by, 5, 1); ctx.fillRect(bx - 1, by + 1, 3, 1); }
  // and the ball itself is drawn a size up when it is high, as if nearer the camera
  const high = z > 20;
  const r = high ? 3 : 2;
  const yy = by - Math.round(z) - r * 2 - 1;
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(bx - r, yy - 1, r * 2 + 1, r * 2 + 3); ctx.fillRect(bx - r - 1, yy, r * 2 + 3, r * 2 + 1);
  ctx.fillStyle = PAL.ball;
  ctx.fillRect(bx - r + 1, yy, r * 2 - 1, r * 2 + 1); ctx.fillRect(bx - r, yy + 1, r * 2 + 1, r * 2 - 1);
  ctx.fillStyle = PAL.ballDark;
  ctx.fillRect(bx, yy, 1, r * 2 + 1); ctx.fillRect(bx - r, yy + r, r * 2 + 1, 1);
  ctx.fillRect(bx + r - 1, yy + r * 2 - 1, 1, 1); ctx.fillRect(bx + r, yy + r + 1, 1, 1);
  ctx.fillStyle = '#ffc089'; ctx.fillRect(bx - r + 1, yy + 1, 1, 1);
}
