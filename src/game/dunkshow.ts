// The dunk contest, on your own court with the game's own players. The dunker runs up the middle, jumps
// from a lit strip, and the camera swoops in on the rim for the move in the air and the slam. Some dunks
// bring the court into it: a lob from a teammate on the wing, a teammate crouched in the way, a take-off
// from the free-throw line. Then five judges at a table on the baseline raise their cards.
// Every beat (the jump, the trick, the slam) is a tap to be timed.
import type { Beat, DunkChoice } from '../core/org/allstar';
import { dunkMade } from '../core/org/allstar';
import type { Player } from '../core/types';
import { sfx } from '../audio/sfx';
import { drawText } from './font';
import { HOOP, PAL, RIM_Z, TOP, VIEW_H, W, armEnd, drawBall, drawCrowd, drawHoop, drawPlayer, drawShadow, makeCourt, raftersSpan } from './render';
import type { CourtDesign, Pose } from './render';

export interface DunkTheme { paint: string; accent: string; banners: number; wood?: { wood: string; wood2: string; grain: string }; design?: CourtDesign }
export interface DunkShowSetup {
  player: Player;
  /** The teammate who throws the lob or crouches in the way. */
  mate?: Player;
  /** Five people for the judges' table. */
  judges?: Player[];
  colors: { primary: string; secondary: string };
  dunk: DunkChoice;
  /** Playing on a computer: prompts name the key. */
  keys: boolean;
  /** Shown at the top, e.g. "DUNK 1 OF 2". */
  label?: string;
}
export interface DunkShowResult { jump: Beat; trick?: Beat; slam: Beat; made: boolean }

// ---- the court ---------------------------------------------------------------------------
const START_Y = 200;                // where the run-up starts, clear of the buttons at the bottom
const END_Y = HOOP.y + 7;           // where he finishes, under the rim
const RIM_Y = HOOP.y - RIM_Z;       // the rim, on screen
const MATE_WING = { x: 198, y: 118 };
const MATE_LANE = { x: 120, y: 74 };
const JUDGE_Y = 248;
const SPR_W = 64, SPR_H = 100, SPR_FOOT = 94, PIVOT = 14; // the scratch sprite: feet at the bottom, turned about the middle of the body

// ---- timing ------------------------------------------------------------------------------
const WIN = { perfect: 0.085, good: 0.18, late: 0.31 };      // seconds either side of a beat in the air
const ZONE = { perfect: 5, good: 11, late: 18 };              // pixels either side of the middle of the take-off strip
const RING_LEAD = 0.95;                                        // seconds a ring takes to close on the easiest dunks

type Phase = 'ready' | 'run' | 'air' | 'slam' | 'replay' | 'fail' | 'cards' | 'done';
/** The replay runs the flight this many times slower. */
const REPLAY_SLOW = 1.8;
interface Popup { text: string; color: string; t: number; x: number; y: number; scale: number }
interface Actor {
  x: number; y: number; player: Player; pose: Pose; lift: number; up?: boolean; face?: number; tuck?: number; hands?: { x: number; y: number }[]; offArm?: 'down' | 'out' | 'up'; armsUp?: boolean; run?: number; jersey: string; trim: string;
  /** How square-on he is, 1 to 0: a turn in the air squeezes the sprite sideways. */
  turn?: number;
  /** Lean in the picture, in radians: positive to the right. */
  tilt?: number;
  /** A fading copy left behind by the move. */
  ghost?: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 before `a`, 1 after `b`, smooth in between. */
const ramp = (x: number, a: number, b: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hump = (x: number, a: number, b: number, c: number, d: number): number => ramp(x, a, b) * (1 - ramp(x, c, d));
const RATE_TEXT = ['MISSED', 'LATE', 'GOOD', 'PERFECT!'], RATE_COLOR = [PAL.red, '#ffa04d', PAL.white, PAL.green];

export class DunkShow {
  private ctx: CanvasRenderingContext2D;
  private scene: HTMLCanvasElement;
  private sg: CanvasRenderingContext2D;
  private court: HTMLCanvasElement;
  /** Title banners in the rafters: the crowd leaves them room. */
  private banners = 0;
  private raf = 0;
  private last = 0;
  private s!: DunkShowSetup;
  private resolve: ((r: DunkShowResult) => void) | null = null;
  private cardsDone: (() => void) | null = null;
  phase: Phase = 'done';
  t = 0;                             // seconds in the current phase
  private time = 0;                  // seconds since the attempt began
  y = START_Y;                       // the dunker on the floor
  private v = 0;
  private y0 = 0;                    // where he took off
  private jump: Beat = 0;
  private trick: Beat | undefined;
  /** How each tap in the air went, in order (most dunks have one, between the legs has two). */
  private tricks: Beat[] = [];
  /** The alley-oop's pass, called for on the run: undefined until it is thrown. */
  private lobbed: Beat | undefined;
  private slam: Beat = 0;
  /** The taps still to come in the air: an index into the trick beats, or the slam. */
  pending: (number | 'slam')[] = [];
  private slamAt = -1;
  private failKind: 'short' | 'under' | 'clank' | 'drop' | 'pass' = 'clank';
  private popups: Popup[] = [];
  private shake = 0;
  private flash = 0;
  private kick = 0;
  private glow = 0;
  private freeze = 0;
  private cam = { x: W / 2, y: VIEW_H / 2, z: 1 };
  private ball = { x: 0, y: 0, z: 0, free: false, vx: 0, vy: 0, vz: 0 };
  private bursts: { x: number; y: number; vx: number; vy: number; t: number; c: string }[] = [];
  /** Scratch canvas for a dunker who is turned or leaning. */
  private spr: HTMLCanvasElement;
  private sprG: CanvasRenderingContext2D;
  private cards: number[] = [];

  constructor(private canvas: HTMLCanvasElement, theme: DunkTheme) {
    canvas.width = W; canvas.height = VIEW_H;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.scene = document.createElement('canvas'); this.scene.width = W; this.scene.height = VIEW_H;
    this.sg = this.scene.getContext('2d')!; this.sg.imageSmoothingEnabled = false;
    this.court = makeCourt(theme.paint, theme.accent, theme.banners, theme.wood, {}, theme.design);
    this.banners = theme.banners;
    this.spr = document.createElement('canvas'); this.spr.width = SPR_W; this.spr.height = SPR_H;
    this.sprG = this.spr.getContext('2d')!; this.sprG.imageSmoothingEnabled = false;
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('keydown', this.onKey);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) (window as unknown as { dunkshow?: DunkShow }).dunkshow = this;
  }
  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('keydown', this.onKey);
    this.resolve = null; this.cardsDone = null;
  }
  play(setup: DunkShowSetup): Promise<DunkShowResult> {
    this.s = setup;
    this.phase = 'ready'; this.t = 0; this.time = 0;
    this.y = START_Y; this.v = 0; this.jump = 0; this.trick = undefined; this.tricks = []; this.lobbed = undefined; this.slam = 0; this.slamAt = -1;
    this.pending = []; this.popups = []; this.bursts = []; this.cards = [];
    this.shake = 0; this.flash = 0; this.kick = 0; this.glow = 0; this.freeze = 0;
    this.ball.free = false;
    this.cam = { x: W / 2, y: VIEW_H / 2, z: 1 };
    return new Promise(res => { this.resolve = res; });
  }
  /** The judges raise their cards, one after another, on the court. */
  showCards(cards: number[]): Promise<void> {
    this.cards = cards.slice(); this.phase = 'cards'; this.t = 0;
    return new Promise(res => { this.cardsDone = res; });
  }

