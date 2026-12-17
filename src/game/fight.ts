// The rare scuffle in a rivalry game, drawn on the game's own court. It plays out: the two of them go chest to chest,
// teammates run in to haul them back (and in a bad one the benches empty), the referee gets in between. Then it ends
// one of three ways: pulled apart (the hold-him-back timing game), or both men thrown out and walked off to the tunnels.
import type { Player } from '../core/types';
import { drawText, textWidth } from './font';
import { TOP, VIEW_H, W, drawCrowd, drawHoop, drawPlayer, makeCourt, raftersSpan } from './render';
import type { CourtDesign, Rafters } from './render';

export interface FightSetup {
  court: { paint: string; accent: string; banners: number; wood?: { wood: string; wood2: string; grain: string }; rafters?: Rafters; design?: CourtDesign };
  crowd: { a: string; b: string };
  /** Yours: the one in it first, then the teammate hauling him back, then the rest. */
  mine: Player[];
  theirs: Player[];
  /** Men off the bench who come running in a bad one. */
  mineBench: Player[];
  theirsBench: Player[];
  myColors: { primary: string; secondary: string };
  theirColors: { primary: string; secondary: string };
  /** 1 a shoving match, 2 a scrap, 3 the benches clear. */
  level: 1 | 2 | 3;
  title: string;
  sub: string;
}

/** The hold-him-back game: three good pulls calm him down, two misses and he is gone. */
export const HOLD_PULLS = 3, HOLD_MISSES = 2;

const CX = 120, CY = 150;
const RED = '#ff5a4d', INK = '#14121f', GOLD = '#ffd23c', GREEN = '#5fd35f';
const ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

type Mode =
  | { kind: 'brawl' }
  | { kind: 'hold'; t0: number; pos: number; dir: 1 | -1; zone: number; width: number; speed: number; good: number; miss: number; flash: number; hit: boolean; done: boolean; onDone: (ok: boolean) => void }
  | { kind: 'calm'; t0: number; onDone: () => void; fired: boolean }
  | { kind: 'broke'; t0: number; ban: string; onDone: () => void }
  | { kind: 'eject'; t0: number; ban: string; onDone: () => void; fired: boolean };

export class FightScene {
  private g: CanvasRenderingContext2D;
  private scene: HTMLCanvasElement;
  private sg: CanvasRenderingContext2D;
  private court: HTMLCanvasElement;
  private raf = 0;
  private t0 = performance.now();
  private last = 0;
  private mode: Mode = { kind: 'brawl' };
  /** How far your man has been dragged back (px, negative) and how far he lunges after a miss. */
  private pull = 0;
  private lunge = 0;

  constructor(private canvas: HTMLCanvasElement, private s: FightSetup) {
    canvas.width = W; canvas.height = VIEW_H;
    this.g = canvas.getContext('2d')!; this.g.imageSmoothingEnabled = false;
    this.scene = document.createElement('canvas'); this.scene.width = W; this.scene.height = VIEW_H;
    this.sg = this.scene.getContext('2d')!; this.sg.imageSmoothingEnabled = false;
    const c = s.court;
    this.court = makeCourt(c.paint, c.accent, c.banners, c.wood, c.rafters, c.design);
    this.raf = requestAnimationFrame(this.frame);
  }
  destroy(): void { cancelAnimationFrame(this.raf); }
  /** For test scripts: where the marker is and where the green is. */
  get holdState(): { pos: number; zone: number; width: number } | null { const m = this.mode; return m.kind === 'hold' ? { pos: m.pos, zone: m.zone, width: m.width } : null; }
  private get now(): number { return (performance.now() - this.t0) / 1000; }

  /** Start the hold-him-back game. A hothead fights it harder. */
  hold(hothead: boolean, onDone: (ok: boolean) => void): void {
    const speed = 0.9 + 0.25 * this.s.level + (hothead ? 0.3 : 0);
    this.mode = { kind: 'hold', t0: this.now, pos: 0, dir: 1, zone: 0.62, width: 0.26 - 0.03 * this.s.level, speed, good: 0, miss: 0, flash: -9, hit: false, done: false, onDone };
  }
  /** A tap during the hold game: in the green is a good pull, anywhere else a miss. */
  tap(): void {
    const m = this.mode;
    if (m.kind !== 'hold' || m.done) return;
    const hit = Math.abs(m.pos - m.zone) <= m.width / 2;
    m.hit = hit; m.flash = this.now;
    if (hit) { m.good++; this.pull -= 7; m.zone = 0.18 + Math.random() * 0.64; }
    else { m.miss++; this.lunge = 6; }
    if (m.good >= HOLD_PULLS || m.miss >= HOLD_MISSES) {
      m.done = true;
      const ok = m.good >= HOLD_PULLS;
      setTimeout(() => m.onDone(ok), 350);
    }
  }
  /** Pulled apart. */
  calm(onDone: () => void): void { this.mode = { kind: 'calm', t0: this.now, onDone, fired: false }; }
  /** Both thrown out (after he breaks loose, if he did). */
  eject(ban: string, broke: boolean, onDone: () => void): void {
    this.mode = broke ? { kind: 'broke', t0: this.now, ban, onDone } : { kind: 'eject', t0: this.now, ban, onDone, fired: false };
  }

