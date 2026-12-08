// The rare scuffle in a rivalry game: everything stops, the two of them go chest to chest, a
// teammate hauls each one back and the referee gets in between. Drawn on the game's own court.
import type { Player } from '../core/types';
import { drawText } from './font';
import { TOP, VIEW_H, W, drawCrowd, drawHoop, drawPlayer, makeCourt, raftersSpan } from './render';
import type { CourtDesign, Rafters } from './render';

export interface FightSetup {
  court: { paint: string; accent: string; banners: number; wood?: { wood: string; wood2: string; grain: string }; rafters?: Rafters; design?: CourtDesign };
  crowd: { a: string; b: string };
  /** Yours: the one in it first, then the teammate hauling him back, then the rest. */
  mine: Player[];
  theirs: Player[];
  myColors: { primary: string; secondary: string };
  theirColors: { primary: string; secondary: string };
  /** Your side's shoves come from the left. */
  title: string;
  sub: string;
}

const CX = 120, CY = 150;

export class FightScene {
  private g: CanvasRenderingContext2D;
  private scene: HTMLCanvasElement;
  private sg: CanvasRenderingContext2D;
  private court: HTMLCanvasElement;
  private raf = 0;
  private t0 = performance.now();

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

  private frame = (now: number): void => {
    this.draw((now - this.t0) / 1000);
    this.raf = requestAnimationFrame(this.frame);
  };

  draw(t: number): void {
    const s = this.s, g = this.sg;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.court, 0, 0);
    g.translate(0, TOP);
    const span = raftersSpan(s.court.banners, s.court.rafters?.retired?.length ?? 0);
    drawCrowd(g, t, 100, s.crowd.a, s.crowd.b, span.left, span.right);
    drawHoop(g, 0, 0, t, 0);
    // the shoving: the two of them rock back and forth, the men behind leaning to hold them
    const push = Math.round(Math.sin(t * 9) * 1.5), lean = Math.round(Math.sin(t * 9 + 1) * 1);
    const P = (pl: Player | undefined, x: number, y: number, mine: boolean, o: Partial<Parameters<typeof drawPlayer>[1]> = {}) => {
      if (!pl) return;
      const c = mine ? s.myColors : s.theirColors;
      drawPlayer(g, { x, y, player: pl, jersey: c.primary, trim: c.secondary, run: -1, face: mine ? 1 : -1, lift: 0, ...o });
    };
    const [m0, m1, m2, m3] = s.mine, [t0, t1, t2, t3] = s.theirs;
    // the rest drifting in
    P(m2, CX - 48, CY - 22, true, { up: true });
    P(m3, CX - 60, CY + 8, true, { pose: 'shoot' });
    P(t2, CX + 46, CY - 24, false);
    P(t3, CX + 58, CY + 6, false, { pose: 'shoot' });
    // the teammates hauling them back
    P(m1, CX - 22 + lean, CY + 2, true, { hands: [{ x: CX - 12 + push, y: CY - 14 }, { x: CX - 10 + push, y: CY - 10 }] });
    P(t1, CX + 22 - lean, CY + 2, false, { hands: [{ x: CX + 12 + push, y: CY - 14 }, { x: CX + 10 + push, y: CY - 10 }] });
    // chest to chest
    P(m0, CX - 8 + push, CY, true, { pose: 'defend', hands: [{ x: CX + 2 + push, y: CY - 14 }, { x: CX + 1 + push, y: CY - 10 }] });
    P(t0, CX + 8 + push, CY, false, { pose: 'defend', hands: [{ x: CX - 2 + push, y: CY - 14 }, { x: CX - 1 + push, y: CY - 10 }] });
    // the referee, arms out between them, whistle in
    const ref = m3 ?? m0;
    if (ref) {
      drawPlayer(g, { x: CX, y: CY + 14, player: { ...ref, look: { ...ref.look, hair: 0 }, num: 0 }, jersey: '#f4f4f4', trim: '#14121f', run: -1, face: 0, lift: 0, pose: 'defend' });
      g.fillStyle = '#14121f'; for (let i = 0; i < 4; i++) g.fillRect(CX - 4 + i * 2 + (i > 1 ? 1 : 0), CY - 1, 1, 6);
      if (Math.floor(t * 4) % 2) { g.fillStyle = '#ffd23c'; g.fillRect(CX + 2, CY - 6, 2, 1); }
    }
    // tempers
    g.fillStyle = '#ff5a4d';
    for (const [hx, hy] of [[CX - 8 + push, CY - 34], [CX + 8 + push, CY - 34]]) {
      const b = Math.floor(t * 6) % 2;
      g.fillRect(hx - 2, hy - b, 1, 3); g.fillRect(hx, hy - 1 - b, 1, 3); g.fillRect(hx + 2, hy - b, 1, 3);
    }
    // through a camera, close in
    const z = 1.7, sw = W / z, sh = VIEW_H / z, shake = Math.sin(t * 31) * 0.6;
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.drawImage(this.scene, CX - sw / 2 + shake, CY + TOP - 8 - sh / 2, sw, sh, 0, 0, W, VIEW_H);
    this.g.fillStyle = 'rgba(11,10,20,0.85)'; this.g.fillRect(0, 26, W, 40);
    this.g.fillStyle = '#ff5a4d'; this.g.fillRect(0, 26, W, 2);
    drawText(this.g, s.title, W / 2, 32, '#ff5a4d', { align: 'center', outline: '#14121f', scale: 2 });
    drawText(this.g, s.sub, W / 2, 52, '#ffffff', { align: 'center', outline: '#14121f' });
  }
}