  // ---- the dunk being tried ------------------------------------------------------------------
  private get style(): DunkChoice['style'] { return this.s.dunk.style; }
  private get ease(): number { return this.s.dunk.ease; }
  /** The take-off strip shrinks less than the beats in the air: the run-up is quick already. */
  private get zoneEase(): number { return Math.sqrt(this.ease); }
  /** Rings close faster on the harder dunks, so there is less time to read them. */
  private get ringLead(): number { return RING_LEAD * Math.min(1, 0.4 + 0.6 * this.ease); }
  /** Only the plain dunks get a ring that lights up green at the moment to tap; on the rest you read it yourself. */
  private get ringCue(): boolean { return this.ease >= 1.1; }
  /** Middle of the take-off strip. */
  get jumpY(): number { return this.style === 'line' ? 108 : this.style === 'over' ? 98 : 86; }
  get airT(): number { return this.style === 'legs' ? 2.35 : this.s.dunk.trick ? 2.1 : this.style === 'line' ? 1.95 : 1.6; }
  /** The taps in the air before the slam: when (share of the flight), what it is called, and where its ring closes (from his shoulders). */
  get trickBeats(): { u: number; name: string; dx: number; dy: number; r: number }[] {
    if (!this.s.dunk.trick) return [];
    switch (this.style) {
      case 'oop': return [{ u: 0.52, name: 'CATCH', dx: 5, dy: 27, r: 7 }];
      case 'over': return [{ u: 0.4, name: 'CLEAR', dx: 0, dy: 12, r: 13 }];
      // under the leg, then the other hand takes it
      case 'legs': return [{ u: 0.34, name: 'UNDER', dx: 0, dy: 3, r: 10 }, { u: 0.6, name: 'SWAP', dx: 9, dy: 13, r: 10 }];
      default: return [{ u: 0.47, name: 'TRICK', dx: 0, dy: 12, r: 13 }];
    }
  }
  /** The catch on the alley-oop. */
  get trickT(): number { return this.airT * (this.trickBeats[0]?.u ?? 0.47); }
  private beatT(k: number | 'slam'): number { return k === 'slam' ? this.airT : this.airT * this.trickBeats[k].u; }
  /** Where he calls for the lob on the run: well before the take-off strip. */
  private get lobY(): number { return this.jumpY + 46; }
  private get peak(): number { return this.style === 'over' ? 30 : this.style === 'line' ? 26 : 24; }
  /** Every tap of the dunk counts: one missed is a fumbled trick, otherwise their average. */
  private combineTricks(): Beat {
    const all = [...(this.lobbed !== undefined ? [this.lobbed] : []), ...this.tricks];
    if (!all.length) return 0;
    if (all.some(b => b === 0)) return 0;
    return Math.round(all.reduce((a: number, b) => a + b, 0) / all.length) as Beat;
  }