  private frame = (): void => {
    const t = this.now, dt = Math.min(0.05, t - this.last);
    this.last = t;
    this.step(t, dt);
    this.draw(t);
    this.raf = requestAnimationFrame(this.frame);
  };

  private step(t: number, dt: number): void {
    const m = this.mode;
    this.lunge = Math.max(0, this.lunge - dt * 14);
    if (m.kind === 'hold' && !m.done) {
      m.pos += m.dir * m.speed * dt;
      if (m.pos >= 1) { m.pos = 1; m.dir = -1; } else if (m.pos <= 0) { m.pos = 0; m.dir = 1; }
    }
    if (m.kind === 'broke' && t - m.t0 > 0.8) this.mode = { kind: 'eject', t0: t, ban: m.ban, onDone: m.onDone, fired: false };
    if (m.kind === 'eject' && !m.fired && t - m.t0 > 3.1) { m.fired = true; m.onDone(); }
    if (m.kind === 'calm' && !m.fired && t - m.t0 > 1.9) { m.fired = true; m.onDone(); }
  }

  draw(t: number): void {
    const s = this.s, g = this.sg, m = this.mode, L = s.level;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.court, 0, 0);
    g.translate(0, TOP);
    const span = raftersSpan(s.court.banners, s.court.rafters?.retired?.length ?? 0);
    drawCrowd(g, t, 100, s.crowd.a, s.crowd.b, span.left, span.right);
    drawHoop(g, 0, 0, t, 0);