  // ---- input ---------------------------------------------------------------------------------
  private onDown = (e: PointerEvent): void => { e.preventDefault(); this.tap(); };
  private onKey = (e: KeyboardEvent): void => { if (e.repeat) return; if (e.key === ' ' || e.key === 'Enter') { if (this.phase !== 'done') e.preventDefault(); this.tap(); } };
  private say(text: string, color: string, x: number, y: number, scale = 1): void { this.popups.push({ text, color, t: 0, x, y, scale }); }
  private rate(err: number, w: { perfect: number; good: number; late: number }, ease = this.ease): Beat {
    const e = Math.abs(err) / ease;
    return e <= w.perfect ? 3 : e <= w.good ? 2 : e <= w.late ? 1 : 0;
  }
  tap(): void {
    if (this.phase === 'replay') { if (this.t > 0.3) this.finish(); return; }
    if (this.phase === 'ready') { if (this.t > 0.25) { this.phase = 'run'; this.t = 0; this.v = 52; sfx.move(); } return; }
    if (this.phase === 'run' && this.style === 'oop' && this.lobbed === undefined) {
      // the alley-oop starts with a call for the ball: on the lob strip, or the pass goes astray
      const b = this.rate(this.y - this.lobY, ZONE, this.zoneEase);
      this.lobbed = b;
      if (b === 0) { this.say(this.y > this.lobY ? 'TOO SOON: BAD PASS' : 'TOO LATE: BAD PASS', PAL.red, 120, this.y - 34); sfx.bad(); this.trick = 0; this.fail('pass'); return; }
      this.say(b === 3 ? 'PERFECT LOB!' : b === 2 ? 'GOOD LOB' : 'WILD LOB', RATE_COLOR[b], MATE_WING.x - 20, MATE_WING.y - 34);
      if (b === 3) sfx.perfect(); else sfx.good();
      return;
    }
    if (this.phase === 'run') {
      const b = this.rate(this.y - this.jumpY, ZONE, this.zoneEase);
      this.jump = b;
      if (b === 0) { this.say(this.y > this.jumpY ? 'TOO EARLY' : 'TOO LATE', PAL.red, 120, this.y - 34); sfx.bad(); this.fail('short'); return; }
      this.say(b === 3 ? 'PERFECT TAKE-OFF!' : b === 2 ? 'GOOD LIFT' : 'OFF BALANCE', RATE_COLOR[b], 120, this.y - 40);
      if (b === 3) sfx.perfect(); else sfx.good();
      sfx.whoosh();
      this.y0 = this.y; this.phase = 'air'; this.t = 0;
      this.pending = [...this.trickBeats.map((_b, i) => i), 'slam'];
      return;
    }
    if (this.phase === 'air') {
      const next = this.pending[0];
      if (next === undefined || this.t < 0.22) return;
      const at = this.beatT(next);
      if (this.t < at - this.ringLead * 0.9) return; // nothing to hit yet: a nervous tap is let go
      const b = this.rate(this.t - at, WIN);
      this.pending.shift();
      const d = this.dunker();
      if (next !== 'slam') {
        this.tricks[next] = b; this.trick = this.combineTricks();
        this.say(b ? (this.style === 'oop' && b >= 2 ? 'CAUGHT IT!' : RATE_TEXT[b]) : this.style === 'oop' ? 'DROPPED IT' : this.style === 'over' ? 'CLIPPED HIM' : 'FUMBLED IT', RATE_COLOR[b], d.x, d.y - d.lift - 34);
        if (b === 3) sfx.perfect(); else if (b) sfx.good(); else sfx.bad();
        if (b === 0 && this.style === 'oop') { this.slam = 0; this.pending = []; this.fail('drop'); }
      } else {
        this.slam = b;
        if (b) this.slamAt = this.t;
        else { this.say('TOO EARLY', PAL.red, HOOP.x, RIM_Y - 14); sfx.bad(); }
      }
    }
  }
  private fail(kind: 'short' | 'under' | 'clank' | 'drop' | 'pass'): void {
    const d = this.dunker();
    this.failKind = kind; this.phase = 'fail'; this.t = 0;
    this.ball.free = true;
    if (kind === 'clank') { this.ball.x = HOOP.x + 3; this.ball.y = HOOP.y; this.ball.z = RIM_Z + 2; this.ball.vx = (Math.random() < 0.5 ? -1 : 1) * 40; this.ball.vy = 46; this.ball.vz = 60; sfx.rim(); this.kick = 0.4; this.shake = 0.5; }
    else if (kind === 'pass') { this.ball.x = MATE_WING.x - 6; this.ball.y = MATE_WING.y; this.ball.z = 22; this.ball.vx = this.lobbed === 0 && this.y > this.lobY ? -70 : 60; this.ball.vy = -55; this.ball.vz = 55; }
    else if (kind === 'drop') { this.ball.x = d.x + 8; this.ball.y = d.y; this.ball.z = d.lift + 18; this.ball.vx = 30; this.ball.vy = 34; this.ball.vz = 10; }
    else { this.ball.x = 124; this.ball.y = this.y; this.ball.z = 10; this.ball.vx = 0; this.ball.vy = kind === 'short' ? -60 : -20; this.ball.vz = kind === 'short' ? 70 : 20; this.y0 = this.y; }
    sfx.groan();
  }
  private finish(): void {
    const r = this.resolve; this.resolve = null;
    const beats = { jump: this.jump, trick: this.s.dunk.trick ? (this.trick ?? 0) : undefined, slam: this.slam };
    // a lob that was dropped never went down
    const made = dunkMade(beats) && !(this.style === 'oop' && !this.trick);
    this.phase = 'done';
    r?.({ ...beats, made });
  }

  // ---- where everyone is ---------------------------------------------------------------------
  /** Progress through the air, 0 at take-off, 1 with the ball over the rim. */
  private get u(): number { return this.phase === 'air' ? clamp(this.t / this.airT, 0, 1) : this.phase === 'replay' ? this.replayU : this.phase === 'slam' ? 1 : 0; }
  /** Where the replay is in the flight; past 1 it is at the rim. */
  private get replayU(): number { return clamp(this.t / (this.airT * REPLAY_SLOW), 0, 1); }
  /** In the air, live or on the replay. */
  private get flying(): boolean { return this.phase === 'air' || (this.phase === 'replay' && this.t < this.airT * REPLAY_SLOW); }
  private dunkerY(u: number): number { return lerp(this.y0, END_Y, Math.pow(u, 0.9)); }
  private liftAt(u: number): number { return this.peak * (1 - Math.pow(1 - u, 2.3)); }
  /** The dunker this instant: where he stands, how high he is, and what his body is doing. */
  private dunker(): Actor {
    const p = this.s.player, J = this.s.colors.primary, T = this.s.colors.secondary;
    const base = { player: p, jersey: J, trim: T, x: 120 };
    if (this.phase === 'ready') return { ...base, y: this.y, pose: this.style === 'oop' ? 'stand' : 'dribble', lift: 0, up: true, face: 0 };
    if (this.phase === 'run') return { ...base, y: this.y, pose: this.style === 'oop' ? 'stand' : 'dribble', lift: 0, up: true, face: 0, run: this.time * (1.2 + this.v / 70), armsUp: this.style === 'oop' && this.lobbed !== undefined };
    if (this.phase === 'fail') {
      if (this.failKind === 'clank') { const d = clamp(this.t / 0.42, 0, 1); return { ...base, y: END_Y + 4 * d, pose: d < 1 ? 'jump' : 'stand', lift: lerp(this.peak, 0, d * d), up: false, face: 0, armsUp: d >= 1 }; }
      if (this.failKind === 'drop') { const u0 = this.trickT / this.airT, d = clamp(this.t / 0.5, 0, 1); return { ...base, y: lerp(this.dunkerY(u0), END_Y + 8, d), pose: d < 1 ? 'jump' : 'stand', lift: lerp(this.liftAt(u0), 0, d * d), up: true, face: 0 }; }
      if (this.failKind === 'pass') return { ...base, y: this.y, pose: 'stand', lift: 0, up: true, face: 0, armsUp: this.t > 0.5 };
      // under: ran past the strip; short: jumped from too far out
      const k = clamp(this.t / 0.7, 0, 1);
      return { ...base, y: this.failKind === 'short' ? this.y0 - 28 * k : this.y, pose: k < 1 && this.failKind === 'short' ? 'jump' : 'stand', lift: this.failKind === 'short' ? 10 * Math.sin(k * Math.PI) : 0, up: true, face: 0, armsUp: k >= 1 };
    }
    if (this.phase === 'cards' || this.phase === 'done') return { ...base, y: END_Y + 22, pose: 'stand', lift: 0, up: false, face: 0, armsUp: true };
    if (this.phase === 'replay' && !this.flying) return this.slamPose(this.t - this.airT * REPLAY_SLOW + 0.3);
    if (this.phase === 'slam') return this.slamPose(this.t);
    return this.airPose(this.u);
  }
  /** Hanging on the rim after the slam, then down and celebrating. */
  private slamPose(ts: number): Actor {
    const p = this.s.player, J = this.s.colors.primary, T = this.s.colors.secondary;
    const base = { player: p, jersey: J, trim: T, x: 120 };
    {
      const d = clamp((ts - 0.45) / 0.35, 0, 1);
      if (d >= 1) return { ...base, y: END_Y + 4, pose: 'stand', lift: 0, up: false, face: 0, armsUp: Math.sin(ts * 12) > 0 };
      const two = [{ x: HOOP.x - 3, y: RIM_Y + 1 + 4 * d }, { x: HOOP.x + 3, y: RIM_Y + 1 + 4 * d }];
      const back = this.style === 'reverse';
      const both = this.style === 'twohand' || back || this.style === 'spin' || this.style === 'oop';
      return { ...base, y: END_Y, pose: 'jump', lift: lerp(this.peak, 0, d * d), tuck: 2, up: !back, face: 0, hands: both ? two : [{ x: HOOP.x, y: RIM_Y + 1 + 4 * d }], offArm: 'down' };
    }
  }
  /** In the air at `u` (0 take-off, 1 at the rim): every dunk has its own shape, big enough to read. */
  private airPose(u: number): Actor {
    const p = this.s.player, J = this.s.colors.primary, T = this.s.colors.secondary;
    const base = { player: p, jersey: J, trim: T, x: 120 };
    const y = this.dunkerY(u), lift = this.liftAt(u);
    const sh = y - lift - 17;                       // shoulder height on screen
    const reach = ramp(u, 0.82, 1);                 // the last stretch to the rim
    const atRim = (h: { x: number; y: number }, i = 0) => ({ x: lerp(h.x, HOOP.x + (i ? 3 : -3), reach), y: lerp(h.y, RIM_Y + 1, reach) });
    const a: Actor = { ...base, y, pose: 'jump', lift, up: true, face: 0, tuck: Math.round(2 * ramp(u, 0, 0.3)), offArm: 'down' };
    const done = ramp(u, 0.86, 1);                 // squared up again for the slam
    switch (this.style) {
      case 'twohand': {
        // gathers the ball low, then both hands up behind the head and down
        const g = ramp(u, 0.05, 0.5), load = hump(u, 0.0, 0.12, 0.25, 0.4);
        a.hands = [atRim({ x: 116, y: sh - 4 - 8 * g + 10 * load }), atRim({ x: 124, y: sh - 4 - 8 * g + 10 * load }, 1)];
        break;
      }
      case 'onehand': {
        // the tomahawk: the ball goes way up and back over the shoulder, he leans away, then hammers it
        const cock = hump(u, 0.12, 0.45, 0.78, 0.95);
        a.hands = [atRim({ x: 124 + 2 * cock, y: sh - 8 - 5 * cock })]; a.offArm = 'up';
        a.tilt = -0.14 * cock + 0.16 * hump(u, 0.8, 0.9, 0.97, 1);
        break;
      }
      case 'reverse': {
        // turns his back on the rim in the air and throws it down backwards over his head
        const ph = Math.PI * ramp(u, 0.25, 0.6), c = Math.cos(ph);
        a.turn = Math.max(0.22, Math.abs(c)); a.up = c > 0;
        const g = ramp(u, 0.1, 0.6);
        a.hands = [atRim({ x: 117, y: sh - 4 - 8 * g }), atRim({ x: 123, y: sh - 4 - 8 * g }, 1)];
        a.tilt = 0.14 * Math.sin(ph * 2);
        break;
      }
      case 'windmill': {
        // one big circle with the ball at arm's length, the body rocking with it
        const ang = 0.4 - 5.6 * ramp(u, 0.1, 0.86), r = 15;
        a.hands = [atRim({ x: 121 + Math.sin(ang) * r, y: sh + 3 - Math.cos(ang) * r })]; a.offArm = 'out';
        a.tilt = 0.2 * Math.sin(ang) * (1 - done);
        break;
      }
      case 'spin': {
        // a full turn: back to us, edge on, facing us, edge on, back again
        const ph = Math.PI * 2 * ramp(u, 0.08, 0.86), c = Math.cos(ph);
        a.turn = Math.max(0.2, Math.abs(c)); a.up = c > 0;
        // the ball swings round with him, out at the side when he is edge on
        const sx = Math.sin(ph) * 7;
        a.hands = [atRim({ x: 119 + sx, y: sh - 2 }), atRim({ x: 123 + sx, y: sh - 2 }, 1)]; a.tuck = 3;
        break;
      }
      case 'oop': {
        const caught = u >= this.trickT / this.airT && !!this.trick;
        a.hands = caught ? [atRim({ x: 121, y: sh - 10 }), atRim({ x: 125, y: sh - 10 }, 1)] : [{ x: 127, y: sh - 10 - 6 * ramp(u, 0.2, 0.5) }];
        a.offArm = 'up';
        // leans out to the wing to take it, then swings back to the rim
        a.tilt = 0.28 * hump(u, 0.15, 0.45, 0.6, 0.85);
        break;
      }
      case 'over': {
        // legs split wide over the teammate, ball held high in one hand
        const split = hump(u, 0.12, 0.32, 0.55, 0.75);
        a.tuck = Math.round(2 + 4 * split); a.hands = [atRim({ x: 124, y: sh - 10 - 4 * split })]; a.offArm = 'up';
        a.tilt = -0.12 * split;
        break;
      }
      case 'line': {
        // from fifteen feet: stretched out, the ball held out in front all the way
        a.tuck = 0; a.hands = [atRim({ x: 122, y: sh - 14 })]; a.offArm = 'up';
        a.tilt = 0.1 * Math.sin(u * Math.PI);
        break;
      }
      case 'legs': {
        // the ball goes from one hand down under his legs to the other side, then up to the rim
        const under = hump(u, 0.16, 0.34, 0.5, 0.62), pass = ramp(u, 0.24, 0.58);
        a.tuck = Math.round(2 + 4 * under);
        a.hands = u < 0.66 ? [{ x: lerp(111, 129, pass), y: lerp(sh - 6, y - lift - 3, under) }] : [atRim({ x: 122, y: sh - 8 })];
        a.tilt = 0.22 * under * (pass < 0.5 ? -1 : 1);
        break;
      }
    }
    return a;
  }
  /** Where the ball is while he has it: in his hands (or between them). */
  private held(a: Actor): { x: number; y: number; z: number } | null {
    if (this.ball.free || !a.hands?.length) return null;
    if (this.style === 'oop' && this.flying && !(this.trick && this.u >= this.trickT / this.airT)) return null;
    // the sprite's arms stop short of a hand aimed too far, so the ball goes where the drawn hand ends
    const hands = a.hands.map(h => armEnd({ ...a, hands: a.hands! }, h));
    const hx = hands.reduce((s, h) => s + h.x, 0) / hands.length, hy = hands.reduce((s, h) => s + h.y, 0) / hands.length;
    return this.place(a, { x: hx + (a.hands.length > 1 ? 0 : 1), y: hy - 2, z: 0 });
  }