    const mt = m.kind === 'brawl' || m.kind === 'hold' ? 0 : t - m.t0;
    // apart: dragged to their own benches; out: walked off to the tunnels
    const apart = m.kind === 'calm' ? ease(mt / 0.9) * 22 : 0;
    const walk = m.kind === 'eject' ? ease((mt - 0.7) / 2.2) * 120 : 0;
    const wild = m.kind === 'broke' ? Math.sin(mt * 40) * 3 : 0;
    const fury = m.kind === 'calm' ? 1 - ease(mt / 0.8) : m.kind === 'eject' ? 0.3 : 1;
    // the shoving: hardest before anyone gets there to hold them
    const amp = (t < 0.6 ? 3 : 1.5) * fury;
    const push = Math.round(Math.sin(t * 9) * amp + wild), lean = Math.round(Math.sin(t * 9 + 1) * fury);
    const P = (pl: Player | undefined, x: number, y: number, mine: boolean, o: Partial<Parameters<typeof drawPlayer>[1]> = {}) => {
      if (!pl) return;
      const c = mine ? s.myColors : s.theirColors;
      drawPlayer(g, { x, y, player: pl, jersey: c.primary, trim: c.secondary, run: -1, face: mine ? 1 : -1, lift: 0, ...o });
    };
    // someone running in from (sx, sy) to (x, y) between a and b seconds
    const runIn = (pl: Player | undefined, sx: number, sy: number, x: number, y: number, a: number, b: number, mine: boolean, o: Partial<Parameters<typeof drawPlayer>[1]> = {}) => {
      const k = ease((t - a) / (b - a));
      if (!pl) return;
      const moving = t > a && t < b;
      P(pl, sx + (x - sx) * k, sy + (y - sy) * k, mine, moving ? { run: (t * 2.2) % 1, face: x > sx ? 1 : -1 } : o);
    };
    const [m0, m1, m2, m3] = s.mine, [t0, t1, t2, t3] = s.theirs;
    // the benches empty in a bad one
    const bench = L >= 3 ? 2 : L >= 2 ? 1 : 0;
    for (let i = 0; i < bench; i++) {
      runIn(s.mineBench[i], CX - 120, CY - 10 + i * 26, CX - 70 - i * 6, CY - 8 + i * 24, 0.5 + i * 0.2, 1.6 + i * 0.2, true, { pose: 'shoot' });
      runIn(s.theirsBench[i], CX + 120, CY - 12 + i * 26, CX + 70 + i * 6, CY - 10 + i * 24, 0.55 + i * 0.2, 1.65 + i * 0.2, false, { pose: 'shoot' });
    }
    // the rest drifting in
    runIn(m2, CX - 100, CY - 30, CX - 48, CY - 22, 0.2, 1.1, true, { up: true });
    runIn(m3, CX - 104, CY + 16, CX - 60, CY + 8, 0.3, 1.2, true, { pose: 'shoot' });
    runIn(t2, CX + 100, CY - 30, CX + 46, CY - 24, 0.25, 1.1, false);
    runIn(t3, CX + 104, CY + 16, CX + 58, CY + 6, 0.35, 1.2, false, { pose: 'shoot' });
    // the teammates hauling them back (they let go to walk them off when it is over)
    const myX = CX - 8 + push + this.pull + this.lunge - apart - walk, thX = CX + 8 + push + apart + walk + (m.kind === 'broke' ? 3 : 0);
    const hold1 = m.kind !== 'eject' || mt < 0.6;
    if (t < 0.6) {
      runIn(m1, CX - 44, CY + 12, CX - 22, CY + 2, 0.05, 0.6, true);
      runIn(t1, CX + 44, CY + 12, CX + 22, CY + 2, 0.1, 0.6, false);
    } else {
      const hx = CX - 22 + lean + this.pull * 0.8 - apart + (m.kind === 'broke' ? -4 : 0), tx = CX + 22 - lean + apart;
      P(m1, hx, CY + 2, true, hold1 ? { hands: [{ x: myX - 4, y: CY - 14 }, { x: myX - 2, y: CY - 10 }] } : { pose: 'dejected' });
      P(t1, tx, CY + 2, false, hold1 ? { hands: [{ x: thX + 4, y: CY - 14 }, { x: thX + 2, y: CY - 10 }] } : { pose: 'dejected' });
    }
    // chest to chest, or walking off with their heads down
    if (m.kind === 'eject' && mt > 0.7) {
      const run = ((t * 1.6) % 1);
      P(m0, myX, CY, true, { run, face: -1 });
      P(t0, thX, CY, false, { run, face: 1 });
    } else {
      const reach = m.kind === 'calm' && mt > 0.5 ? {} : { pose: 'defend' as const, hands: [{ x: thX - 6, y: CY - 14 }, { x: thX - 7, y: CY - 10 }] };
      P(m0, myX, CY, true, reach);
      P(t0, thX, CY, false, m.kind === 'calm' && mt > 0.5 ? {} : { pose: 'defend', hands: [{ x: myX + 6, y: CY - 14 }, { x: myX + 7, y: CY - 10 }] });
    }
    // the referee: runs in, gets between them, and at the end points both men off
    const refP = m3 ?? m0;
    if (refP) {
      const k = ease((t - 0.4) / 0.6), ry = CY + 70 + (CY + 14 - (CY + 70)) * k, moving = t > 0.4 && t < 1;
      const point = m.kind === 'eject';
      const ref = { ...refP, look: { ...refP.look, hair: 0 }, num: 0 };
      drawPlayer(g, { x: CX, y: ry, player: ref, jersey: '#f4f4f4', trim: INK, run: moving ? (t * 2.2) % 1 : -1, face: 0, lift: 0, ...(point ? { hands: [{ x: CX - 16, y: ry - 16 }, { x: CX + 16, y: ry - 16 }] } : { pose: 'defend' as const }) });
      g.fillStyle = INK; for (let i = 0; i < 4; i++) g.fillRect(CX - 4 + i * 2 + (i > 1 ? 1 : 0), ry - 15, 1, 6);
      if ((point && mt < 0.7) || Math.floor(t * 4) % 2) { g.fillStyle = GOLD; g.fillRect(CX + 2, ry - 20, 2, 1); }
    }
    // tempers
    if (m.kind !== 'calm' && !(m.kind === 'eject' && mt > 0.7)) {
      g.fillStyle = RED;
      for (const [hx, hy] of [[myX, CY - 34], [thX, CY - 34]]) {
        const b = Math.floor(t * 6) % 2;
        g.fillRect(hx - 2, hy - b, 1, 3); g.fillRect(hx, hy - 1 - b, 1, 3); g.fillRect(hx + 2, hy - b, 1, 3);
      }
    }