  /** Where a point on a turned or leaning dunker ends up on screen. */
  private place(a: Actor, pt: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    if (a.turn === undefined && !a.tilt) return pt;
    const px = a.x, py = a.y - a.lift - PIVOT;
    const lx = (pt.x - px) * (a.turn ?? 1), ly = pt.y - py, t = a.tilt ?? 0;
    return { x: px + lx * Math.cos(t) - ly * Math.sin(t), y: py + lx * Math.sin(t) + ly * Math.cos(t), z: pt.z };
  }
  /** Draw one person; a dunker who is turned, leaning or a fading copy goes through the scratch canvas. */
  private drawActor(g: CanvasRenderingContext2D, a: Actor): void {
    const o = { x: a.x, y: a.y, player: a.player, jersey: a.jersey, trim: a.trim, run: a.run ?? -1, face: a.face ?? 0, up: a.up, pose: a.pose, lift: a.lift, tuck: a.tuck, hands: a.hands, offArm: a.offArm, armsUp: a.armsUp };
    if (a.turn === undefined && !a.tilt && a.ghost === undefined) { drawPlayer(g, o); return; }
    const sg = this.sprG, dx = SPR_W / 2 - a.x, dy = SPR_FOOT - a.y;
    sg.clearRect(0, 0, SPR_W, SPR_H);
    drawPlayer(sg, { ...o, x: SPR_W / 2, y: SPR_FOOT, hands: a.hands?.map(h => ({ x: h.x + dx, y: h.y + dy })), noShadow: true });
    if (a.ghost === undefined) drawShadow(g, a.x, a.y, a.lift);
    g.save();
    if (a.ghost !== undefined) g.globalAlpha = a.ghost;
    g.translate(Math.round(a.x), Math.round(a.y - a.lift - PIVOT));
    g.rotate(a.tilt ?? 0); g.scale(a.turn ?? 1, 1);
    g.drawImage(this.spr, -SPR_W / 2, -(SPR_FOOT - a.lift - PIVOT));
    g.restore();
  }
  /** What the move leaves behind it: the ball's path, and fading copies of him on the big moves. */
  private drawTrail(g: CanvasRenderingContext2D, u: number): void {
    const busy = this.style !== 'twohand' && this.style !== 'line';
    // the ball's path, newest brightest
    for (let k = 8; k >= 1; k--) {
      const uk = u - k * 0.022;
      if (uk < 0.05) continue;
      const b = this.held(this.airPose(uk));
      if (!b) continue;
      g.fillStyle = k < 3 ? 'rgba(255,236,170,0.75)' : `rgba(255,170,90,${0.55 - k * 0.055})`;
      const r = k < 3 ? 2 : 1;
      g.fillRect(Math.round(b.x) - r + 1, Math.round(b.y - 4) - r + 1, r * 2, r * 2);
    }
    // copies of him a beat behind, while the trick is on (from the line: all the way, it is a long flight)
    const on = this.style === 'line' ? hump(u, 0.05, 0.15, 0.8, 0.9) : busy ? hump(u, 0.12, 0.25, 0.72, 0.85) : 0;
    if (on <= 0) return;
    for (const [k, alpha] of [[2, 0.14], [1, 0.26]] as const) {
      const uk = u - k * (this.style === 'line' ? 0.07 : 0.045);
      if (uk < 0) continue;
      this.drawActor(g, { ...this.airPose(uk), ghost: alpha * on });
    }
  }
  /** Spin lines round his waist while he turns. */
  private drawSpinLines(g: CanvasRenderingContext2D, a: Actor, u: number): void {
    if (this.style !== 'spin' && this.style !== 'reverse') return;
    const on = this.style === 'spin' ? hump(u, 0.08, 0.15, 0.8, 0.88) : hump(u, 0.25, 0.32, 0.55, 0.62);
    if (on <= 0) return;
    const cx = a.x, cy = a.y - a.lift - PIVOT + 4, spin = this.time * 14;
    g.fillStyle = `rgba(255,255,255,${0.7 * on})`;
    for (let i = 0; i < 10; i++) {
      const ang = spin + (i / 10) * Math.PI * 2;
      if (Math.sin(ang) < -0.2) continue; // the near side of the loop only
      g.fillRect(Math.round(cx + Math.cos(ang) * 11), Math.round(cy + Math.sin(ang) * 3), 2, 1);
    }
  }