    // through a camera: wide enough to see them come running, closing in as it settles
    const zoomIn = ease((t - 0.3) / 1.4);
    const z = (L >= 2 ? 1.35 : 1.5) + (L >= 2 ? 0.15 : 0.2) * zoomIn;
    const sw = W / z, sh = VIEW_H / z, shake = Math.sin(t * 31) * (0.4 + 0.3 * L) * fury + wild * 0.6;
    const o = this.g;
    o.setTransform(1, 0, 0, 1, 0, 0);
    // framed high: the panel with your choices sits over the bottom of the screen
    o.drawImage(this.scene, CX - sw / 2 + shake, Math.min(VIEW_H - sh, CY + TOP + 26 - sh / 2), sw, sh, 0, 0, W, VIEW_H);
    // the banner
    const calmed = m.kind === 'calm';
    o.fillStyle = 'rgba(11,10,20,0.85)'; o.fillRect(0, 26, W, 40);
    o.fillStyle = calmed ? GREEN : RED; o.fillRect(0, 26, W, 2);
    const title = calmed ? 'COOLER HEADS' : m.kind === 'broke' ? 'HE BREAKS FREE!' : s.title;
    drawText(o, title, W / 2, 32, calmed ? GREEN : RED, { align: 'center', outline: INK, scale: 2 });
    drawText(o, calmed ? 'PULLED APART. NOBODY IS THROWN OUT' : s.sub, W / 2, 52, '#ffffff', { align: 'center', outline: INK });
    if (m.kind === 'hold') this.drawHold(m, t);
    if (m.kind === 'eject') this.drawStamp(mt, m.ban);
  }

  /** The timing bar: a marker swinging across, a green zone to tap in, the pulls and misses so far. */
  private drawHold(m: Extract<Mode, { kind: 'hold' }>, t: number): void {
    const o = this.g, x0 = 30, bw = 180, y = 190, h = 12;
    o.fillStyle = INK; o.fillRect(x0 - 2, y - 2, bw + 4, h + 4);
    o.fillStyle = '#3a3660'; o.fillRect(x0, y, bw, h);
    const zx = x0 + (m.zone - m.width / 2) * bw, zw = m.width * bw;
    o.fillStyle = GREEN; o.fillRect(Math.round(zx), y, Math.round(zw), h);
    const mx = Math.round(x0 + m.pos * bw);
    o.fillStyle = INK; o.fillRect(mx - 2, y - 4, 5, h + 8);
    o.fillStyle = '#ffffff'; o.fillRect(mx - 1, y - 3, 3, h + 6);
    // pulls (green squares) and misses (red crosses)
    let cx = W / 2 - 34;
    for (let i = 0; i < HOLD_PULLS; i++, cx += 12) { o.fillStyle = INK; o.fillRect(cx - 1, y + 19, 10, 10); o.fillStyle = i < m.good ? GREEN : '#3a3660'; o.fillRect(cx, y + 20, 8, 8); }
    cx += 8;
    for (let i = 0; i < HOLD_MISSES; i++, cx += 12) {
      o.fillStyle = INK; o.fillRect(cx - 1, y + 19, 10, 10);
      o.fillStyle = i < m.miss ? RED : '#3a3660'; o.fillRect(cx, y + 20, 8, 8);
      if (i < m.miss) { o.fillStyle = INK; for (let k = 0; k < 6; k++) { o.fillRect(cx + 1 + k, y + 21 + k, 1, 1); o.fillRect(cx + 6 - k, y + 21 + k, 1, 1); } }
    }
    if (t - m.flash < 0.45) drawText(o, m.hit ? 'PULL!' : 'HE SHRUGS YOU OFF', W / 2, y + 36, m.hit ? GREEN : RED, { align: 'center', outline: INK, scale: m.hit ? 2 : 1 });
  }

  /** EJECTED, slammed on like a stamp, with the ban under it. */
  private drawStamp(mt: number, ban: string): void {
    if (mt < 0.5) return;
    const o = this.g;
    if (mt < 0.56) { o.fillStyle = 'rgba(255,255,255,0.7)'; o.fillRect(0, 0, W, VIEW_H); }
    const sc = mt < 0.6 ? 4 : 3, word = 'EJECTED', tw = textWidth(word) * sc;
    const bx = Math.round(W / 2 - tw / 2 - 8), by = 168, bh = 9 * sc + 10;
    o.fillStyle = INK; o.fillRect(bx - 3, by - 3, tw + 22, bh + 6);
    o.fillStyle = RED; o.fillRect(bx - 1, by - 1, tw + 18, bh + 2);
    o.fillStyle = INK; o.fillRect(bx + 2, by + 2, tw + 12, bh - 4);
    drawText(o, word, W / 2, by + 6, RED, { align: 'center', scale: sc });
    if (mt > 0.8) drawText(o, ban, W / 2, by + bh + 8, '#ffffff', { align: 'center', outline: INK });
  }
}