  // ---- the loop ------------------------------------------------------------------------------
  private frame = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.phase !== 'done' && this.s) this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };
  private update(dt: number): void {
    this.time += dt;
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter(p => p.t < 1.3);
    for (const b of this.bursts) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 50 * dt; }
    this.bursts = this.bursts.filter(b => b.t < 1.4);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash = Math.max(0, this.flash - dt * 2.4);
    this.kick = Math.max(0, this.kick - dt * 1.4);
    this.glow = Math.max(0, this.glow - dt * 1.2);
    if (this.freeze > 0) { this.freeze -= dt; return; }
    this.t += dt;
    if (this.phase === 'ready') {
      if (this.t > 4) { this.phase = 'run'; this.t = 0; this.v = 52; }
    } else if (this.phase === 'run') {
      this.v = Math.min(96, this.v + 70 * dt);
      this.y -= this.v * dt;
      if (this.style === 'oop' && this.lobbed === undefined && this.y < this.lobY - ZONE.late * this.zoneEase - 3) { this.lobbed = 0; this.trick = 0; this.say('NO LOB CALLED', PAL.red, 120, this.y - 34); sfx.bad(); this.fail('pass'); return; }
      if (this.y < this.jumpY - ZONE.late * this.zoneEase - 3) { this.jump = 0; this.say('TOO LATE', PAL.red, 120, this.y - 34); sfx.bad(); this.fail('under'); }
    } else if (this.phase === 'air') {
      const next = this.pending[0];
      if (next !== undefined) {
        const at = this.beatT(next);
        if (this.t > at + WIN.late * this.ease) {
          this.pending.shift();
          const d = this.dunker();
          if (next !== 'slam') {
            this.tricks[next] = 0; this.trick = 0;
            this.say(this.style === 'oop' ? 'DROPPED IT' : this.style === 'over' ? 'CLIPPED HIM' : 'FUMBLED IT', PAL.red, d.x, d.y - d.lift - 34); sfx.bad();
            if (this.style === 'oop') { this.slam = 0; this.pending = []; this.fail('drop'); return; }
          } else { this.slam = 0; this.say('TOO LATE', PAL.red, HOOP.x, RIM_Y - 14); this.fail('clank'); return; }
        }
      }
      if (this.t >= this.airT) {
        if (this.slamAt >= 0) this.doSlam();
        else if (!this.pending.includes('slam')) this.fail('clank');
      }
    } else if (this.phase === 'slam') {
      // a made dunk gets a slow replay, close up, so you see what he did
      if (this.t > 1.3) { this.phase = 'replay'; this.t = 0; this.popups = []; this.bursts = []; }
    } else if (this.phase === 'replay') {
      const hit = this.airT * REPLAY_SLOW;
      if (this.t >= hit && this.t - dt < hit) { this.kick = 1; this.shake = 0.6; this.glow = 1; }
      if (this.t > hit + 1.1) this.finish();
    } else if (this.phase === 'fail') {
      const b = this.ball;
      b.vz -= 220 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.z < 0) { b.z = 0; b.vz = -b.vz * 0.5; b.vx *= 0.7; b.vy *= 0.7; if (b.vz > 25) sfx.bounce(); }
      if (this.failKind === 'under') this.y = Math.max(END_Y + 6, this.y - Math.max(0, 60 - this.t * 90) * dt);
      if (this.t > 1.5) this.finish();
    } else if (this.phase === 'cards') {
      const n = this.cards.length, i = Math.floor((this.t - 0.3) / 0.28);
      if (i >= 0 && i < n && Math.floor((this.t - dt - 0.3) / 0.28) < i) { if (this.cards[i] >= 10) sfx.good(); else sfx.select(); }
      if (this.t > 0.3 + n * 0.28 + 1.1) { this.phase = 'done'; const f = this.cardsDone; this.cardsDone = null; f?.(); }
    }
    // the camera: wide for the run-up, swooping in on the rim while he is in the air, out again for the judges
    const d = this.dunker();
    const air = this.flying || (this.phase === 'slam' && this.t < 0.9) || (this.phase === 'fail' && (this.failKind === 'clank' || this.failKind === 'drop') && this.t < 0.8);
    const tz = this.phase === 'replay' ? (this.flying ? 2.7 : 1.8) : air ? 2.1 : this.phase === 'slam' ? 1.5 : 1;
    const fy = (d.y - d.lift - 10 + RIM_Y) / 2 + TOP;
    const tx = air ? clamp((d.x + HOOP.x) / 2, W / 2 / tz, W - W / 2 / tz) : W / 2;
    const ty = air ? clamp(fy, VIEW_H / 2 / tz, VIEW_H - VIEW_H / 2 / tz) : this.phase === 'slam' ? clamp(TOP + HOOP.y, VIEW_H / 2 / tz, VIEW_H - VIEW_H / 2 / tz) : VIEW_H / 2;
    const k = Math.min(1, dt * 4.5);
    this.cam.z = lerp(this.cam.z, tz, k); this.cam.x = lerp(this.cam.x, tx, k); this.cam.y = lerp(this.cam.y, ty, k);
  }
  private doSlam(): void {
    this.phase = 'slam'; this.t = 0;
    const all = [this.jump, this.slam, ...this.tricks, ...(this.lobbed !== undefined ? [this.lobbed] : [])];
    const flawless = all.every(b => b === 3);
    this.freeze = 0.16; this.shake = flawless ? 1.4 : 1; this.flash = flawless ? 1 : 0.6; this.kick = 1; this.glow = 1;
    sfx.dunk(); sfx.cheer(flawless);
    this.say(flawless ? 'FLAWLESS!' : this.slam === 3 ? 'SLAM!' : 'IT GOES DOWN', flawless ? PAL.yellow : RATE_COLOR[this.slam], HOOP.x, RIM_Y - 16, 2);
    const cols = [PAL.yellow, PAL.white, this.s.colors.primary, this.s.colors.secondary];
    for (let i = 0; i < (flawless ? 42 : 16); i++) this.bursts.push({ x: HOOP.x, y: RIM_Y, vx: (Math.random() - 0.5) * 120, vy: -20 - Math.random() * 80, t: 0, c: cols[i % cols.length] });
  }

  // ---- drawing -------------------------------------------------------------------------------
  private draw(): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = PAL.bg; c.fillRect(0, 0, W, VIEW_H);
    if (!this.s) return;
    this.drawScene();
    // the scene, through the camera
    const z = this.cam.z, sw = W / z, sh = VIEW_H / z;
    c.drawImage(this.scene, this.cam.x - sw / 2, this.cam.y - sh / 2, sw, sh, 0, 0, W, VIEW_H);
    if (this.flash > 0) { c.fillStyle = `rgba(255,255,255,${0.5 * this.flash})`; c.fillRect(0, 0, W, VIEW_H); }
    this.drawHud();
  }
  private drawScene(): void {
    const g = this.sg, J = this.s.colors.primary, T = this.s.colors.secondary;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.court, 0, 0);
    g.translate(0, TOP);
    // the crowd leaves room for the club's banners in the rafters
    drawCrowd(g, this.time, this.phase === 'slam' || this.phase === 'cards' ? 100 : 80, '#ffd23c', '#ffffff', raftersSpan(this.banners, 0).left);
    if (this.shake > 0) g.translate(Math.round((Math.random() - 0.5) * this.shake * 4), Math.round((Math.random() - 0.5) * this.shake * 4));
    this.drawFloor(g);
    // everyone on the floor, back to front, the basket in among them
    const d = this.dunker();
    const actors: Actor[] = [d];
    if (this.style === 'oop') actors.push({ x: MATE_WING.x, y: MATE_WING.y, player: this.s.mate ?? this.s.player, pose: 'shoot', lift: 0, face: -1, armsUp: (this.phase === 'run' && !!this.lobbed) || (this.flying && this.u < 0.25), jersey: J, trim: T });
    if (this.style === 'over') {
      const duck = this.flying ? hump(this.u, 0.1, 0.3, 0.55, 0.75) : 0;
      actors.push({ x: MATE_LANE.x, y: MATE_LANE.y + duck, player: this.s.mate ?? this.s.player, pose: 'defend', lift: 0, up: false, face: 0, jersey: J, trim: T });
    }
    actors.push(...this.judgeActors());
    actors.sort((a, b) => a.y - b.y || (a === d ? 1 : -1));
    let hoop = false;
    for (const a of actors) {
      if (!hoop && a.y >= HOOP.y - 3) { drawHoop(g, this.kick, this.shake * 0.7, this.time, this.glow); hoop = true; }
      if (a === d && this.flying) this.drawTrail(g, this.u);
      this.drawActor(g, a);
      if (a === d && this.flying) this.drawSpinLines(g, a, this.u);
      if (a === d) { const b = this.held(a); if (b) drawBall(g, b.x, b.y, b.z); else if ((this.phase === 'ready' || this.phase === 'run') && this.style !== 'oop') drawBall(g, a.x + 6, a.y, 3 + Math.abs(Math.sin(this.time * 9)) * 7); }
    }
    if (!hoop) drawHoop(g, this.kick, this.shake * 0.7, this.time, this.glow);
    // the lob: in the teammate's hands until it is called for, then up on its own until he catches it
    if (this.style === 'oop' && (this.phase === 'ready' || this.phase === 'run') && !this.lobbed) drawBall(g, MATE_WING.x - 7, MATE_WING.y - 1, 16);
    const lobUp = this.style === 'oop' && ((this.phase === 'run' && !!this.lobbed) || (this.flying && !(this.trick && this.u >= this.trickT / this.airT)));
    if (lobUp) {
      // it climbs while he runs in, and comes down to the catch while he is in the air
      const u0 = this.trickT / this.airT;
      const k = this.phase === 'run' ? 0.4 * clamp((this.lobY - this.y) / (this.lobY - this.jumpY), 0, 1) : 0.4 + 0.6 * clamp(this.u / u0, 0, 1.15);
      const ty = (this.phase === 'run' ? this.jumpY - 12 : this.dunkerY(u0)) - this.liftAt(u0) - 27;
      drawBall(g, lerp(MATE_WING.x - 7, 125, k), lerp(MATE_WING.y - 22, ty, k) - 34 * Math.sin(Math.min(1, k) * Math.PI), 0);
    }
    if (this.ball.free) drawBall(g, this.ball.x, this.ball.y, this.ball.z);
    for (const b of this.bursts) { g.fillStyle = b.c; g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2); }
    this.drawRings(g);
    this.drawCards(g);
  }
  /** The lit lane and the strip to jump from. */
  private drawFloor(g: CanvasRenderingContext2D): void {
    if (this.phase !== 'ready' && this.phase !== 'run') return;
    const e = this.zoneEase, y = this.jumpY;
    g.fillStyle = 'rgba(255,210,60,0.10)'; g.fillRect(108, y - 8, 24, START_Y - y + 12);
    g.globalAlpha = 0.55; g.fillStyle = '#ffa04d'; g.fillRect(102, Math.round(y - ZONE.late * e), 36, Math.round(ZONE.late * e * 2));
    g.globalAlpha = 0.8; g.fillStyle = PAL.white; g.fillRect(102, Math.round(y - ZONE.good * e), 36, Math.round(ZONE.good * e * 2));
    g.globalAlpha = 1; g.fillStyle = PAL.green; g.fillRect(102, Math.round(y - ZONE.perfect * e), 36, Math.round(ZONE.perfect * e * 2));
    if (Math.sin(this.time * 9) > 0 || this.phase === 'ready') drawText(g, 'JUMP', 146, y - 3, PAL.green, { outline: PAL.ink });
    if (this.style === 'oop' && this.lobbed === undefined) {
      // the strip to call for the lob, before the one to jump from
      const ly = this.lobY;
      g.globalAlpha = 0.55; g.fillStyle = '#ffa04d'; g.fillRect(102, Math.round(ly - ZONE.late * e), 36, Math.round(ZONE.late * e * 2));
      g.globalAlpha = 0.8; g.fillStyle = PAL.white; g.fillRect(102, Math.round(ly - ZONE.good * e), 36, Math.round(ZONE.good * e * 2));
      g.globalAlpha = 1; g.fillStyle = '#4dc3ff'; g.fillRect(102, Math.round(ly - ZONE.perfect * e), 36, Math.round(ZONE.perfect * e * 2));
      if (Math.sin(this.time * 9) > 0 || this.phase === 'ready') drawText(g, 'LOB', 146, ly - 3, '#4dc3ff', { outline: PAL.ink });
    }
  }
  /** The rings that close on the trick and on the rim. */
  private drawRings(g: CanvasRenderingContext2D): void {
    if (this.phase !== 'air') return;
    const next = this.pending[0];
    if (next === undefined) return;
    const at = this.beatT(next), left = at - this.t;
    const lead = this.ringLead;
    if (left > lead) return;
    let cx = HOOP.x, cy = RIM_Y + 1, target = 9;
    if (next !== 'slam') {
      const tb = this.trickBeats[next], u = tb.u, y = this.dunkerY(u), lift = this.liftAt(u);
      cx = 120 + tb.dx; cy = y - lift - tb.dy; target = tb.r;
    }
    const r = target + Math.max(0, left / lead) * 20;
    const col = !this.ringCue ? PAL.white : Math.abs(left) <= WIN.perfect * this.ease ? PAL.green : Math.abs(left) <= WIN.good * this.ease ? PAL.white : PAL.yellow;
    const ring = (rr: number, cc: string) => { g.fillStyle = cc; const n = Math.max(16, Math.round(rr * 3.2)); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), 1, 1); } };
    ring(target, 'rgba(255,255,255,0.55)');
    if (left > -WIN.late * this.ease) ring(r, col);
  }
  /** The judges at their table on the baseline, nearest the camera. */
  private judgeActors(): Actor[] {
    // they come out to score it, and only then
    if (this.phase !== 'cards') return [];
    return (this.s.judges ?? []).slice(0, 5).map((p, i) => {
      const raised = this.phase === 'cards' && this.t > 0.3 + i * 0.28;
      return { x: 56 + i * 32, y: JUDGE_Y, player: p, pose: raised ? 'shoot' : 'stand', lift: 0, up: true, face: 0, armsUp: raised, jersey: '#3a3558', trim: '#6b6490' };
    });
  }
  private drawCards(g: CanvasRenderingContext2D): void {
    if (!(this.s.judges?.length) || this.phase !== 'cards') return;
    g.fillStyle = '#1d1a30'; g.fillRect(40, JUDGE_Y - 2, 160, 12);
    g.fillStyle = PAL.yellow; g.fillRect(40, JUDGE_Y - 2, 160, 1);
    this.cards.forEach((v, i) => {
      if (this.t <= 0.3 + i * 0.28) return;
      const x = 56 + i * 32, y = JUDGE_Y - 42;
      g.fillStyle = PAL.ink; g.fillRect(x - 9, y - 1, 18, 14);
      g.fillStyle = v >= 10 ? PAL.yellow : '#f4e9d0'; g.fillRect(x - 8, y, 16, 12);
      drawText(g, String(v), x, y + 3, PAL.ink, { align: 'center' });
    });
  }
  private drawHud(): void {
    const c = this.ctx, how = this.s.keys ? 'SPACE' : 'TAP';
    if (this.phase === 'cards' || this.phase === 'done') return;
    c.fillStyle = 'rgba(11,10,20,0.8)'; c.fillRect(0, 4, W, this.s.label ? 30 : 18);
    drawText(c, this.s.dunk.name, W / 2, 8, PAL.yellow, { align: 'center', outline: PAL.ink });
    if (this.s.label) drawText(c, this.s.label, W / 2, 21, '#cfcaea', { align: 'center', outline: PAL.ink });
    // the beats of this dunk, lit as they come and coloured by how they went
    const oop = this.style === 'oop', calling = oop && this.phase === 'run' && this.lobbed === undefined;
    const beats: [string, Beat | undefined, boolean][] = [];
    if (oop) beats.push(['LOB', this.lobbed, calling]);
    beats.push(['JUMP', this.phase === 'ready' || this.phase === 'run' ? undefined : this.jump, this.phase === 'run' && !calling]);
    this.trickBeats.forEach((tb, i) => beats.push([tb.name, this.tricks[i], this.phase === 'air' && this.pending[0] === i]));
    beats.push(['SLAM', this.phase === 'slam' || this.phase === 'replay' || this.phase === 'fail' || (this.phase === 'air' && !this.pending.includes('slam')) ? this.slam : undefined, this.phase === 'air' && this.pending[0] === 'slam']);
    const bw = beats.length > 3 ? 56 : 64, x0 = W / 2 - (beats.length * bw) / 2, y = VIEW_H - 26;
    beats.forEach(([name, b, live], i) => {
      const x = x0 + i * bw;
      c.fillStyle = 'rgba(11,10,20,0.85)'; c.fillRect(x + 2, y, bw - 4, 18);
      c.fillStyle = b !== undefined ? RATE_COLOR[b] : live ? PAL.yellow : '#3d3966'; c.fillRect(x + 2, y + 16, bw - 4, 2);
      drawText(c, name, x + bw / 2, y + 5, b !== undefined ? RATE_COLOR[b] : live && Math.sin(this.time * 10) > 0 ? PAL.yellow : '#cfcaea', { align: 'center', outline: PAL.ink });
    });
    const prompt = this.phase === 'ready' ? `${how} TO START YOUR RUN`
      : calling ? `${how} ON THE BLUE STRIP FOR THE LOB`
      : this.phase === 'run' ? `${how} ON THE GREEN STRIP`
      : this.phase === 'air' && typeof this.pending[0] === 'number' ? (oop ? `${how} TO CATCH THE LOB` : `${how} WHEN THE RING CLOSES`)
      : this.phase === 'air' && this.pending[0] === 'slam' ? `${how} WHEN THE RING CLOSES ON THE RIM` : '';
    if (prompt) drawText(c, prompt, W / 2, VIEW_H - 42, PAL.white, { align: 'center', outline: PAL.ink });
    if (this.phase === 'replay') {
      // a TV replay: the tag in the corner, the dunk's name along the bottom
      c.fillStyle = 'rgba(11,10,20,0.85)'; c.fillRect(6, 40, 52, 13);
      if (Math.floor(this.time * 3) % 2) { c.fillStyle = PAL.red; c.fillRect(10, 44, 5, 5); }
      drawText(c, 'REPLAY', 19, 44, PAL.white);
      const yb = VIEW_H - 64;
      c.fillStyle = 'rgba(11,10,20,0.88)'; c.fillRect(0, yb, W, 22);
      c.fillStyle = this.s.colors.secondary; c.fillRect(0, yb, W, 2);
      drawText(c, this.s.dunk.name.toUpperCase(), W / 2, yb + 6, PAL.yellow, { align: 'center', outline: PAL.ink, scale: 2 });
      drawText(c, `${how} TO SKIP`, W - 6, 44, '#cfcaea', { align: 'right', outline: PAL.ink });
    }
    for (const p of this.popups) {
      // popups belong to the scene, so they follow the camera
      if (p.t > 0.9 && Math.floor(p.t * 12) % 2) continue;
      const x = (p.x - this.cam.x) * this.cam.z + W / 2, yy = (p.y + TOP - this.cam.y) * this.cam.z + VIEW_H / 2 - p.t * 14;
      drawText(c, p.text, clamp(x, 60, W - 60), clamp(yy, 40, VIEW_H - 60), p.color, { align: 'center', outline: PAL.ink, scale: p.scale });
    }
  }
}
