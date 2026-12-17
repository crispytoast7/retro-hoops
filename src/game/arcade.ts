// The hand-played possession: input, movement, defender AI, the SHOOT button, pull-back passes, drives,
// rebounds. Reads player ratings, returns a list of PlayEvents for the sim to score.
import type { Difficulty, Player } from '../core/types';
import type { PlayEvent, ShotType, UserPossessionOutcome, UserPossessionSetup } from '../core/sim/api';
import { BADGES, badgeOf, hasBadge } from '../core/badges';
import { STAR_OVR } from '../core/org/xp';
import { ovr } from '../core/ratings';
import { POSITIONS } from '../core/types';
import { sfx } from '../audio/sfx';
import { drawText, textWidth } from './font';
import {
  BASE_Y, H, HOOP, PAL, RIM_Z, SIDE_L, SIDE_R, TOP, VIEW_H, W, drawBall, drawCrowd, drawFence, drawHoop, drawPlayer, isThree, makeCourt, raftersSpan, spriteHeight,
  lum, shade,
} from './render';
import type { CourtDesign, Pose, Rafters } from './render';

export interface ArcadeSetup {
  poss: UserPossessionSetup;
  offense: Player[];
  defense: Player[];
  offColors: { primary: string; secondary: string };
  defColors: { primary: string; secondary: string };
  ocStars: number;
  difficulty: Difficulty;
  /** Coach perk ranks that change how possessions play. */
  perks?: { shooting?: number; handles?: number; passing?: number; rim?: number };
  /** Practice mode: no shot clock, no steals or interceptions, slower defenders. */
  practice?: boolean;
  /** Tutorial aids drawn on the court. */
  guide?: Guide;
  /** Playing on a computer: label teammates 1-4 and show key names from the first moment. */
  keys?: boolean;
  /** All-Star weekend: one player alone on the floor, one attempt. `offense[0]` is the contestant. */
  contest?: Contest;
  scenario?: Scenario;
  /** A player chasing a milestone tonight: he gets the ball in the key moments (if he is on the floor). */
  feature?: number;
  /** Consecutive makes this game by player id: hot hands aim steadier and draw a double team. */
  hot?: Record<number, number>;
  /** The team's heat: 1 heating up (everyone aims steadier), 2 on fire (steadier still, flames, a double team on the ball). */
  fire?: 0 | 1 | 2;
  /** Adaptive difficulty, 1 = baseline. Higher: wilder crosshair, quicker hands, faster closeouts. */
  challenge?: number;
}
export type DunkStyle = 'twohand' | 'onehand' | 'reverse' | 'windmill' | 'spin' | 'legs';
/** The three-point contest. (The dunk contest has a stage of its own: see dunkshow.ts.) */
export interface Contest {
  kind: 'three';
  /** Where he stands. */
  x: number; y: number;
  /** Three-point contest: the last ball of a rack is worth two, the one from the logo three. */
  money?: boolean; deep?: boolean;
  /** Three-point contest: the rack this ball is on. He starts at (x, y) and has to get there before he can shoot. */
  rack?: { x: number; y: number };
  /** Three-point contest: seconds left on the clock that runs through the whole contest. */
  clock?: number;
  /** Balls left on this rack, this one included (drawn on the rack). */
  left?: number;
  /** He has made his last two: this one is worth a point more. */
  hot?: boolean;
}
/** The situation a key moment starts from. */
export type Scenario = 'halfcourt' | 'fastbreak' | 'pnr' | 'post' | 'iso' | 'open' | 'lateclock' | 'freethrows' | 'inbound' | 'double' | 'needthree';
export const SCENARIOS: Record<Scenario, { name: string; hint: string }> = {
  halfcourt: { name: 'HALF COURT', hint: 'Run the offense. Find the open man.' },
  fastbreak: { name: 'FAST BREAK', hint: 'Numbers! Push it before the defense gets back.' },
  pnr: { name: 'PICK AND ROLL', hint: 'Use the screen, then hit the roller or pull up.' },
  post: { name: 'POST UP', hint: 'Your big man has it on the block. Score or kick it out.' },
  iso: { name: 'ISOLATION', hint: 'Clear out. Your star, one on one.' },
  open: { name: 'OPEN LOOK', hint: 'He is open. Shoot it before the defender arrives.' },
  lateclock: { name: 'SHOT CLOCK DOWN', hint: 'Seven seconds. Make something happen.' },
  freethrows: { name: 'AT THE LINE', hint: 'Two shots. Hold, then let go when the crosshair is on the rim.' },
  inbound: { name: 'SIDELINE INBOUND', hint: 'Five seconds to get it in. Pass to a cutter.' },
  double: { name: 'DOUBLE TEAM', hint: 'They are sending two at your star. Find the open man.' },
  needthree: { name: 'DOWN THREE', hint: 'A two will not do it. They are guarding the arc tight.' },
};
export interface Guide {
  /** A spot to dribble to; the possession ends when the ball-handler gets there. */
  target?: { x: number; y: number };
  /** Teammate (lineup slot 1-4) to highlight as the pass target. */
  mate?: number;
  /** End the possession as soon as a pass is caught. */
  endOnCatch?: boolean;
  /** Animated finger showing the gesture. */
  demo?: 'hold' | 'drag' | 'tap' | 'flick' | 'faketap' | 'pull' | 'slide';
  /** End the possession as soon as a shot is called off (for the no-shot drill). */
  endOnCancel?: boolean;
  /** Practice normally has no shot clock. This drill runs one, starting from this many seconds. */
  clock?: number;
  /** Practice only: his defender stands right on him (for the pump-fake drill). */
  tight?: boolean;
  /** Practice only (the rebound drill): the first shot misses, and a well-timed jump wins the board. */
  rebound?: boolean;
}
export interface ArcadeResult {
  outcome: UserPossessionOutcome;
  /** Great plays for credits and crowd: 'dunk' 'three' 'perfect' 'buzzer' 'andone' 'ankles' 'oreb' */
  highlights: string[];
  points: number;
  passes: number;
  moves: number;
  /** Reached the tutorial target spot. */
  reached: boolean;
  /** Passes thrown by pulling back off the ball-handler. */
  pulls: number;
  /** Shots called off by sliding off the button (or Escape). */
  cancels: number;
  /** Crossovers that left a defender standing. */
  beats: number;
  /** Field goals in this moment, in order: who shot and whether it went in. */
  shots: { by: number; made: boolean }[];
  /** Timing of the last jump shot: 3 perfect, 2 good, 1 early/late, 0 way off, -1 none taken. */
  quality: number;
  /** A contest attempt: where he ended up, the real seconds it used, and whether the clock ran out on it. */
  at: { x: number; y: number }; elapsed: number; timeUp: boolean;
}
export interface ArcadeTheme { paint: string; accent: string; banners: number; crowdA: string; crowdB: string; wood?: { wood: string; wood2: string; grain: string }; rafters?: Rafters; design?: CourtDesign; fence?: boolean }

// ---- tuning -------------------------------------------------------------------------
/** Game-clock seconds per real second. */
const TIME_SCALE = 1.6;
const DIFF: Record<Difficulty, { aim: number; lag: number; steal: number; dspd: number; make: number; move: number }> = {
  easy:   { aim: 0.78, lag: 0.30, steal: 0.6, dspd: 0.93, make: 0.04, move: 0.1 },
  normal: { aim: 1.0, lag: 0.20, steal: 1.0, dspd: 1.0, make: 0, move: 0 },
  hard:   { aim: 1.25, lag: 0.13, steal: 1.3, dspd: 1.05, make: -0.03, move: -0.08 },
};
// Pull-back passing: touch your player, drag away from the target, release. Shots use the SHOOT button.
const AIM_TOUCH = 15;     // how near the ball-handler a touch must start (a touch anywhere else moves him)
const AIM_MIN = 8;        // px of pull before an aim counts
const AIM_GAIN = 3.3;     // court px thrown per px pulled
const SNAP_MATE = 18;     // an aim this close to a teammate is a pass to him
const SHOT_CONE = 0.82;   // cos 35deg: a pull this well lined up with the hoop may be a lob to a cutter
const MATE_CONE = 0.92;   // cos 23deg: a pull lined up with a teammate is the start of a pass
const LEAD_REACH = 26;    // a pass to a spot needs a teammate who will be this close to it
const AIM_QUICK = 0.18;   // a flick off your player this fast is a move, not a shot
const PUTBACK_RANGE = 48;  // an offensive board this close to the rim can go straight back up
/** Dunks in a row (across games) that went by without the slam cam. */
let dunksWithoutCam = 0;
const PUTBACK_TIME = 0.9;   // seconds (real time) the chance stays open
const AIM_HOLD = 0.22;     // the SHOOT button has to be held this long: a tap is not a shot
const AMP_FLOOR = 9.5;     // the crosshair never swings less than this, so letting go blind is a bad bet for anyone
const FT_HOLD = 0.3;
const CINE_DUR = 2.9;   // real seconds the slam cam runs
const CINE_SLOW = 1.4;  // of which this long in deep slow motion      // a free throw has to be held this long: a tap does not shoot
const R_SWISH = 3.0;      // reticle this close to the rim's centre: nothing but net
const R_RIM = 7.2;        // inside this it may roll in
const R_IRON = 11.5;      // inside this it hits iron; beyond is an airball
const AIM_SLOW = 0.32;    // time slows while you aim...
const AIM_SLOW_T = 1.5;   // ...for this many real seconds
const DRAG_START = 6;         // px before a press becomes a drag
const SWIPE_TIME = 0.24;      // a drag shorter than this, released, is a handles move
const SWIPE_DIST = 16;
const STICK_MAX = 22;         // px of drag for full speed
const MATE_PICK_R = 18;
/** The on-screen shoot button: hold it to aim, let go to shoot. It works from anywhere, corners included. */
const BTN = { x: W - 27, y: H - 27, r: 21 };
const RIM_ZONE = 25;          // auto layup/dunk distance
const BODY = 7;               // handler/defender collision distance

// Named places on the floor the offense uses.
const SLOT = {
  TOP: [120, 165], LS: [70, 160], RS: [170, 160], LW: [38, 120], RW: [202, 120], LC: [18, 46], RC: [222, 46],
  LE: [92, 100], RE: [148, 100], HP: [120, 112], LB: [96, 64], RB: [144, 64], DL: [100, 52], DR: [140, 52],
} as const;
type SlotName = keyof typeof SLOT;
const PERIMETER: SlotName[] = ['TOP', 'LS', 'RS', 'LW', 'RW', 'LC', 'RC'];
const INSIDE: SlotName[] = ['LB', 'RB', 'LE', 'RE', 'HP'];
const PAINT_L = 84, PAINT_R = 156;
/** Starting alignments, by lineup slot PG, SG, SF, PF, C. One is picked each possession. */
const SETS: SlotName[][] = [
  ['TOP', 'RW', 'LW', 'RC', 'LC'],   // five out
  ['TOP', 'RW', 'LW', 'RC', 'LB'],   // four out, one in
  ['TOP', 'RC', 'LC', 'RE', 'LE'],   // horns
  ['RS', 'RC', 'LW', 'HP', 'RB'],    // triangle, right side
  ['LS', 'LW', 'LC', 'HP', 'LB'],    // triangle, left side
  ['TOP', 'RB', 'LB', 'RE', 'LE'],   // box: wings start inside and pop out
  ['TOP', 'RC', 'LC', 'LW', 'HP'],   // spread, big at the high post
  ['RS', 'LS', 'LC', 'RC', 'RB'],    // two-guard front
];
/** A leg of an off-ball route. */
interface Leg { x: number; y: number; speed: number; hold?: number; screen?: boolean }
const STYLE_CALL = { twohand: 'TWO-HAND JAM!', onehand: 'ONE-HAND SLAM!', reverse: 'REVERSE SLAM!', windmill: 'WINDMILL!', spin: '360 SLAM!', legs: 'BETWEEN THE LEGS!' } as const;
const CALLS = {
  move: ['ANKLES!', 'SHOOK!', 'CROSSED UP!', 'SEE YA!'],
  swish: ['SWISH!', 'SPLASH!', 'NOTHING BUT NET!', 'WET!'],
  made: ['BUCKET!', 'GOT IT!', 'COUNT IT!', 'MONEY!'],
  three: ['FROM DEEP!', 'BANG!', 'THREE!', 'DOWNTOWN!'],
  dunk: ['SLAM!', 'THROWDOWN!', 'BOOM!', 'POSTER!'],
  layup: ['LAYUP!', 'TWO!', 'EASY!', 'FINGER ROLL!'],
  miss: ['CLANK!', 'NO GOOD', 'RIMMED OUT', 'OFF THE IRON'],
  air: ['AIRBALL!', 'WAY OFF!', 'NOTHING BUT AIR'],
  glass: ['OFF THE BACKBOARD', 'TOO STRONG!', 'BRICK!'],
  block: ['BLOCKED!', 'REJECTED!', 'SWATTED!'],
  steal: ['STOLEN!', 'PICKED!', 'STRIPPED!'],
  pick: ['INTERCEPTED!', 'PICKED OFF!'],
  board: ['BOARD!', 'SECOND CHANCE!', 'OFFENSIVE BOARD!'],
};
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface Ent {
  p: Player; slot: number; off: boolean;
  x: number; y: number; vx: number; vy: number;
  tx: number; ty: number;
  stun: number; slow: number; run: number; face: number;
  armsUp: number; lift: number;
  /** A short action pose (a pass, a steal, a block) and how long it still shows. */
  act: Pose | null; actT: number;
  /** Off-ball: where he lives when idle, the route he is running, and timers. */
  home: SlotName; route: Leg[]; leg: number; holdT: number; screen: number; wait: number; jitter: number;
}
export type Phase = 'idle' | 'live' | 'pass' | 'charge' | 'shot' | 'finish' | 'rebound' | 'over' | 'ftwait';
interface Popup { text: string; color: string; t: number; scale: number; y: number }

export class Arcade {
  private canvas: HTMLCanvasElement;
  private out: CanvasRenderingContext2D;
  private buf: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private court: HTMLCanvasElement;
  private theme: ArcadeTheme;
  private raf = 0;
  private last = 0;
  private time = 0;
  private crowd = 50;
  private dead = false;

  // possession state
  private phase: Phase = 'idle';
  private s!: ArcadeSetup;
  private diff = DIFF.normal;
  private off: Ent[] = [];
  private def: Ent[] = [];
  private handler = 0;
  private ball = { x: 0, y: 0, z: 0 };
  private lag = { x: 0, y: 0 };
  private clock = 0;
  private startClock = 0;
  private shotClock = 24;
  /** The next whole second (5, 4, 3...) that gets a warning tick. */
  private tickAt = 5;
  /** A clock is running in this possession: the shot clock, or the last seconds of a period (in practice only for its own drill). */
  private get clockOn(): boolean { return this.contest ? this.contest.kind === 'three' && this.contest.clock !== undefined : !this.ftMode && (!this.practice || this.guide?.clock !== undefined); }
  private periodEnds = false;
  private events: PlayEvent[] = [];
  private highlights: string[] = [];
  private points = 0;
  private passes = 0;
  private moves = 0;
  private pk = { shooting: 0, handles: 0, passing: 0, rim: 0 };
  private practice = false;
  private guide: Guide | null = null;
  private reached = false;
  private pulls = 0;
  private cancels = 0;
  private beats = 0;
  private lastQuality = -1;
  private hang = 0;
  private lastPhase: Phase = 'idle';
  /** Called whenever the possession moves to a new phase (for tutorial prompts). */
  onPhase: ((phase: Phase) => void) | null = null;
  private popups: Popup[] = [];
  private shake = 0;
  private netKick = 0;
  private dropping = false;
  private playT = 0;
  private driveReacted = false;
  private scenario: Scenario = 'halfcourt';
  /** Free throws: shots left and made. */
  private ft = { left: 0, made: 0 };
  /** The pass in the air is a lob for a finish at the rim. */
  private lob = false;
  /** Pump fakes thrown this possession (each one fools them less) and the wait before the next. */
  private fakes = 0;
  private fakeCd = 0;
  /** Seconds left to put an offensive rebound straight back up; 0 when there is no chance on. */
  private putback = 0;
  private ftPause = 0;
  private rimShake = 0;
  private rimGlow = 0;
  private sparks: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  private dropT = 0;
  private flash = 0;
  private resolve: ((r: ArcadeResult) => void) | null = null;
  private overT = 0;
  private grace = 0;
  /** When this play started, and when the man with the ball got it: the markers that say who is who. */
  private startAt = 0; private markAt = 0; private markFor = -1;
  private dribbleT = 0;
  private assist: { id: number; t: number } | null = null;
  private dash = { t: 0, cd: 0, x: 0, y: 0 };
  /** Who took the last shot (index into off), for the fist pump and the head going down after a make. */
  private shooter = -1;
  private act(e: Ent, pose: Pose, secs: number): void { e.act = pose; e.actT = secs; }
  // pass
  private pass = { from: 0, to: 0, x0: 0, y0: 0, x1: 0, y1: 0, t: 0, dur: 0, checked: new Set<number>(), stolenBy: -1 };
  // shot
  private aim = { on: false, t: 0, kb: false, ph: 0, kind: 'none' as 'none' | 'shot' | 'pass' | 'lead', mate: -1, tx: 0, ty: 0, wx: 0, wy: 0, amp: 0, armed: false };
  private realDt = 0;
  /** Consecutive makes by each player this game (from earlier key moments). */
  private hot: Record<number, number> = {};
  private doubled = false;
  /** Seconds left to inbound the ball from the sideline (0: not inbounding). */
  private inbound = 0;
  private inboundCount = 0;
  /** Rebound drill: shots still to be missed on purpose. */
  private missLeft = 0;
  /** Who took it out: he may stand out of bounds until the ball has left his hands. */
  private inbounder = -1;
  /** A defender sent to trap the man with the ball, until the ball moves (-1: none). */
  private trap = -1;
  /** Down three late: the defence guards the arc and gives up the paint. */
  private needThree = false;
  private chal = 1;
  private shot = { t: 0, dur: 0, x0: 0, y0: 0, made: false, type: 'mid' as ShotType, quality: 0, blockBy: -1, foul: false, pts: 2, text: '', buzzer: false, x1: 0, y1: 0, arc: 30, z0: 30 };
  /** A missed shot in the air. `crasher` is the man of yours going after it; `jump` is when you tapped (-1: not yet). */
  private reb = { t: 0, dur: 0.6, x0: 0, y0: 0, x1: 0, y1: 0, winner: null as Ent | null, crasher: -1, jump: -1, low: false };
  private slowmo = 1;
  // input
  /** The finger on the shoot button, tracked apart from the one that moves the player. */
  private btn = { down: false, id: -1, cancelled: false };
  /** Slam cam: a slow, zoomed, swinging close-up of a great finish. */
  private cine = { on: false, t: 0, fx: 0, fy: 0, label: '', ball: false };
  /** When this possession last left a defender on the floor (game seconds). */
  private ankleT = -99;
  /** Slam cams so far this game (one Arcade per game), and moments to wait before the next. */
  private cams = 0;
  private camCool = 0;
  private camOk(): boolean { return !this.practice && this.cams < 4 && this.camCool <= 0; }
  private camUsed(): void { this.cams++; this.camCool = 2; }
  /** A slam-cam dunk gets a signature move. */
  private style: '' | DunkStyle = '';
  private contest: Contest | null = null;
  /** Real seconds this contest attempt has been waiting for him to shoot. */
  private contestT = 0;
  /** Three-point contest: he has reached the rack and may shoot; the clock ran out on this ball. */
  private atRack = true;
  private timeUp = false;
  /** Where the dunker has just been, for the after-images. */
  private trail: { x: number; y: number; lift: number; face: number }[] = [];
  private trailT = 0;
  /** How the dunker's body looks this frame: where his hands are, back to the camera, knees tucked. */
  private dunkPose: { hands: { x: number; y: number }[]; up: boolean; offArm?: 'down' | 'out'; tuck: number } | null = null;
  /** Hit stop: real seconds the action holds still on the slam. */
  private freeze = 0;
  private ptr = { down: false, id: -1, x0: 0, y0: 0, x: 0, y: 0, t0: 0, mode: 'none' as 'none' | 'press' | 'drag' | 'mate' | 'aim', mate: -1 };
  private keys = new Set<string>();
  private usedKeys = false;
  private mv = { x: 0, y: 0 };
  onClock: ((clock: number, shotClock: number) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, theme: ArcadeTheme) {
    this.canvas = canvas;
    this.out = canvas.getContext('2d')!;
    this.buf = document.createElement('canvas');
    this.buf.width = W; this.buf.height = VIEW_H;
    this.g = this.buf.getContext('2d')!;
    this.theme = theme;
    this.court = makeCourt(theme.paint, theme.accent, theme.banners, theme.wood, theme.rafters, theme.design);
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('contextmenu', this.noMenu);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    if (import.meta.env.DEV) (window as unknown as { arcade: Arcade }).arcade = this; // for test scripts
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onUp);
    c.removeEventListener('contextmenu', this.noMenu);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
  }

  setCrowd(level: number): void { this.crowd = level; }

  /** Play one possession. Resolves when it is over. */
  play(setup: ArcadeSetup): Promise<ArcadeResult> {
    this.s = setup;
    this.diff = DIFF[setup.difficulty];
    this.crowd = setup.poss.crowd;
    this.pk = { shooting: 0, handles: 0, passing: 0, rim: 0, ...setup.perks };
    this.practice = !!setup.practice;
    this.contest = setup.contest ?? null;
    if (setup.keys) this.usedKeys = true;
    this.guide = setup.guide ?? null;
    this.missLeft = this.guide?.rebound ? 1 : 0;
    this.hot = { ...(setup.hot ?? {}) };
    // the team's heat reads as every man on the floor being that hot
    if (setup.fire) for (const p of setup.offense) this.hot[p.id] = Math.max(this.hot[p.id] ?? 0, setup.fire === 2 ? 3 : 2);
    this.chal = this.practice ? 1 : clamp(setup.challenge ?? 1, 0.5, 2.6);
    this.doubled = false; this.inbound = 0; this.inbounder = -1; this.trap = -1; this.needThree = false;
    this.aim.on = false;
    this.reached = false; this.lastQuality = -1; this.hang = 0;
    this.camCool--;
    this.passes = 0; this.moves = 0; this.pulls = 0; this.cancels = 0; this.beats = 0; this.fakes = 0; this.fakeCd = 0; this.ankleT = -99; this.style = ''; this.trail = []; this.freeze = 0; this.dunkPose = null;
    const mk = (p: Player, slot: number, off: boolean): Ent => ({
      p, slot, off, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, stun: 0, slow: 0, run: -1, face: 0,
      armsUp: 0, lift: 0, act: null, actT: 0, home: 'TOP', route: [], leg: 0, holdT: 0, screen: 0, wait: 0, jitter: Math.random() * 6,
    });
    this.off = setup.offense.slice(0, 5).map((p, i) => mk(p, i, true));
    this.def = setup.defense.slice(0, 5).map((p, i) => mk(p, i, false));
    // a different alignment every trip; practice keeps the simple one so targets stay put
    const set = this.practice ? SETS[0] : SETS[Math.floor(Math.random() * SETS.length)];
    this.off.forEach((e, i) => { e.home = set[i]; const sp = SLOT[e.home]; e.x = sp[0]; e.y = sp[1]; e.tx = e.x; e.ty = e.y; });
    this.playT = 0.5 + Math.random() * 0.8;
    this.driveReacted = false;
    this.handler = 0;
    const h = this.off[0];
    h.x = 120; h.y = 208;
    this.lag = { x: h.x, y: h.y };
    this.def.forEach((d, i) => { const t = this.defTarget(i); d.x = t.x; d.y = t.y; });
    this.ball = { x: h.x, y: h.y, z: 6 };
    this.clock = setup.poss.clock;
    this.startClock = this.clock;
    this.periodEnds = !this.practice && (setup.poss.lastShot || this.clock <= 24);
    this.shotClock = this.guide?.clock ?? Math.min(24, this.clock);
    this.tickAt = 5;
    this.events = []; this.highlights = []; this.points = 0;
    this.dropping = false;
    this.popups = []; this.assist = null; this.dribbleT = 0;
    this.dash = { t: 0, cd: 0, x: 0, y: 0 };
    this.grace = 0.9;
    this.slowmo = 1;
    this.ptr.down = false; this.ptr.mode = 'none';
    this.mv = { x: 0, y: 0 };
    this.phase = 'live';
    this.startAt = this.time; this.markFor = -1;
    this.setupScenario(this.practice && setup.scenario !== 'freethrows' ? 'halfcourt' : setup.scenario ?? 'halfcourt');
    // a milestone chase: he takes the place of whoever had the ball, so the play is the same, only it is his
    const fi = setup.feature !== undefined && !this.practice && !setup.contest && this.scenario !== 'freethrows' ? this.off.findIndex(e => e.p.id === setup.feature) : -1;
    if (fi >= 0 && fi !== this.handler) { const a = this.off[fi], h = this.off[this.handler]; [a.p, h.p] = [h.p, a.p]; }
    if (this.contest) {
      // alone on the floor: everyone else is kept out of sight and out of the play
      const c = this.contest;
      this.ft = { left: 0, made: 0 }; this.handler = 0; this.periodEnds = false; this.contestT = 0;
      [...this.off.slice(1), ...this.def].forEach(e => { e.x = -999; e.y = -999; e.tx = -999; e.ty = -999; e.vx = 0; e.vy = 0; e.route = []; });
      const me = this.off[0];
      me.x = c.x; me.y = c.y; me.tx = c.x; me.ty = c.y; me.vx = 0; me.vy = 0; me.route = [];
      this.lag = { x: c.x, y: c.y }; this.ball = { x: c.x, y: c.y, z: 8 };
      this.timeUp = false;
      this.atRack = !c.rack || Math.hypot(c.rack.x - c.x, c.rack.y - c.y) < 7;
      if (c.clock !== undefined) { this.shotClock = c.clock; this.tickAt = Math.min(5, Math.ceil(c.clock) - 1); }
      if (c.deep) this.popup('FROM THE LOGO: WORTH 3', PAL.yellow, 1, 150);
      else if (c.money) this.popup('MONEY BALL: WORTH 2', PAL.yellow, 1, 150);
      else if (!this.atRack) this.popup('RUN TO THE NEXT RACK', PAL.white, 1, 150);
    }
    if (setup.poss.lastShot) this.popup('LAST SHOT!', PAL.yellow, 2);
    else if (setup.poss.clutch) this.popup('CLUTCH TIME', PAL.yellow, 2);
    return new Promise(res => { this.resolve = res; });
  }

  // ---- input ------------------------------------------------------------------------
  private toLogical(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * VIEW_H - TOP };
  }
  private noMenu = (e: Event) => e.preventDefault();
  private onDown = (e: PointerEvent) => {
    const p = this.toLogical(e);
    if (this.phase === 'rebound') { e.preventDefault(); this.crash(); return; }
    if (!this.btn.down && (this.phase === 'live' || this.phase === 'charge') && Math.hypot(p.x - BTN.x, p.y - BTN.y) <= BTN.r + 3) {
      e.preventDefault();
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* not supported */ }
      this.btn = { down: true, id: e.pointerId, cancelled: false };
      if (this.phase === 'live' && this.putback > 0) this.doPutback();
      else if (this.phase === 'live') this.startAim(true);
      return;
    }
    if (this.ptr.down) return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    Object.assign(this.ptr, { down: true, id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, t0: this.time, mode: 'press', mate: -1 });
    if (this.phase === 'live') {
      const hh = this.off[this.handler];
      // at the line, a press anywhere on the court also aims the free throw. (There is no pull-back pass any more:
      // a touch on your own player is just the start of a dribble.)
      if (this.ftMode) { this.ptr.mode = 'aim'; this.startAim(false); return; }
      void hh;
      let best = -1, bd = MATE_PICK_R;
      this.off.forEach((m, i) => {
        if (i === this.handler) return;
        const d = Math.hypot(p.x - m.x, p.y - (m.y - 12));
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0) { this.ptr.mode = 'mate'; this.ptr.mate = best; }
    }
  };
  private onMove = (e: PointerEvent) => {
    if (this.btn.down && e.pointerId === this.btn.id) {
      // slide off the button to call the shot off
      const p = this.toLogical(e);
      if (this.phase === 'charge' && this.aim.kb && !this.ftMode && Math.hypot(p.x - BTN.x, p.y - BTN.y) > BTN.r + 12) { this.btn.cancelled = true; this.cancelAim(); }
      return;
    }
    if (!this.ptr.down || e.pointerId !== this.ptr.id) return;
    const p = this.toLogical(e);
    this.ptr.x = p.x; this.ptr.y = p.y;
    const moved = Math.hypot(p.x - this.ptr.x0, p.y - this.ptr.y0);
    if (this.ptr.mode === 'press' && this.phase === 'live' && moved > DRAG_START) this.ptr.mode = 'drag';
  };
  private onUp = (e: PointerEvent) => {
    if (this.btn.down && e.pointerId === this.btn.id) {
      this.btn.down = false;
      if (this.phase === 'charge' && this.aim.kb && !this.btn.cancelled) this.releaseAim();
      return;
    }
    if (!this.ptr.down || e.pointerId !== this.ptr.id) return;
    const pt = this.ptr;
    pt.down = false;
    const dx = pt.x - pt.x0, dy = pt.y - pt.y0, d = Math.hypot(dx, dy);
    if (this.phase === 'charge') { if (!this.aim.kb) this.releaseAim(); } // a button or key aim ends with its own release
    else if (this.phase === 'live') {
      if (this.ftMode) { /* only the shot */ }
      else if (pt.mode === 'mate' && pt.mate >= 0) this.startPass(pt.mate);
      else if (pt.mode === 'drag' && this.time - pt.t0 < SWIPE_TIME && d > SWIPE_DIST) this.startDash(dx / d, dy / d);
    }
    pt.mode = 'none';
  };
  private onKey = (e: KeyboardEvent) => {
    if (this.phase === 'idle') return;
    const k = e.key.toLowerCase();
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    this.usedKeys = true;
    this.keys.add(k);
    // aiming with Space: Escape or a direction key calls it off
    if (this.phase === 'charge' && this.aim.kb && !this.ftMode && (k === 'escape' || ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k))) { this.keyCancelled = true; this.cancelAim(); return; }
    if (this.phase === 'rebound' && k === ' ') { this.crash(); return; }
    if (this.phase !== 'live') return;
    if (this.ftMode && k !== ' ') return;
    if (k === ' ' && this.putback > 0) this.doPutback();
    else if (k === ' ') this.startAim(true);
    else if (k === 'shift' || k === 'x') {
      const m = this.keyVec();
      if (m.x || m.y) this.startDash(m.x, m.y);
    } else if (k >= '1' && k <= '4') {
      const mates = this.off.map((_, i) => i).filter(i => i !== this.handler);
      this.startPass(mates[Number(k) - 1]);
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.delete(k);
    if (k === ' ' && this.phase === 'charge' && !this.keyCancelled) this.releaseAim();
    if (k === ' ') this.keyCancelled = false;
  }
  private keyCancelled = false;
  /** Call the shot off: he keeps the ball and you play on. */
  private cancelAim(): void {
    if (this.phase !== 'charge') return;
    this.aim.on = false; this.aim.kind = 'none';
    this.slowmo = 1;
    this.phase = 'live';
    this.cancels++;
    if (this.guide?.endOnCancel) { this.popup('NO SHOT. GOOD!', PAL.green, 2); sfx.good(); this.end(0.9); return; }
    this.popup('NO SHOT', '#c8c8d8', 1, 150);
  };
  private keyVec(): { x: number; y: number } {
    const K = this.keys;
    let x = 0, y = 0;
    if (K.has('arrowleft') || K.has('a')) x -= 1;
    if (K.has('arrowright') || K.has('d')) x += 1;
    if (K.has('arrowup') || K.has('w')) y -= 1;
    if (K.has('arrowdown') || K.has('s')) y += 1;
    const d = Math.hypot(x, y);
    return d ? { x: x / d, y: y / d } : { x: 0, y: 0 };
  }

  // ---- helpers ----------------------------------------------------------------------
  private popup(text: string, color: string, scale = 2, y = 128): void {
    for (const p of this.popups) p.y -= 14;
    this.popups.push({ text, color, t: 0, scale, y });
  }
  private speed(e: Ent): number { return 30 + 30 * (e.p.ratings.spd / 100); }
  private nearestDef(x: number, y: number, live = true): { d: number; e: Ent | null } {
    let bd = 1e9, be: Ent | null = null;
    for (const d of this.def) {
      if (live && d.stun > 0) continue;
      const dd = Math.hypot(d.x - x, d.y - y);
      if (dd < bd) { bd = dd; be = d; }
    }
    return { d: bd, e: be };
  }
  /** 0 = wide open, 1 = smothered. Counts only defenders roughly between shooter and hoop or very close. */
  private contestAt(e: Ent): { c: number; by: Ent | null } {
    let c = 0, by: Ent | null = null;
    for (const d of this.def) {
      if (d.stun > 0) continue;
      const dist = Math.hypot(d.x - e.x, d.y - e.y);
      if (dist > 28) continue;
      const v = Math.min(1, clamp(1 - (dist - 7) / 19, 0, 1) * (0.55 + 0.45 * d.p.ratings.def / 100) * (hasBadge(d.p, 'lockdown') ? 1.2 : 1));
      if (v > c) { c = v; by = d; }
    }
    return { c, by };
  }
  private defTarget(i: number): { x: number; y: number } {
    const man = this.off[i];
    const h = this.off[this.handler];
    if (i === this.handler && this.phase !== 'pass') {
      const dx = HOOP.x - this.lag.x, dy = HOOP.y - this.lag.y, d = Math.hypot(dx, dy) || 1;
      // in practice he stands off so the first shots are open
      const gap = Math.min(this.practice && !this.guide?.tight ? 26 : 13, d * 0.6);
      return { x: this.lag.x + (dx / d) * gap, y: this.lag.y + (dy / d) * gap };
    }
    // a called double team: this man leaves his own to trap the ball until it moves
    if (this.trap === i && this.phase !== 'pass') {
      const dx = this.def[i].x - h.x, dy = this.def[i].y - h.y, d = Math.hypot(dx, dy) || 1;
      if (!this.doubled && d < 40) { this.doubled = true; this.popup('DOUBLE TEAM!', PAL.red, 2); }
      return { x: h.x + (dx / d) * 9, y: h.y + (dy / d) * 9 };
    }
    // down three: stay glued to shooters on the arc instead of helping inside
    if (this.needThree && this.phase !== 'pass' && isThree(man.x, man.y)) return { x: man.x + (HOOP.x - man.x) * 0.08, y: man.y + (HOOP.y - man.y) * 0.08 };
    // a hot hand draws a second defender, which leaves somebody open
    if (this.phase !== 'pass' && !this.practice && (this.hot[h.p.id] ?? 0) >= 3 && this.doubler() === i) {
      const dx = this.def[i].x - h.x, dy = this.def[i].y - h.y, d = Math.hypot(dx, dy) || 1;
      if (!this.doubled && d < 40) { this.doubled = true; this.popup('DOUBLE TEAM!', PAL.red, 2); }
      return { x: h.x + (dx / d) * 9, y: h.y + (dy / d) * 9 };
    }
    // off ball: sag toward the hoop and a little toward the ball
    let x = man.x + (HOOP.x - man.x) * 0.26 + (this.ball.x - man.x) * 0.1;
    let y = man.y + (HOOP.y - man.y) * 0.26 + (this.ball.y - man.y) * 0.1;
    const hd = Math.hypot(h.x - HOOP.x, h.y - HOOP.y);
    if (this.phase !== 'pass' && hd < 85) {
      // help: on-ball defender beaten or stunned -> nearest help steps into the lane
      const on = this.def[this.handler];
      const beaten = on.stun > 0 || Math.hypot(on.x - HOOP.x, on.y - HOOP.y) > hd + 4;
      if (beaten && this.helper() === i) {
        const dx = HOOP.x - h.x, dy = HOOP.y - h.y, d = Math.hypot(dx, dy) || 1;
        const step = Math.min(16, d * 0.55);
        return { x: h.x + (dx / d) * step, y: h.y + (dy / d) * step };
      }
      if (i === 4 && hd < 60) { // rim protector shades over
        x = x * 0.45 + (HOOP.x + (h.x - HOOP.x) * 0.3) * 0.55;
        y = y * 0.45 + (HOOP.y + (h.y - HOOP.y) * 0.3 + 4) * 0.55;
      }
    }
    return { x, y };
  }
  /** The off-ball defender nearest the ball: the one who comes to double. */
  private doubler(): number {
    const h = this.off[this.handler];
    let best = -1, bd = 1e9;
    this.def.forEach((d, i) => {
      if (i === this.handler || d.stun > 0) return;
      const dd = Math.hypot(d.x - h.x, d.y - h.y);
      if (dd < bd) { bd = dd; best = i; }
    });
    return bd < 90 ? best : -1;
  }
  private helper(): number {
    const h = this.off[this.handler];
    const px = h.x + (HOOP.x - h.x) * 0.5, py = h.y + (HOOP.y - h.y) * 0.5;
    let best = -1, bd = 1e9;
    this.def.forEach((d, i) => {
      if (i === this.handler || d.stun > 0) return;
      const dd = Math.hypot(d.x - px, d.y - py);
      if (dd < bd) { bd = dd; best = i; }
    });
    return bd < 60 ? best : -1;
  }

  // ---- actions ----------------------------------------------------------------------
  private startDash(dx: number, dy: number): void {
    if (this.dash.cd > 0 || this.phase !== 'live' || this.contest) return;
    // out of bounds he cannot dribble in: the ball has to be passed
    if (this.inbound > 0) { if (!this.popups.some(p => p.text === 'PASS IT IN')) this.popup('PASS IT IN', PAL.yellow, 1); return; }
    const h = this.off[this.handler];
    const hnd = h.p.ratings.hnd / 100;
    this.dash = { t: 0.2, cd: 0.85, x: dx, y: dy };
    this.moves++;
    sfx.move();
    const on = this.nearestDef(h.x, h.y);
    if (on.e && on.d < 24) {
      // an Ankle Breaker's move nearly always works; a Lockdown defender is hard to shake
      const breaker = hasBadge(h.p, 'handles'), locked = hasBadge(on.e.p, 'lockdown');
      const p = clamp(0.3 + 0.6 * hnd - 0.28 * (on.e.p.ratings.def / 100) + this.diff.move + 0.06 * this.pk.handles + (this.practice ? 0.5 : 0) + (breaker ? 0.3 : 0) - (locked ? 0.22 : 0), 0.1, breaker ? 0.98 : 0.95);
      if (this.practice || Math.random() < p) {
        this.beats++;
        on.e.stun = 0.5 + 0.5 * hnd + (breaker ? 0.35 : 0);
        const away = (dx * (HOOP.x - h.x) + dy * (HOOP.y - h.y)) / (Math.hypot(HOOP.x - h.x, HOOP.y - h.y) || 1) < -0.45;
        this.popup(away ? 'STEP BACK!' : pick(CALLS.move), PAL.yellow, 2);
        this.highlights.push('ankles');
        this.ankleT = this.time;
        this.crowd = Math.min(100, this.crowd + 4);
      } else {
        h.slow = 0.45;
        this.dash.t = 0.1;
        if (!this.practice && on.d < 12 && this.grace <= 0 && Math.random() < (0.08 + 0.3 * (1 - hnd)) * this.diff.steal * (1 - 0.06 * this.pk.handles)) this.turnover('steal', on.e);
      }
    }
  }

  private startPass(to: number): void {
    if (this.phase !== 'live' || this.contest || to === undefined || to < 0 || to === this.handler) return;
    const from = this.off[this.handler], tgt = this.off[to];
    const pas = from.p.ratings.pas / 100;
    const spd = (105 + 115 * pas) * (1 + 0.03 * this.s.ocStars) * (1 + 0.08 * this.pk.passing) * (hasBadge(from.p, 'dimer') ? 1.22 : 1);
    this.passes++;
    this.afterPass(from);
    // a pass to a man cutting at the rim is a lob
    this.lob = Math.hypot(tgt.x - HOOP.x, tgt.y - HOOP.y) < 46 && Math.hypot(from.x - HOOP.x, from.y - HOOP.y) > 58 && (tgt.route.length > 0 || Math.hypot(tgt.vx, tgt.vy) > 12);
    const dist = Math.hypot(tgt.x - from.x, tgt.y - from.y);
    const dur = Math.max(0.12, dist / spd);
    // lead the receiver, with a little error for poor passers
    const err = (1 - pas) * dist * 0.06;
    const x1 = tgt.x + tgt.vx * dur * 0.8 + (Math.random() - 0.5) * err;
    const y1 = tgt.y + tgt.vy * dur * 0.8 + (Math.random() - 0.5) * err;
    this.pass = { from: this.handler, to, x0: from.x, y0: from.y, x1, y1, t: 0, dur, checked: new Set(), stolenBy: -1 };
    this.act(from, 'pass', 0.3);
    this.phase = 'pass';
    sfx.pass();
  }

  // ---- pull-back aiming --------------------------------------------------------------
  /** A tap on SHOOT: he shows the ball. A defender close enough to care may leave his feet. */
  private pumpFake(): void {
    if (this.phase !== 'live' || this.fakeCd > 0) return;
    const h = this.off[this.handler];
    this.fakeCd = 0.8; this.fakes++; this.moves++;
    h.armsUp = 0.32; h.lift = 2; h.vx = 0; h.vy = 0; h.slow = Math.max(h.slow, 0.2);
    sfx.move();
    const on = this.nearestDef(h.x, h.y);
    if (!on.e || on.d > 26) return; // nobody near enough to fool
    // shooters sell it, good defenders stay down, and the same trick works less each time
    const p = clamp(0.58 + 0.4 * (h.p.ratings.sht / 100) - 0.4 * (on.e.p.ratings.def / 100) - (this.practice ? 0 : 0.22 * (this.fakes - 1)) + this.diff.move + (this.practice ? 0.4 : 0) - (hasBadge(on.e.p, 'lockdown') ? 0.25 : 0), 0.06, 0.85) / Math.sqrt(this.chal);
    // in a drill the lesson always lands: he bites every time
    if (this.practice || Math.random() < p) {
      on.e.stun = 0.75; on.e.lift = 9; on.e.armsUp = 0.5;
      this.popup('SENT FLYING!', PAL.green, 2); sfx.good();
      this.highlights.push('fake'); this.crowd = Math.min(100, this.crowd + 3);
      this.ankleT = this.time;
    } else this.popup('NOT FOOLED', '#c8c8d8', 1, 150);
  }
  /** Who comes down with a missed shot: whoever is close and can rebound, the defence a little favoured. A well-timed jump by your man swings it. */
  private settleRebound(): Ent {
    const rb = this.reb, all = [...this.off, ...this.def];
    const err = rb.jump < 0 ? 9 : Math.abs(rb.jump - rb.dur);
    if (this.guide?.rebound) {
      // the drill: a good jump always wins it, anything else loses it to the nearest defender
      if (rb.jump >= 0) this.popup(err <= 0.1 ? 'PERFECT JUMP!' : err <= 0.22 ? 'GOOD JUMP' : rb.jump < rb.dur ? 'TOO EARLY' : 'TOO LATE', err <= 0.22 ? PAL.green : '#ffa04d', 1, rb.y1 - 24);
      else this.popup('NO JUMP', '#ffa04d', 1, rb.y1 - 24);
      if (err <= 0.22) return this.off[rb.crasher];
      return this.def.reduce((a, b) => (Math.hypot(b.x - rb.x1, b.y - rb.y1) < Math.hypot(a.x - rb.x1, a.y - rb.y1) ? b : a));
    }
    const timing = err <= 0.1 ? 6 : err <= 0.22 ? 3 : rb.jump < 0 ? 1 : 0.7; // a jump far too early is worse than none
    if (rb.jump >= 0) this.popup(err <= 0.1 ? 'PERFECT JUMP!' : err <= 0.22 ? 'GOOD JUMP' : rb.jump < rb.dur ? 'TOO EARLY' : 'TOO LATE', err <= 0.1 ? PAL.green : err <= 0.22 ? PAL.white : '#ffa04d', 1, rb.y1 - 24);
    const ws = all.map(e => {
      const d = Math.hypot(e.x - rb.x1, e.y - rb.y1);
      const r = e.p.ratings.reb / 100;
      const mine = e === this.off[rb.crasher];
      // your man crashing in counts as close if he is anywhere near it: he is flying in, not standing
      const dd = mine && rb.jump >= 0 ? Math.max(0, d - 18) : d;
      let w = r * r * (1 / (1 + (dd / 24) ** 2)) * (e.off ? 1 : 2.1) * (e.stun > 0 ? 0.3 : 1) * (hasBadge(e.p, 'glass') ? 1.9 : 1) + 0.002;
      if (mine) w *= timing;
      return w;
    });
    let roll = Math.random() * ws.reduce((s, v) => s + v, 0), wi = 0;
    for (; wi < ws.length - 1; wi++) { roll -= ws[wi]; if (roll < 0) break; }
    return all[wi];
  }
  /** You tapped while a miss was in the air: your man goes up for it. */
  private crash(): void {
    const rb = this.reb;
    if (this.phase !== 'rebound' || rb.jump >= 0 || rb.t < 0.12) return;
    rb.jump = rb.t;
    const c = this.off[rb.crasher];
    if (c) { c.lift = 9; c.armsUp = 0.5; }
    sfx.move();
  }
  /** Straight back up off an offensive rebound: a dunk for a finisher, a tip-in for anyone else. */
  private doPutback(): void {
    if (this.phase !== 'live' || this.putback <= 0) return;
    this.putback = 0; this.slowmo = 1;
    this.popup('PUTBACK!', PAL.yellow, 2); this.highlights.push('putback');
    this.finishAtRim(true);
  }
  private startAim(kb: boolean): void {
    if (this.phase !== 'live') return;
    if (this.contest?.kind === 'three' && !this.atRack) { if (!this.popups.some(p => p.text === 'GET TO THE RACK')) this.popup('GET TO THE RACK', PAL.yellow, 1); return; }
    if (this.inbound > 0) { if (!this.popups.some(p => p.text === 'PASS IT IN')) this.popup('PASS IT IN', PAL.yellow, 1); return; }
    this.putback = 0;
    const h = this.off[this.handler];
    h.vx = 0; h.vy = 0;
    // it starts out wide, left or right, so an instant release is a miss and the shot has to be timed
    this.aim = { on: true, t: 0, kb, ph: (Math.random() < 0.5 ? 0.5 : 1.5) * Math.PI + (Math.random() - 0.5) * 0.9, kind: 'none', mate: -1, tx: h.x, ty: h.y, wx: 0, wy: 0, amp: 0, armed: false };
    this.phase = 'charge';
  }
  /** How far the reticle wanders: steadier for good shooters, wilder from deep or under pressure. */
  private aimWobble(h: Ent): { amp: number; w: number } {
    const sht = h.p.ratings.sht / 100;
    const k = Math.pow(this.chal, 0.9), kw = 1 + 0.3 * (this.chal - 1);
    // wide enough that letting go without looking misses more often than not, slow enough to time
    // a Sniper's crosshair swings a fifth less, from anywhere
    const sn = hasBadge(h.p, 'sniper') ? 0.8 : 1;
    if (this.ftMode) return { amp: Math.max(AMP_FLOOR, 11 * (1.45 - 0.85 * sht)) * this.diff.aim * k * sn, w: (3.4 + 2.6 * (1 - sht)) * kw };
    const dist = Math.hypot(h.x - HOOP.x, h.y - HOOP.y);
    const distK = dist > 135 ? 2 : isThree(h.x, h.y) ? 1.25 : dist < 45 ? 0.8 : 1;
    const { c } = this.contestAt(h);
    const heat = this.hot[h.p.id] ?? 0;
    // ratings, perks and a hot hand tighten the swing, but only down to the floor; past that they slow it
    const ease = (1 - 0.07 * this.pk.shooting) * (1 - 0.03 * this.s.ocStars) * (heat >= 3 ? 0.7 : heat === 2 ? 0.85 : 1);
    const raw = 10.5 * distK * (1.45 - 0.9 * sht) * (1 + c) * ease;
    const amp = Math.max(AMP_FLOOR, raw) * this.diff.aim * k * (this.practice ? 0.6 : 1) * sn;
    const slow = raw < AMP_FLOOR ? 0.75 + 0.25 * (raw / AMP_FLOOR) : 1;
    return { amp, w: (4 + 4.5 * (1 - sht)) * (1 + 0.35 * c) * kw * slow };
  }
  /** Work out what the current pull is aimed at. Runs every frame while aiming, in real time. */
  private updateAim(): void {
    const a = this.aim, h = this.off[this.handler];
    a.t += this.realDt;
    this.slowmo = a.t < AIM_SLOW_T / Math.max(1, this.chal) ? AIM_SLOW : 1;
    let kind: typeof a.kind = 'none', tx = h.x, ty = h.y, mate = -1;
    if (a.kb || this.ftMode) { kind = 'shot'; tx = HOOP.x; ty = HOOP.y; }
    else {
      const px = this.ptr.x0 - this.ptr.x, py = this.ptr.y0 - this.ptr.y, pull = Math.hypot(px, py);
      if (pull >= AIM_MIN) {
        tx = h.x + px * AIM_GAIN; ty = h.y + py * AIM_GAIN;
        // how well the pull lines up with the hoop, and with the best-placed teammate
        const lined = (x: number, y: number) => { const d = Math.hypot(x - h.x, y - h.y) || 1; return (px * (x - h.x) + py * (y - h.y)) / (pull * d); };
        const atHoop = lined(HOOP.x, HOOP.y);
        if (!a.armed) {
          // first read of the gesture: a drag that points at nothing was meant as a dribble
          const atMate = this.off.reduce((best, m, i) => (i === this.handler ? best : Math.max(best, lined(m.x, m.y))), -1);
          if (atHoop < SHOT_CONE && atMate < MATE_CONE) {
            a.on = false; this.slowmo = 1; this.phase = 'live'; this.ptr.mode = 'drag';
            if (this.guide?.demo === 'pull') this.popup('PULL THE OTHER WAY', PAL.yellow, 1, 150);
            return;
          }
          a.armed = true;
        }
        // pulling back throws passes only: shots belong to the SHOOT button, so a drag can never shoot by accident
        {
          const pas = h.p.ratings.pas / 100, spd = 105 + 115 * pas;
          let bd = SNAP_MATE, reach = 1e9;
          this.off.forEach((m, i) => {
            if (i === this.handler) return;
            const tf = Math.hypot(m.x - h.x, m.y - h.y) / spd;
            const d = Math.hypot(tx - (m.x + m.vx * tf * 0.8), ty - (m.y + m.vy * tf * 0.8));
            if (d < bd) { bd = d; mate = i; }
            reach = Math.min(reach, d);
          });
          const inBounds = tx > SIDE_L + 4 && tx < SIDE_R - 4 && ty > BASE_Y + 4;
          if (mate >= 0) kind = 'pass';
          // a spot someone can run onto is a lead pass (at the rim, a lob); a pull at nothing throws nothing
          else if (reach < LEAD_REACH && inBounds) kind = 'lead';
          else { kind = 'none'; tx = h.x; ty = h.y; }
        }
      }
    }
    a.kind = kind; a.mate = mate; a.tx = tx; a.ty = ty;
    if (kind === 'shot') {
      const wob = this.aimWobble(h);
      a.amp = wob.amp;
      // a defender in your face also drags the whole pattern off the rim, so even perfect timing
      // on a smothered shot usually finds iron, not the centre
      const push = this.ftMode ? 0 : this.contestAt(h).c * 5;
      a.wx = wob.amp * Math.sin(wob.w * a.t + a.ph) + push * Math.cos(0.9 * a.t + a.ph);
      a.wy = wob.amp * 0.62 * Math.sin(wob.w * 1.63 * a.t + 1.3 + a.ph) + push * 0.62 * Math.sin(0.9 * a.t + a.ph);
    } else { a.wx = 0; a.wy = 0; }
  }
  private releaseAim(): void {
    if (this.phase !== 'charge') return;
    const a = this.aim;
    a.on = false;
    this.slowmo = 1;
    if (a.kind === 'none') { this.phase = 'live'; return; }
    if (a.kb && !this.ftMode && a.t < AIM_HOLD) { this.phase = 'live'; this.pumpFake(); return; } // a tap is a shot fake
    if (this.ftMode && a.t < FT_HOLD) { this.phase = 'live'; this.popup('HOLD, THEN LET GO', PAL.white, 1, 150); return; }
    if (!a.kb && !this.ftMode && a.t < AIM_QUICK) {
      // too fast to have been aimed: it was a flick, so make the move in the direction he flicked
      this.phase = 'live';
      const dx = this.ptr.x - this.ptr.x0, dy = this.ptr.y - this.ptr.y0, d = Math.hypot(dx, dy);
      if (d > SWIPE_DIST) this.startDash(dx / d, dy / d);
      return;
    }
    if (a.kind === 'shot') { this.shootAimed(); return; }
    this.phase = 'live';
    this.pulls++;
    if (a.kind === 'pass') this.startPass(a.mate);
    else this.startLead(a.tx, a.ty);
  }
  /** The shot goes where the reticle was. No dice: on the centre is a swish, on the rim may roll in. */
  private shootAimed(): void {
    const a = this.aim, h = this.off[this.handler];
    const d = Math.hypot(a.wx, a.wy);
    const q = d <= R_SWISH ? 3 : d <= R_RIM ? 2 : d <= R_IRON ? 1 : 0;
    this.lastQuality = q;
    let made = q === 3 || (q === 2 && Math.random() < 1 - 0.8 * ((d - R_SWISH) / (R_RIM - R_SWISH)));
    if (this.missLeft > 0) { made = false; this.missLeft--; } // the rebound drill needs a miss
    if (q === 3) { sfx.perfect(); this.highlights.push('perfect'); }
    this.popup(['WAY OFF', 'OFF THE MARK', 'ON THE RIM', 'DEAD CENTER!'][q], [PAL.red, '#ffa04d', PAL.white, PAL.green][q], 1, h.y - 46);
    if (this.ftMode) { this.launch(h, made, 'mid', 1, q, -1, false, a.wx, a.wy); return; }
    const three = isThree(h.x, h.y);
    const { c, by } = this.contestAt(h);
    let blockBy = -1, foul = false;
    // smothered shots can be swatted, whatever the aim
    if (by && c > 0.78 && Math.random() < 0.08 + 0.2 * (by.p.ratings.def / 100)) { blockBy = by.p.id; made = false; }
    // nobody fouls in practice (the tutorial is for learning the shot, not the free-throw line)
    if (by && c > 0.6 && blockBy < 0 && !this.practice && !this.contest && Math.random() < 0.05) foul = true;
    this.launch(h, made, three ? 'three' : 'mid', three ? 3 : 2, q, blockBy, foul, a.wx, a.wy);
    // crossed him up and buried it: now and then that gets the slam cam too, following the ball
    if (made && blockBy < 0 && this.time - this.ankleT < 3 && this.camOk() && Math.random() < (three ? 0.2 : 0.12)) {
      this.camUsed();
      this.cine = { on: true, t: 0, fx: (h.x + HOOP.x) / 2, fy: TOP + (h.y + HOOP.y - RIM_Z) / 2, label: three ? 'COLD BLOODED' : 'ANKLES BROKEN', ball: true };
      sfx.whoosh();
    }
  }
  /** A pass thrown to a spot: the nearest teammate runs onto it. */
  private startLead(x: number, y: number): void {
    if (this.phase !== 'live') return;
    const from = this.off[this.handler];
    const pas = from.p.ratings.pas / 100;
    const spd = (105 + 115 * pas) * (1 + 0.03 * this.s.ocStars) * (1 + 0.08 * this.pk.passing) * (hasBadge(from.p, 'dimer') ? 1.22 : 1);
    const dur = Math.max(0.12, Math.hypot(x - from.x, y - from.y) / spd);
    let to = -1, bd = 1e9;
    this.off.forEach((m, i) => {
      if (i === this.handler) return;
      const d = Math.hypot(x - (m.x + m.vx * dur * 0.6), y - (m.y + m.vy * dur * 0.6));
      if (d < bd) { bd = d; to = i; }
    });
    if (to < 0) return;
    this.passes++;
    this.afterPass(from);
    const tgt = this.off[to];
    tgt.route = []; tgt.screen = 0;
    this.lob = Math.hypot(x - HOOP.x, y - HOOP.y) < 34 && Math.hypot(from.x - HOOP.x, from.y - HOOP.y) > 58;
    this.pass = { from: this.handler, to, x0: from.x, y0: from.y, x1: x, y1: y, t: 0, dur, checked: new Set(), stolenBy: -1 };
    this.act(from, 'pass', 0.3);
    this.phase = 'pass';
    sfx.pass();
  }

  private launch(h: Ent, made: boolean, type: ShotType, pts: number, quality: number, blockBy: number, foul: boolean, offX?: number, offY?: number): void {
    const dist = Math.hypot(h.x - HOOP.x, h.y - HOOP.y);
    h.armsUp = 0.6; h.lift = 5;
    let x1 = HOOP.x, y1 = HOOP.y;
    this.shot.text = '';
    if (!made && offX !== undefined && offY !== undefined) {
      // the ball goes where it was aimed: just off the rim, or nowhere near it
      const d = Math.hypot(offX, offY) || 1;
      if (quality > 0) {
        // on the iron: it comes down on the rim itself
        const r = Math.max(5, Math.min(8, d));
        x1 += (offX / d) * r; y1 += (offY / d) * r * 0.6;
      } else if (offY < -0.35 * d && Math.abs((offX / d) * Math.min(16, d)) <= 13) {
        // long and on line: it bangs off the glass
        x1 += (offX / d) * Math.min(16, d); y1 -= 5;
        this.shot.text = 'glass';
      } else {
        // short or wide: it touches nothing, and lands clear of the rim and the board
        const r = Math.max(13, Math.min(20, d));
        x1 += (offX / d) * r; y1 += Math.abs(offY / d) * r * 0.9 + 4;
        if (offY < 0) x1 = HOOP.x + Math.sign(offX || 1) * Math.max(18, Math.abs(x1 - HOOP.x));
        this.shot.text = 'air';
      }
    } else if (!made) {
      const a = Math.random() * Math.PI * 2;
      x1 += Math.cos(a) * 5; y1 += Math.sin(a) * 3;
    }
    this.shot = {
      t: 0, dur: type === 'three' || type === 'mid' ? 0.55 + dist / 240 : type === 'dunk' ? 0.62 : 0.52, x0: h.x, y0: h.y, z0: spriteHeight(h.p) + 6, made, type, quality, blockBy, foul, pts,
      text: !made ? this.shot.text : '', buzzer: false, x1, y1, arc: 20 + dist * 0.14,
    };
    this.shooter = this.off.indexOf(h);
    if (blockBy >= 0) {
      const b = this.def.find(d => d.p.id === blockBy);
      if (b) { b.face = Math.sign(h.x - b.x) || 1; b.lift = Math.max(b.lift, 10); this.act(b, 'block', 0.6); }
    }
    if (blockBy >= 0) { this.shot.dur = type === 'three' || type === 'mid' ? 0.16 : 0.34; this.shot.x1 = h.x + (HOOP.x - h.x) * 0.15; this.shot.y1 = h.y + (HOOP.y - h.y) * 0.15; }
    if (this.periodEnds && this.clock <= 2.5) { this.shot.buzzer = true; this.slowmo = 0.45; }
    this.phase = 'shot';
  }

  private finishAtRim(oop = false): void {
    const h = this.off[this.handler];
    const fin = h.p.ratings.fin / 100;
    const near = this.def.filter(d => d.stun <= 0).map(d => ({ d, dist: Math.hypot(d.x - h.x, d.y - h.y) })).filter(o => o.dist < 17).sort((a, b) => a.dist - b.dist);
    const cv = (o?: { d: Ent; dist: number }) => (o ? (1 - o.dist / 17) * (0.4 + 0.6 * o.d.p.ratings.def / 100) + 0.15 : 0);
    const c1 = cv(near[0]), c2 = cv(near[1]);
    const open = near.length === 0 || near[0].dist > 13;
    // a Posterizer dunks through contact, and it goes down more often
    const poster = hasBadge(h.p, 'posterizer');
    const dunk = oop ? h.p.ratings.fin >= 55 : poster ? c1 < 0.85 : h.p.ratings.fin >= 68 && (open || (h.p.ratings.fin >= 86 && c1 < 0.6));
    // an alley-oop is a catch and a finish in one motion: harder than a dunk off the dribble
    const alley = oop && this.highlights[this.highlights.length - 1] === 'oop';
    let p = dunk
      ? (open ? (alley ? 0.85 : 0.96) : (alley ? 0.48 : 0.6) + 0.3 * fin - (alley ? 0.38 : 0.3) * c1)
      : 0.6 + 0.38 * fin - 0.3 * c1 - 0.12 * c2;
    p = clamp(p + this.diff.make + 0.04 * this.pk.rim + (oop && !alley ? 0.08 : 0) + (poster ? 0.1 : 0), 0.08, 0.97);
    // practice is for learning the motion: a finish at the rim always goes down, and nobody fouls
    let made = this.practice || Math.random() < p;
    if (this.missLeft > 0) { made = false; this.missLeft--; } // the rebound drill needs a miss
    const foul = !this.practice && !open && Math.random() < 0.09 + 0.1 * c1;
    let blockBy = -1;
    if (!made && !foul && near[0] && c1 > 0.5 && Math.random() < 0.15 + 0.3 * (near[0].d.p.ratings.def / 100)) blockBy = near[0].d.p.id;
    this.shot.text = '';
    this.launch(h, made, dunk ? 'dunk' : 'layup', 2, 2, blockBy, foul);
    // the great ones get the slam cam: most putbacks and alley-oops, about a third of dunks, the odd layup.
    // It is luck, but never a long drought: after six dunks in a row without it, the next one gets it.
    const putback = this.highlights[this.highlights.length - 1] === 'putback';
    const roll = Math.random();
    const due = dunk && dunksWithoutCam >= 6;
    const onCam = made && blockBy < 0 && this.camOk() && (due || (putback ? roll < 0.75 : oop ? roll < 0.8 : dunk ? roll < (poster ? 0.65 : 0.34) : roll < 0.04));
    if (made && dunk && !this.practice) dunksWithoutCam = onCam ? 0 : dunksWithoutCam + 1;
    if (onCam) {
      this.camUsed();
      this.cine = { on: true, t: 0, fx: (h.x + HOOP.x) / 2, fy: TOP + (h.y + HOOP.y - RIM_Z) / 2, label: putback ? 'PUTBACK SLAM' : oop ? 'ALLEY-OOP' : dunk ? (poster && !open ? 'POSTERIZED' : 'SLAM CAM') : 'SMOOTH', ball: false };
      if (dunk) {
        // a dunk on camera is never an ordinary dunk: a bigger jump, longer in the air, and a move
        // mostly the dunks you see every night; now and then something special
        const moves = ['twohand', 'onehand', 'reverse', 'windmill', 'spin', 'legs'] as const;
        let roll = Math.random() * 100, i = 0;
        for (const w of [34, 26, 18, 10, 7, 5]) { roll -= w; if (roll < 0) break; i++; }
        this.style = moves[Math.min(i, moves.length - 1)];
        this.shot.dur *= 1.45;
        this.trail = []; this.trailT = 0;
      }
      sfx.whoosh();
    }
    // glide to the rim
    const dx = h.x - HOOP.x, dy = h.y - HOOP.y, d = Math.hypot(dx, dy) || 1;
    // take off toward a spot just in front of the rim
    h.tx = HOOP.x + (dx / d) * 5; h.ty = Math.max(HOOP.y + 3, HOOP.y + (dy / d) * 6 + 3);
    this.phase = 'finish';
  }

  private turnover(kind: 'steal' | 'oob' | 'shotclock' | 'intercept', by: Ent | null, label?: string): void {
    const h = this.off[this.phase === 'pass' ? this.pass.from : this.handler];
    this.events.push({ t: 'tov', by: h.p.id, kind, ...(by ? { stealBy: by.p.id } : {}) });
    if (by && (kind === 'steal' || kind === 'intercept')) { by.face = Math.sign(h.x - by.x) || 1; this.act(by, 'steal', 0.5); }
    if (kind === 'steal') { this.popup(pick(CALLS.steal), PAL.red, 2); sfx.steal(); if (by) { this.ball.x = by.x; this.ball.y = by.y; } }
    else if (kind === 'intercept') { this.popup(pick(CALLS.pick), PAL.red, 2); sfx.steal(); }
    else if (kind === 'oob') { this.popup(label ?? 'OUT OF BOUNDS', PAL.red, 2); sfx.whistle(); }
    else { this.popup('SHOT CLOCK!', PAL.red, 2); sfx.buzzer(); }
    this.crowd = Math.max(0, this.crowd - 6);
    this.highlights.push('tov');
    this.end(1.2);
  }

  private end(delay: number): void {
    this.phase = 'over';
    this.overT = delay;
  }

  private freeThrows(shooter: Ent, n: number): void {
    const p = 0.5 + 0.4 * (shooter.p.ratings.sht / 100);
    let made = 0;
    for (let i = 0; i < n; i++) if (Math.random() < p) made++;
    this.events.push({ t: 'ft', by: shooter.p.id, made, att: n });
    this.points += made;
    this.popup(`FREE THROWS ${made}/${n}`, made ? PAL.white : PAL.red, 1, 150);
  }

  private resolveShot(): void {
    const sh = this.shot;
    const h = this.off[this.handler];
    if (this.ftMode) {
      this.ft.left--;
      if (sh.made) {
        this.ft.made++; this.points++;
        this.netKick = 1; this.rimGlow = 0.4;
        this.ball.x = HOOP.x; this.ball.y = HOOP.y; this.ball.z = RIM_Z + 1; this.dropping = true; this.dropT = 0;
        this.popup('GOOD!', PAL.green, 2); sfx.swish();
        this.crowd = Math.min(100, this.crowd + 3);
      } else { this.popup('NO GOOD', '#c8c8d8', 2); sfx.rim(); this.rimShake = 0.5; this.dropping = false; }
      if (this.ft.left > 0) { this.ftPause = 1.1; this.phase = 'ftwait'; }
      else { this.ft.left = 0; this.events.push({ t: 'ft', by: h.p.id, made: this.ft.made, att: 2 }); this.end(1.2); }
      return;
    }
    const assist = this.assist && this.time - this.assist.t < 2.4 && this.assist.id !== h.p.id ? this.assist.id : undefined;
    const buzzer = sh.buzzer || (this.periodEnds && this.clock <= 0);
    if (sh.made) {
      this.events.push({ t: 'shot', by: h.p.id, type: sh.type, made: true, ...(assist !== undefined ? { assist } : {}) });
      this.points += sh.pts;
      this.netKick = 1;
      this.dropping = true; this.dropT = 0;
      this.ball.x = HOOP.x; this.ball.y = HOOP.y; this.ball.z = RIM_Z + 1;
      // make it unmistakable: rim flashes, sparks fly, and the points pop up at the basket
      this.rimGlow = 0.5;
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; this.sparks.push({ x: HOOP.x, y: HOOP.y - RIM_Z + 2, vx: Math.cos(a) * (18 + Math.random() * 14), vy: Math.sin(a) * 10 - 14, t: 0 }); }
      this.popups.push({ text: this.contest ? `+${(this.contest.deep ? 3 : this.contest.money ? 2 : 1) + (this.lastQuality === 3 ? 1 : 0) + (this.contest.hot ? 1 : 0)}` : `+${sh.pts}`, color: PAL.green, t: 0, scale: 2, y: HOOP.y - RIM_Z + 42 });
      if (sh.type === 'dunk') { this.rimShake = 1; this.hang = 0.45; }
      if (sh.type === 'dunk' && this.style) {
        // the signature slam: the rim bends, the arena flashes, everything freezes for a beat
        this.rimShake = 1.8; this.hang = 0.95; this.freeze = 0.2;
        for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; this.sparks.push({ x: HOOP.x, y: HOOP.y - RIM_Z + 2, vx: Math.cos(a) * (30 + Math.random() * 20), vy: Math.sin(a) * 16 - 20, t: 0 }); }
        this.popup(STYLE_CALL[this.style], PAL.yellow, 2, 96);
        this.cine.label = STYLE_CALL[this.style];
      }
      if (sh.type === 'dunk') {
        if (!this.style) this.popup(pick(CALLS.dunk), PAL.yellow, 3);
        sfx.dunk(); sfx.cheer(true); this.shake = this.style ? 0.95 : 0.5; this.flash = this.style ? 0.16 : 0.25;
        if (this.style) this.highlights.push('posterdunk');
        this.highlights.push('dunk'); this.crowd = Math.min(100, this.crowd + 14);
      } else if (sh.type === 'layup') {
        this.popup(pick(CALLS.layup), PAL.white, 2); sfx.swish(); sfx.cheer();
        this.crowd = Math.min(100, this.crowd + 6);
      } else {
        const three = sh.type === 'three';
        this.popup(sh.quality === 3 ? pick(CALLS.swish) : three ? pick(CALLS.three) : pick(CALLS.made), sh.quality === 3 ? PAL.green : PAL.yellow, three ? 3 : 2);
        sfx.swish(); sfx.cheer(three);
        if (three) { this.highlights.push('three'); this.shake = 0.2; }
        this.crowd = Math.min(100, this.crowd + (three ? 12 : 7));
      }
      if (buzzer) {
        this.popup('BUZZER BEATER!', PAL.yellow, 2, 100); this.highlights.push('buzzer');
        this.shake = 0.8; this.flash = 0.5; sfx.buzzer(); sfx.cheer(true); this.crowd = 100;
      }
      if (sh.foul) {
        this.popup('AND-ONE!', PAL.green, 2, 150); sfx.whistle(); this.highlights.push('andone');
        this.freeThrows(h, 1);
      }
      this.end(this.contest?.kind === 'three' ? 0.8 : buzzer ? 2.2 : 1.3);
      return;
    }
    // miss
    if (sh.foul) {
      // fouled on a miss: no shot attempt recorded, free throws instead
      this.popup('FOUL!', PAL.white, 2); sfx.whistle();
      this.freeThrows(h, sh.pts === 3 ? 3 : 2);
      this.end(1.4);
      return;
    }
    this.events.push({ t: 'shot', by: h.p.id, type: sh.type, made: false, ...(sh.blockBy >= 0 ? { blockBy: sh.blockBy } : {}) });
    if (sh.blockBy >= 0) { this.popup(pick(CALLS.block), PAL.red, 2); sfx.block(); this.shake = 0.25; }
    else if (sh.text === 'air') { this.popup(pick(CALLS.air), PAL.red, 2); sfx.groan(); }
    else if (sh.text === 'glass') { this.popup(pick(CALLS.glass), PAL.red, 2, 120); sfx.rim(); this.rimShake = 0.7; }
    else { this.popup(pick(CALLS.miss), '#c8c8d8', 2, 120); sfx.rim(); this.rimShake = 0.5; }
    if (this.periodEnds && this.clock <= 0) { sfx.buzzer(); this.end(1.3); return; }
    if (this.contest) { this.end(0.8); return; }
    // rebound: off the rim it comes back out around the basket; an air ball touched nothing, so it just
    // bounces on along the floor from where it came down, away from the basket
    const air = sh.text === 'air';
    let x1: number, y1: number;
    if (air) {
      const dx = this.ball.x - HOOP.x, dy = this.ball.y - HOOP.y, d = Math.hypot(dx, dy) || 1;
      const go = 10 + Math.random() * 12;
      x1 = clamp(this.ball.x + (dx / d) * go + (Math.random() - 0.5) * 8, SIDE_L + 6, SIDE_R - 6);
      y1 = clamp(this.ball.y + (dy / d) * go, BASE_Y + 6, H - 10);
    } else {
      const a = Math.PI * (0.12 + Math.random() * 0.76);
      const r = 14 + Math.random() * 30;
      x1 = clamp(HOOP.x + Math.cos(a) * r, SIDE_L + 6, SIDE_R - 6); y1 = HOOP.y + Math.sin(a) * r;
    }
    // your man nearest where it will come down goes after it; you time his jump
    let crasher = -1, cd = 1e9;
    this.off.forEach((e, i) => { const d = Math.hypot(e.x - x1, e.y - y1); if (d < cd) { cd = d; crasher = i; } });
    this.reb = { t: 0, dur: 0.95, x0: this.ball.x, y0: this.ball.y, x1, y1, winner: null, crasher, jump: -1, low: air };
    this.phase = 'rebound';
    if (!this.contest) this.popup(this.usedKeys ? 'SPACE AS IT COMES DOWN' : 'TAP AS IT COMES DOWN', PAL.white, 1, 150);
  }

  // ---- update -----------------------------------------------------------------------
  private frame = (now: number) => {
    if (this.dead) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.realDt = dt;
    if (this.putback > 0) {
      this.putback = this.phase === 'live' ? this.putback - dt : 0;
      if (this.putback <= 0) { this.putback = 0; if (this.phase === 'live') this.slowmo = 1; }
      else this.slowmo = 0.55;
    }
    if (this.freeze > 0) { this.freeze -= dt; this.render(); this.raf = requestAnimationFrame(this.frame); return; }
    if (this.cine.on) {
      this.cine.t += dt;
      if (this.cine.t >= CINE_DUR) { this.cine.on = false; this.slowmo = 1; this.style = ''; this.trail = []; this.dunkPose = null; }
      else {
        this.slowmo = this.cine.t < CINE_SLOW ? 0.38 : 0.8;
        // the camera follows the man in the air, then settles on the rim
        const h = this.off[this.handler];
        if (h) { const tx = this.cine.ball ? (this.ball.x + HOOP.x) / 2 : (h.x + HOOP.x) / 2, ty = this.cine.ball ? TOP + (this.ball.y - this.ball.z * 0.6 + HOOP.y - RIM_Z) / 2 : TOP + (h.y - h.lift + HOOP.y - RIM_Z) / 2; this.cine.fx += (tx - this.cine.fx) * Math.min(1, dt * 6); this.cine.fy += (ty - this.cine.fy) * Math.min(1, dt * 6); }
      }
    }
    this.update(dt * this.slowmo);
    this.render();
    this.raf = requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    for (const p of this.popups) p.t += dt / Math.max(0.5, this.slowmo);
    this.popups = this.popups.filter(p => p.t < 1.25);
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.netKick = Math.max(0, this.netKick - dt * 1.5);
    this.rimShake = Math.max(0, this.rimShake - dt * 2);
    this.rimGlow = Math.max(0, this.rimGlow - dt);
    for (const sp of this.sparks) { sp.t += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 60 * dt; }
    this.sparks = this.sparks.filter(sp => sp.t < 0.45);
    this.hang = Math.max(0, this.hang - dt);
    if (this.phase !== this.lastPhase) { this.lastPhase = this.phase; this.onPhase?.(this.phase); }
    if (this.phase === 'idle') return;
    if (this.phase === 'over') {
      this.overT -= dt;
      if (this.dropping) {
        this.dropT += dt;
        // slow through the net, then fall and take one small bounce on the floor
        if (this.ball.z > 0.01 && this.dropT < 5) { const inNet = this.ball.z > RIM_Z - 12; this.ball.z = Math.max(0, this.ball.z - dt * (inNet ? 26 : 95)); if (this.ball.z <= 0) this.dropT = 10; }
        else if (this.dropT >= 10) { const k = (this.dropT - 10) / 0.28; this.ball.z = k < 1 ? Math.sin(k * Math.PI) * 5 : 0; this.ball.y = HOOP.y + Math.min(1, k) * 4; }
        this.ball.x += (HOOP.x - this.ball.x) * 0.3;
      }
      this.moveAll(dt, true);
      if (this.overT <= 0) {
        this.phase = 'idle';
        this.slowmo = 1;
        const seconds = clamp(Math.round(this.startClock - this.clock), 2, Math.max(2, Math.round(this.startClock)));
        const r = this.resolve; this.resolve = null;
        r?.({ outcome: { events: this.events, seconds }, highlights: this.highlights, points: this.points, passes: this.passes, moves: this.moves, reached: this.reached, pulls: this.pulls, cancels: this.cancels, beats: this.beats, quality: this.lastQuality,
          at: { x: this.off[this.handler]?.x ?? 0, y: this.off[this.handler]?.y ?? 0 }, elapsed: this.contestT, timeUp: this.timeUp,
          shots: this.events.filter(e => e.t === 'shot').map(e => ({ by: (e as { by: number }).by, made: (e as { made: boolean }).made })) });
      }
      return;
    }
    // clocks
    const live = this.phase === 'live' || this.phase === 'pass' || this.phase === 'charge';
    if (!this.practice && !this.ftMode) this.clock = Math.max(0, this.clock - dt * TIME_SCALE);
    if (live && !this.ftMode && !this.contest && (!this.practice || this.guide?.clock !== undefined)) {
      this.shotClock = Math.max(0, this.shotClock - dt * TIME_SCALE);
      // the last five seconds are counted out loud
      if (this.clockOn && this.shotClock <= this.tickAt && this.shotClock > 0) { this.tickAt = Math.ceil(this.shotClock) - 1; sfx.tick(this.shotClock <= 3); }
    }
    this.onClock?.(this.clock, this.periodEnds ? -1 : this.shotClock);
    // inbounding: five seconds, counted out loud
    if (this.inbound > 0 && this.phase === 'live') {
      this.inbound -= this.realDt;
      const n = Math.ceil(this.inbound);
      if (n !== this.inboundCount && n > 0) { this.inboundCount = n; sfx.tick(n <= 2); }
      if (this.inbound <= 0) { this.inbound = 0; this.turnover('oob', null, 'FIVE SECONDS!'); return; }
    }
    // a contest keeps moving: wait too long on a ball and it is gone
    if (this.contest && (this.phase === 'live' || this.phase === 'charge')) {
      this.contestT += this.realDt;
      const limit = this.contest.clock ?? 7;
      if (this.contest.clock !== undefined) {
        // one clock for the whole contest, shown where the shot clock lives
        this.shotClock = Math.max(0, limit - this.contestT);
        if (this.shotClock <= this.tickAt && this.shotClock > 0) { this.tickAt = Math.ceil(this.shotClock) - 1; sfx.tick(this.shotClock <= 3); }
      }
      if (this.contestT > limit) { this.timeUp = true; this.aim.on = false; this.slowmo = 1; this.popup(this.contest.clock !== undefined ? 'TIME!' : 'TOO SLOW!', PAL.red, 2); sfx.buzzer(); this.end(0.9); return; }
    }
    this.grace = Math.max(0, this.grace - dt);
    this.dash.cd = Math.max(0, this.dash.cd - dt);
    this.fakeCd = Math.max(0, this.fakeCd - dt);
    if (live && this.shotClock <= 0) {
      if (this.periodEnds) { this.popup('TIME!', PAL.white, 2); sfx.buzzer(); this.end(1.2); }
      else this.turnover('shotclock', null);
      return;
    }
    const h = this.off[this.handler];

    if (this.phase === 'live') {
      // (shots and passes start from an aim: see startAim)
    }
    if (this.phase === 'live') {
      // movement intent
      let mx = 0, my = 0;
      if (this.ptr.down && this.ptr.mode === 'drag') {
        const dx = this.ptr.x - this.ptr.x0, dy = this.ptr.y - this.ptr.y0, d = Math.hypot(dx, dy);
        if (d > 2) { const m = Math.min(1, d / STICK_MAX); mx = (dx / d) * m; my = (dy / d) * m; }
      } else { const k = this.keyVec(); mx = k.x; my = k.y; }
      // a contest shooter runs from rack to rack and stands still once he is there
      const running = this.contest?.kind === 'three' && !this.atRack;
      if (this.ftMode || (this.contest && !running) || this.inbound > 0) { mx = 0; my = 0; }
      this.mv = { x: mx, y: my };
      let sp = this.speed(h) * (0.8 + 0.2 * h.p.ratings.hnd / 100) * (running ? 1.9 : 1);
      if (h.slow > 0) sp *= 0.45;
      let tvx = mx * sp, tvy = my * sp;
      if (this.dash.t > 0) {
        this.dash.t -= dt;
        const m = sp * (1.7 + 0.8 * h.p.ratings.hnd / 100);
        tvx = this.dash.x * m; tvy = this.dash.y * m;
      }
      const acc = 1 - Math.exp(-dt * 14);
      h.vx += (tvx - h.vx) * acc; h.vy += (tvy - h.vy) * acc;
      h.x += h.vx * dt; h.y += h.vy * dt;
      h.y = Math.min(h.y, H - 6);
      const moving = Math.hypot(h.vx, h.vy) > 6;
      if (moving) this.dribbleT += dt;
      const rk = running ? this.contest!.rack : undefined;
      if (rk && Math.hypot(h.x - rk.x, h.y - rk.y) < 9) { h.x = rk.x; h.y = rk.y; h.vx = 0; h.vy = 0; this.atRack = true; this.ptr.mode = 'none'; sfx.select(); this.popup('SHOOT!', PAL.green, 1); }
      const tg = this.guide?.target;
      if (tg && !this.reached && Math.hypot(h.x - tg.x, h.y - tg.y) < 12) { this.reached = true; this.popup('THAT IS IT!', PAL.green, 2); sfx.good(); this.end(0.9); return; }
      // bodies (nobody touches the man taking it out of bounds)
      for (const d of this.def) {
        if (d.stun > 0 || this.inbound > 0) continue;
        const dx = h.x - d.x, dy = h.y - d.y, dd = Math.hypot(dx, dy);
        if (dd < BODY && dd > 0.01) {
          const push = BODY - dd;
          h.x += (dx / dd) * push * 0.65; h.y += (dy / dd) * push * 0.65;
          d.x -= (dx / dd) * push * 0.35; d.y -= (dy / dd) * push * 0.35;
        }
        // reach-in steals
        if (dd < 9 && this.grace <= 0 && !this.practice && !this.ftMode) {
          let rate = clamp(0.12 + 0.4 * (d.p.ratings.def / 100) - 0.42 * (h.p.ratings.hnd / 100), 0.03, 0.5) * this.diff.steal * (1 - 0.06 * this.pk.handles) * (1 + 0.35 * (this.chal - 1));
          if (this.dash.t > 0) rate *= 0.3;
          if (Math.random() < rate * dt) { this.turnover('steal', d); return; }
        }
      }
      // no stepping out in practice or in a contest (a contest shooter only runs from rack to rack)
      if (this.practice || this.contest) { h.x = clamp(h.x, SIDE_L + 3, SIDE_R - 3); h.y = Math.max(h.y, BASE_Y + 3); }
      else if (this.inbound <= 0 && this.handler !== this.inbounder && (h.x < SIDE_L + 1 || h.x > SIDE_R - 1 || h.y < BASE_Y + 1)) { this.turnover('oob', null); return; }
      // a three-point contestant running between racks keeps outside the arc: no cutting through the paint
      if (this.contest?.kind === 'three' && !this.atRack && !isThree(h.x, h.y)) {
        const dx = h.x - HOOP.x, dy = h.y - HOOP.y, d = Math.hypot(dx, dy) || 1;
        let k = 1.02;
        while (!isThree(HOOP.x + (dx / d) * d * k, HOOP.y + (dy / d) * d * k) && k < 4) k += 0.02;
        h.x = clamp(HOOP.x + dx * k, SIDE_L + 3, SIDE_R - 3); h.y = Math.max(HOOP.y + dy * k, BASE_Y + 3);
      }
      // drive to the rim (never in a contest: there it is shots from the racks and nothing else)
      const hx = HOOP.x - h.x, hy = HOOP.y - h.y, hd = Math.hypot(hx, hy);
      if (!this.contest && hd < RIM_ZONE && h.y > HOOP.y - 6) {
        const toward = (mx * hx + my * hy) / (hd || 1);
        if (toward > 0.3 || (this.dash.t > 0 && (this.dash.x * hx + this.dash.y * hy) / (hd || 1) > 0.3)) { this.finishAtRim(); }
      }
    } else if (this.phase === 'charge') {
      this.updateAim();
      h.armsUp = this.aim.kind === 'shot' ? 0.1 : 0;
      h.vx = 0; h.vy = 0;
    } else if (this.phase === 'pass') {
      const ps = this.pass;
      ps.t += dt;
      const k = Math.min(1, ps.t / ps.dur);
      this.ball.x = ps.x0 + (ps.x1 - ps.x0) * k;
      this.ball.y = ps.y0 + (ps.y1 - ps.y0) * k;
      this.ball.z = 13 + Math.sin(k * Math.PI) * (this.lob ? 22 : 4) + (this.lob ? k * 12 : 0);
      const from = this.off[ps.from];
      const travelled = Math.hypot(this.ball.x - ps.x0, this.ball.y - ps.y0);
      const left = Math.hypot(ps.x1 - this.ball.x, ps.y1 - this.ball.y);
      if (travelled > 12 && left > 9) {
        for (const d of this.def) {
          if (this.practice || d.stun > 0 || ps.checked.has(d.p.id)) continue;
          if (this.lob && Math.hypot(d.x - ps.x1, d.y - ps.y1) > 16) continue; // a lob goes over everyone but the man at the rim
          if (Math.hypot(d.x - this.ball.x, d.y - 4 - this.ball.y) < 6.5) {
            ps.checked.add(d.p.id);
            const p = clamp(0.32 + 0.5 * (d.p.ratings.def / 100) - 0.5 * (from.p.ratings.pas / 100) + (this.diff.steal - 1) * 0.2 - 0.05 * this.pk.passing, 0.06, 0.8) * (hasBadge(from.p, 'dimer') ? 0.4 : 1);
            if (Math.random() < p) { this.ball.x = d.x; this.ball.y = d.y; this.turnover('intercept', d); return; }
          }
        }
      }
      // (the inbound pass starts beyond the sideline: that one is fine)
      if (ps.from !== this.inbounder && (this.ball.x < SIDE_L - 2 || this.ball.x > SIDE_R + 2 || this.ball.y < BASE_Y - 2)) { this.turnover('oob', null); return; }
      if (k >= 1) {
        const to = this.off[ps.to];
        if (Math.hypot(to.x - ps.x1, to.y - ps.y1) > (this.lob ? 11 : 14)) { // nobody got to it (a lob has to be on the money)
          this.turnover('oob', null, 'BAD PASS'); return;
        }
        this.assist = { id: from.p.id, t: this.time };
        this.inbounder = -1;
        this.handler = ps.to;
        this.off[ps.to].route = []; this.off[ps.to].screen = 0;
        if (this.lob && Math.hypot(to.x - HOOP.x, to.y - HOOP.y) < 40) {
          // caught at the rim: finish it in the air
          this.lob = false;
          this.popup('ALLEY-OOP!', PAL.yellow, 2); this.highlights.push('oop');
          this.lag = { x: to.x, y: to.y }; this.phase = 'live';
          this.finishAtRim(true);
          return;
        }
        this.lob = false;
        if (this.guide?.endOnCatch) { this.popup('GOOD PASS!', PAL.green, 2); sfx.good(); this.phase = 'live'; this.end(0.9); return; }
        this.def[ps.to].slow = hasBadge(from.p, 'dimer') ? 0.8 : 0.45; // the closeout arrives a beat late: catch-and-shoot is worth it
        this.dribbleT = 0;
        this.grace = 0.35;
        this.lag = { x: to.x, y: to.y };
        this.phase = 'live';
        // a press held through the catch goes straight into a shot
        if (this.ptr.down) { this.ptr.mode = 'press'; this.ptr.x0 = this.ptr.x; this.ptr.y0 = this.ptr.y; this.ptr.t0 = this.time; }
      }
    } else if (this.phase === 'finish') {
      // layup or dunk: gather, rise, then the ball leaves the hand (layup) or is thrown down (dunk)
      const sh = this.shot;
      sh.t += dt;
      const k = Math.min(1, sh.t / sh.dur);
      const glide = 1 - Math.exp(-dt * 12);
      h.x += (h.tx - h.x) * glide; h.y += (h.ty - h.y) * glide;
      const dunk = sh.type === 'dunk';
      const reach = spriteHeight(h.p) + 4; // hand height above his feet
      const st = dunk ? this.style : '';
      const peak = dunk ? Math.max(8, RIM_Z - reach + 6) + (st ? 9 : 0) : Math.max(5, RIM_Z - reach);
      const rise = dunk ? (st ? 0.82 : 0.8) : 0.6;
      h.lift = peak * Math.sin(Math.min(1, k / rise) * Math.PI * 0.5);
      h.armsUp = 0.2;
      const handZ = h.lift + reach;
      if (st) {
        // after-images of the flight
        this.trailT += dt;
        if (this.trailT > 0.035) { this.trailT = 0; this.trail.push({ x: h.x, y: h.y, lift: h.lift, face: h.face }); if (this.trail.length > 6) this.trail.shift(); }
      }
      if (k < rise && st) {
        const u = k / rise, side = h.x <= HOOP.x ? 1 : -1;
        this.ball.y = h.y;
        if (st === 'windmill') {
          // the ball goes all the way round, one and a half turns, and ends up high
          const a = u * Math.PI * 3;
          this.ball.x = h.x + Math.sin(a) * 9 * side; this.ball.z = handZ - 6 - Math.cos(a) * 9;
        } else if (st === 'twohand') {
          // both hands, ball straight up over the head
          this.ball.x = h.x; this.ball.z = handZ + 1 + 3 * Math.min(1, u * 1.5);
        } else if (st === 'onehand') {
          // palmed out to the side, then up to the rim
          this.ball.x = h.x + (5 - 3 * u) * side; this.ball.z = handZ - 4 + 6 * u;
        } else if (st === 'reverse') {
          // under the rim and back over his head, finishing facing the crowd
          if (u > 0.55) h.face = -side as -1 | 1;
          this.ball.x = h.x + (u > 0.55 ? -3 : 2) * side; this.ball.z = handZ + 1;
        } else if (st === 'legs') {
          // down and through the legs in mid-air, then up
          this.ball.x = h.x + 5 * Math.sin(u * Math.PI * 2); this.ball.z = Math.max(h.lift + 2, handZ - 20 * Math.sin(Math.min(1, u * 1.25) * Math.PI));
        } else {
          // a full 360 on the way up
          h.face = Math.sin(u * Math.PI * 4) >= 0 ? 1 : -1;
          this.ball.x = h.x + 2 * h.face; this.ball.z = handZ - 3;
        }
        // the body sells the move: where the hands go, which way he faces, how he tucks
        const bx = this.ball.x, by = this.ball.y - this.ball.z - 4;
        const two = [{ x: bx - 2, y: by }, { x: bx + 2, y: by }];
        if (st === 'twohand') this.dunkPose = { hands: two, up: false, tuck: 0 };
        else if (st === 'onehand') this.dunkPose = { hands: [{ x: bx, y: by }], up: false, offArm: 'down', tuck: 0 };
        else if (st === 'reverse') this.dunkPose = { hands: two, up: u > 0.55, tuck: 1 };
        else if (st === 'windmill') this.dunkPose = { hands: [{ x: bx, y: by }], up: false, offArm: 'out', tuck: 1 };
        else if (st === 'legs') this.dunkPose = { hands: two, up: false, tuck: Math.round(4 * Math.sin(Math.min(1, u * 1.25) * Math.PI)) };
        else {
          // a 360 shows him front, side, back, side, front
          const q = Math.floor(u * 4) % 4;
          h.face = q === 1 ? 1 : q === 3 ? -1 : 0;
          this.dunkPose = { hands: two, up: q === 2, tuck: 1 };
        }
      } else if (k < rise) { this.ball.x = h.x + 2; this.ball.y = h.y; this.ball.z = handZ; }
      else {
        // the slam itself comes down hard, hands going with the ball
        const j0 = (k - rise) / (1 - rise), j = st ? j0 * j0 : j0;
        if (st && this.dunkPose) { const bx = this.ball.x, by = this.ball.y - this.ball.z - 4; this.dunkPose.hands = st === 'onehand' || st === 'windmill' ? [{ x: bx, y: by }] : [{ x: bx - 2, y: by }, { x: bx + 2, y: by }]; }
        this.ball.x = h.x + 2 + (sh.x1 - h.x - 2) * j;
        this.ball.y = h.y + (sh.y1 - h.y) * j;
        this.ball.z = handZ + (RIM_Z + 1 - handZ) * j + (dunk ? 0 : Math.sin(j * Math.PI) * 5);
      }
      if (k >= 1) { this.slowmo = 1; this.resolveShot(); }
    } else if (this.phase === 'shot') {
      const sh = this.shot;
      sh.t += dt;
      const k = Math.min(1, sh.t / sh.dur);
      this.ball.x = sh.x0 + (sh.x1 - sh.x0) * k;
      this.ball.y = sh.y0 + (sh.y1 - sh.y0) * k;
      this.ball.z = sh.z0 + Math.sin(k * Math.PI) * sh.arc + k * (RIM_Z + 1 - sh.z0);
      if (k >= 1) { this.slowmo = 1; this.resolveShot(); }
    } else if (this.phase === 'ftwait') {
      // between free throws: the ball comes back to the shooter
      this.ftPause -= dt;
      if (this.dropping && this.ball.z > 0) this.ball.z = Math.max(0, this.ball.z - dt * 60);
      if (this.ftPause <= 0) { this.dropping = false; this.ball.x = h.x; this.ball.y = h.y; this.ball.z = 8; this.phase = 'live'; if (this.ptr.down) { this.ptr.mode = 'aim'; this.ptr.x0 = this.ptr.x; this.ptr.y0 = this.ptr.y; this.startAim(false); } else this.ptr.mode = 'none'; }
    } else if (this.phase === 'rebound') {
      const rb = this.reb;
      rb.t += dt;
      const k = Math.min(1, rb.t / rb.dur);
      this.ball.x = rb.x0 + (rb.x1 - rb.x0) * k;
      this.ball.y = rb.y0 + (rb.y1 - rb.y0) * k;
      // off the rim it starts up at the iron; an air ball only takes low bounces on the floor
      this.ball.z = rb.low ? 12 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k * 0.6) : (RIM_Z + 2) * Math.abs(Math.cos(k * Math.PI * 1.5)) * (1 - k * 0.5);
      if (k >= 1) {
        const w = rb.winner = this.settleRebound();
        this.ball.x = w.x; this.ball.y = w.y;
        if (w.off && this.clock > 0.5) {
          this.events.push({ t: 'oreb', by: w.p.id });
          // close to the rim, the board can go straight back up: a short window, in slow motion
          const close = !!this.guide?.rebound || (!this.practice && Math.hypot(w.x - HOOP.x, w.y - HOOP.y) < PUTBACK_RANGE);
          this.putback = close ? PUTBACK_TIME : 0;
          this.popup(close ? 'PUT IT BACK!' : pick(CALLS.board), close ? PAL.yellow : PAL.green, 2); sfx.good();
          this.highlights.push('oreb');
          this.handler = this.off.indexOf(w);
          w.route = []; w.screen = 0;
          for (const e of this.off) if (e !== w) { e.route = []; e.screen = 0; e.home = this.openSlot(e.slot >= 3 ? INSIDE : PERIMETER, e); }
          this.shotClock = Math.min(Math.max(this.shotClock, 14), this.clock); this.tickAt = 5;
          this.assist = null; this.grace = 0.5; this.dribbleT = 0;
          this.lag = { x: w.x, y: w.y };
          this.ptr.mode = this.ptr.down ? 'drag' : 'none'; this.ptr.x0 = this.ptr.x; this.ptr.y0 = this.ptr.y;
          this.phase = 'live';
        } else {
          this.end(0.9);
        }
      }
    }
    this.moveAll(dt, false);
    if (this.phase === 'live' || this.phase === 'charge') {
      const hh = this.off[this.handler];
      const bounce = Math.abs(Math.sin(this.time * 9));
      const moving = Math.hypot(hh.vx, hh.vy) > 4;
      const charge = this.phase === 'charge';
      this.ball.x = charge ? hh.x : hh.x + (hh.face >= 0 ? 8 : -8);
      this.ball.y = hh.y + 1;
      this.ball.z = charge ? spriteHeight(hh.p) + 4 : moving || this.dribbleT > 0 ? bounce * 9 : 8;
      if (this.phase === 'live' && Math.sin(this.time * 9) * Math.sin((this.time - dt) * 9) < 0) sfx.bounce();
    }
  }

  /** Move everyone who is not directly controlled. */
  private moveAll(dt: number, over: boolean): void {
    for (const e of [...this.off, ...this.def]) if (e.actT > 0 && (e.actT -= dt) <= 0) e.act = null;
    const h = this.off[this.handler];
    const lagK = 1 - Math.exp(-dt / Math.max(0.05, this.diff.lag * (1.25 - 0.5 * this.def[this.handler].p.ratings.def / 100)));
    this.lag.x += (h.x - this.lag.x) * lagK; this.lag.y += (h.y - this.lag.y) * lagK;
    const rebounding = this.phase === 'rebound';
    if (!over && !this.contest && (this.phase === 'live' || this.phase === 'charge' || this.phase === 'pass')) this.directOffense(dt);
    this.off.forEach((e, i) => {
      if (this.contest && i !== this.handler) return;
      e.stun = Math.max(0, e.stun - dt); e.slow = Math.max(0, e.slow - dt);
      e.armsUp = Math.max(0, e.armsUp - dt);
      if (this.phase !== 'finish' && !(this.hang > 0 && i === this.handler)) e.lift = Math.max(0, e.lift - dt * 30);
      const controlled = i === this.handler && (this.phase === 'live' || this.phase === 'charge' || this.phase === 'finish' || this.phase === 'shot');
      if (!controlled) {
        if (rebounding && (i === this.reb.crasher || Math.hypot(e.x - this.reb.x1, e.y - this.reb.y1) < 60)) { e.tx = this.reb.x1; e.ty = this.reb.y1 + 3; }
        else if (this.phase === 'pass' && i === this.pass.to) { e.tx = this.pass.x1; e.ty = this.pass.y1; }
        else if (!over && !this.ftMode) this.followRoute(e, dt);
        const leg = e.route[e.leg];
        const crashing = rebounding && i === this.reb.crasher;
        this.steer(e, e.tx, e.ty, this.speed(e) * (crashing ? 1.7 : leg && e.wait <= 0 ? leg.speed : 0.85), dt);
      }
      const sp = Math.hypot(e.vx, e.vy);
      e.run = sp > 5 ? (e.run < 0 ? 0 : e.run + dt * 5) : -1;
      if (Math.abs(e.vx) > 4) e.face = e.vx > 0 ? 1 : -1;
      else if (sp < 4) e.face = 0;
    });
    if (!this.contest) this.def.forEach((d, i) => {
      d.armsUp = Math.max(0, d.armsUp - dt);
      d.lift = Math.max(0, d.lift - dt * 22);
      if (d.stun > 0) { d.stun -= dt; d.vx = 0; d.vy = 0; d.run = -1; return; }
      let t = this.ftMode || this.phase === 'ftwait' ? { x: d.x, y: d.y } : this.defTarget(i);
      if (rebounding && Math.hypot(d.x - this.reb.x1, d.y - this.reb.y1) < 60) t = { x: this.reb.x1, y: this.reb.y1 - 3 };
      if (this.phase === 'pass' && i === this.pass.to) {
        // close out on the receiver
        const m = this.off[i];
        t = { x: m.x + (HOOP.x - m.x) * 0.12, y: m.y + (HOOP.y - m.y) * 0.12 };
      }
      const closing = !this.ftMode && (this.phase === 'charge' || this.phase === 'shot') && i === this.handler;
      if (closing) { const m = this.off[i]; t = { x: m.x + (HOOP.x - m.x) * 0.07, y: m.y + (HOOP.y - m.y) * 0.07 }; if (Math.hypot(d.x - m.x, d.y - m.y) < 14) { d.armsUp = 0.2; if (this.phase === 'shot') d.lift = 6; } }
      d.slow = Math.max(0, d.slow - dt);
      // sliding with the ball is slower than sprinting, so a quicker handler can turn the corner
      this.steer(d, t.x, t.y, this.speed(d) * this.diff.dspd * (i === this.handler ? 0.9 : 0.9) * (d.slow > 0 ? 0.45 : 1) * (this.practice ? 0.7 : 1) * Math.min(1.12, 1 + 0.06 * (this.chal - 1)), dt);
      // a set screen is a wall: any defender but the screener's own man gets hung up on it
      for (let k = 0; k < this.off.length; k++) {
        const sc = this.off[k];
        if (sc.screen <= 0 || k === i) continue;
        const dx = d.x - sc.x, dy = d.y - sc.y, dd = Math.hypot(dx, dy);
        if (dd < 8.5 && dd > 0.01) { d.x += (dx / dd) * (8.5 - dd); d.y += (dy / dd) * (8.5 - dd); d.slow = Math.max(d.slow, 0.3); }
      }
      const sp = Math.hypot(d.vx, d.vy);
      d.run = sp > 5 ? (d.run < 0 ? 0 : d.run + dt * 5) : -1;
      d.face = Math.abs(d.vx) > 4 ? (d.vx > 0 ? 1 : -1) : 0;
    });
  }

  // ---- off-ball offense -------------------------------------------------------------
  private slotXY(n: SlotName): { x: number; y: number } { return { x: SLOT[n][0], y: SLOT[n][1] }; }
  /** The candidate slot with the most room around it (from teammates' destinations and the ball). */
  private openSlot(cands: SlotName[], who: Ent): SlotName {
    const h = this.off[this.handler];
    let best = cands[0], bv = -1;
    for (const n of cands) {
      const p = this.slotXY(n);
      let room = Math.hypot(p.x - h.x, p.y - h.y) * 0.8;
      for (const o of this.off) {
        if (o === who || o === h) continue;
        const dest = o.route.length ? o.route[o.route.length - 1] : this.slotXY(o.home);
        room = Math.min(room, Math.hypot(p.x - dest.x, p.y - dest.y));
      }
      room += Math.random() * 14; // not always the same answer
      if (room > bv) { bv = room; best = n; }
    }
    return best;
  }
  private send(e: Ent, legs: Leg[], home: SlotName, wait = 0): void {
    const end = this.slotXY(home);
    e.route = [...legs, { x: end.x, y: end.y, speed: 0.9 }];
    e.leg = 0; e.holdT = 0; e.screen = 0; e.wait = wait; e.home = home;
  }
  private followRoute(e: Ent, dt: number): void {
    if (e.wait > 0) { e.wait -= dt; return; }
    const leg = e.route[e.leg];
    if (!leg) {
      // idle: stand at home, shifting a step now and then so nobody looks frozen
      const hm = this.slotXY(e.home);
      e.jitter += dt;
      e.tx = hm.x + Math.round(Math.sin(e.jitter * 0.9 + e.slot) * 3);
      e.ty = hm.y + Math.round(Math.cos(e.jitter * 0.7 + e.slot * 2) * 2);
      e.screen = 0;
      return;
    }
    e.tx = leg.x; e.ty = leg.y;
    if (Math.hypot(e.x - leg.x, e.y - leg.y) < 4) {
      if (leg.hold && e.holdT < leg.hold) { e.holdT += dt; e.screen = leg.screen ? 1 : 0; return; }
      e.holdT = 0; e.screen = 0; e.leg++;
      if (e.leg >= e.route.length) { e.route = []; e.leg = 0; }
    }
  }
  /** Calls an action every couple of seconds, and reacts to drives. */
  private directOffense(dt: number): void {
    if (this.practice || this.ftMode) return;
    const h = this.off[this.handler];
    const hd = Math.hypot(h.x - HOOP.x, h.y - HOOP.y);
    const mates = this.off.filter(e => e !== h);
    const idle = mates.filter(e => e.route.length === 0 && e.wait <= 0);
    // drive: bigs dive to the dunker spot away from the ball, shooters drift to open threes, one man gets back
    if (hd < 82 && h.vy < -12 && !this.driveReacted) {
      this.driveReacted = true;
      let safety = false;
      for (const e of mates) {
        if (e.slot >= 3) this.send(e, [], h.x < HOOP.x ? 'DR' : 'DL');
        else if (!safety && e.y > 130) { safety = true; this.send(e, [], this.openSlot(['TOP', 'LS', 'RS'], e)); }
        else this.send(e, [], this.openSlot(e.x < HOOP.x ? ['LC', 'LW', 'LS'] : ['RC', 'RW', 'RS'], e));
      }
      this.playT = 1.6;
      return;
    }
    if (hd > 105) this.driveReacted = false;
    this.playT -= dt;
    if (this.playT > 0 || !idle.length) return;
    this.playT = 1.3 + Math.random() * 1.6;
    const bigs = idle.filter(e => e.slot >= 3), wings = idle.filter(e => e.slot < 3);
    const pickOne = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
    const r = Math.random();
    const onD = this.def[this.handler];
    if (r < 0.26 && bigs.length && hd > 70) {
      this.callBallScreen(pickOne(bigs));
    } else if (r < 0.44 && bigs.length && wings.length) {
      // pin-down: a big screens a wing's defender, the wing comes off it to the top or flares to the corner
      const wing = pickOne(wings), big = pickOne(bigs);
      const wd = this.def[this.off.indexOf(wing)];
      this.send(big, [{ x: wd.x, y: wd.y + 5, speed: 1, hold: 1.3, screen: true }], this.openSlot(INSIDE, big));
      const curl = Math.random() < 0.6;
      this.send(wing, [], this.openSlot(curl ? ['TOP', 'LS', 'RS'] : wing.x < HOOP.x ? ['LC', 'LW'] : ['RC', 'RW'], wing), 0.5);
    } else if (r < 0.6 && wings.length) {
      // backdoor when his man is playing up on him, otherwise a V-cut to get open
      const wing = pickOne(wings);
      const wd = this.def[this.off.indexOf(wing)];
      const tight = Math.hypot(wd.x - wing.x, wd.y - wing.y) < 16;
      const sgn = wing.x < HOOP.x ? -1 : 1;
      if (tight || Math.random() < 0.35) this.send(wing, [{ x: HOOP.x + sgn * 12, y: HOOP.y + 16, speed: 1.1, hold: 0.6 }], this.openSlot(sgn < 0 ? ['RC', 'RW', 'LC'] : ['LC', 'LW', 'RC'], wing));
      else this.send(wing, [{ x: wing.x + (HOOP.x - wing.x) * 0.35, y: wing.y + (HOOP.y - wing.y) * 0.35, speed: 0.9 }], this.openSlot(PERIMETER, wing));
    } else if (r < 0.74 && wings.length >= 2) {
      // exchange: two perimeter players swap places
      const a = wings[0], b = wings[1];
      const ha = a.home, hb = b.home;
      this.send(a, [], hb); this.send(b, [], ha);
    } else if (r < 0.86 && bigs.length) {
      // post up on the ball side, or flash to the high post
      const big = pickOne(bigs);
      this.send(big, [], Math.random() < 0.6 ? (h.x < HOOP.x ? 'LB' : 'RB') : this.openSlot(['HP', 'LE', 'RE'], big));
    } else {
      const e = pickOne(idle);
      this.send(e, [], this.openSlot(e.slot >= 3 && e.p.ratings.sht < 62 ? INSIDE : PERIMETER, e));
    }
  }
  /** Ball screen, then roll to the rim (finishers) or pop to a three (shooters). */
  private callBallScreen(big: Ent): void {
    const h = this.off[this.handler], onD = this.def[this.handler];
    const hx = HOOP.x - h.x, hy = HOOP.y - h.y, hl = Math.hypot(hx, hy) || 1;
    const side = Math.random() < 0.5 ? 1 : -1;
    const sx = clamp(onD.x + (-hy / hl) * 9 * side, SIDE_L + 8, SIDE_R - 8), sy = onD.y + (hx / hl) * 9 * side;
    const roll = big.p.ratings.fin >= big.p.ratings.sht;
    // a quick, solid screen, then a hard dive to the rim (or a quick pop out)
    if (roll) this.send(big, [{ x: sx, y: sy, speed: 1.2, hold: 0.9, screen: true }, { x: HOOP.x + side * 10, y: HOOP.y + 18, speed: 1.55, hold: 0.8 }], side > 0 ? 'RB' : 'LB');
    else this.send(big, [{ x: sx, y: sy, speed: 1.2, hold: 0.9, screen: true }], this.openSlot(['LW', 'RW', 'TOP', 'LS', 'RS'], big));
  }

  /** Arrange the floor for the situation this key moment starts from. */
  private setupScenario(sc: Scenario): void {
    this.scenario = sc;
    this.ft = { left: 0, made: 0 };
    this.lob = false;
    const best = (f: (e: Ent) => number, pool = this.off): number => this.off.indexOf(pool.reduce((a, b) => (f(b) > f(a) ? b : a)));
    const place = (e: Ent, x: number, y: number) => { e.x = x; e.y = y; e.tx = x; e.ty = y; e.vx = 0; e.vy = 0; };
    const putHome = (e: Ent, n: SlotName) => { e.home = n; const q = SLOT[n]; place(e, q[0], q[1]); };
    const setBall = (i: number) => { this.handler = i; const h = this.off[i]; this.lag = { x: h.x, y: h.y }; this.ball.x = h.x; this.ball.y = h.y; };
    const resetDef = () => this.def.forEach((d, i) => { const t = this.defTarget(i); place(d, t.x, t.y); d.slow = 0; });
    const clockTo = (sec: number) => { if (!this.periodEnds) this.shotClock = Math.min(sec, this.clock); };
    if (sc === 'fastbreak') {
      const hi = best(e => e.p.ratings.spd + e.p.ratings.hnd, this.off.slice(0, 3));
      const rest = this.off.map((_, i) => i).filter(i => i !== hi).sort((a, b) => this.off[b].p.ratings.spd - this.off[a].p.ratings.spd);
      const [w1, w2, t1, t2] = rest;
      place(this.off[hi], 120, 214);
      const side = Math.random() < 0.5 ? 1 : -1;
      place(this.off[w1], 120 - side * 62, 196); place(this.off[w2], 120 + side * 62, 196);
      place(this.off[t1], 96, 252); place(this.off[t2], 146, 254);
      // one wing runs to the rim for the lob, the other spots up in the corner
      this.send(this.off[w1], [{ x: HOOP.x - side * 13, y: HOOP.y + 18, speed: 1.1, hold: 1.4 }], side > 0 ? 'LC' : 'RC');
      this.send(this.off[w2], [], side > 0 ? 'RC' : 'LC');
      this.send(this.off[t1], [], 'LS', 1.0); this.send(this.off[t2], [], 'RS', 1.2);
      setBall(hi);
      // only two defenders are back; the rest trail the play
      place(this.def[hi], 120, 132);
      place(this.def[w1], HOOP.x, HOOP.y + 28);
      place(this.def[w2], 120 + side * 52, 250); this.def[w2].slow = 1.8;
      place(this.def[t1], 62, 264); this.def[t1].slow = 2.6;
      place(this.def[t2], 178, 266); this.def[t2].slow = 2.8;
      this.playT = 99; this.driveReacted = true;
      clockTo(10);
    } else if (sc === 'pnr') {
      const al = SETS[6];
      this.off.forEach((e, i) => putHome(e, al[i]));
      place(this.off[0], 120, 196);
      setBall(0); resetDef();
      this.callBallScreen(this.off[4]);
      this.playT = 3;
    } else if (sc === 'post') {
      const bi = best(e => e.p.ratings.fin + e.p.ratings.reb * 0.3, this.off.slice(3));
      const side = Math.random() < 0.5 ? -1 : 1;
      const al: SlotName[] = side < 0 ? ['RS', 'RW', 'LW', 'RC', 'TOP'] : ['LS', 'LW', 'RW', 'LC', 'TOP'];
      let k = 0;
      this.off.forEach((e, i) => { if (i !== bi) putHome(e, al[k++]); });
      this.off[bi].home = side < 0 ? 'LB' : 'RB';
      place(this.off[bi], HOOP.x + side * 34, HOOP.y + 30);
      setBall(bi); resetDef();
      this.grace = 1.4; this.playT = 2.5;
      clockTo(12);
    } else if (sc === 'iso') {
      const si = best(e => e.p.ratings.hnd + e.p.ratings.sht + e.p.ratings.fin);
      const side = Math.random() < 0.5 ? -1 : 1;
      // everyone else clears to the far side
      const far: SlotName[] = side < 0 ? ['RC', 'RW', 'RS', 'RB'] : ['LC', 'LW', 'LS', 'LB'];
      let k = 0;
      this.off.forEach((e, i) => { if (i !== si) putHome(e, far[k++]); });
      this.off[si].home = side < 0 ? 'LW' : 'RW';
      place(this.off[si], HOOP.x + side * 66, 138);
      setBall(si); resetDef();
      this.playT = 99; this.driveReacted = true;
      clockTo(12);
    } else if (sc === 'open') {
      const si = best(e => e.p.ratings.sht);
      const spot = (['RW', 'LW', 'RC', 'LC', 'TOP'] as SlotName[])[Math.floor(Math.random() * 5)];
      const others = PERIMETER.filter(n => n !== spot);
      let k = 0;
      this.off.forEach((e, i) => { if (i !== si) putHome(e, e.slot >= 3 ? (k++ % 2 ? 'LB' : 'RB') : others[(k++ * 2) % others.length]); });
      putHome(this.off[si], spot);
      setBall(si); resetDef();
      // his man is late: he starts well off and closes out
      const h = this.off[si], d = this.def[si];
      const dx = HOOP.x - h.x, dy = HOOP.y - h.y, dl = Math.hypot(dx, dy) || 1;
      place(d, h.x + (dx / dl) * 40, h.y + (dy / dl) * 40); d.slow = 0.5;
      this.lag = { x: d.x, y: d.y };
      clockTo(6);
    } else if (sc === 'lateclock') {
      clockTo(7);
    } else if (sc === 'inbound') {
      // the worst shooter takes it out on the right sideline; two cut to get open, two space the floor
      const ib = best(e => -e.p.ratings.sht - e.p.ratings.fin);
      const rest = this.off.map((_, i) => i).filter(i => i !== ib);
      place(this.off[ib], SIDE_R + 1, 132);
      const at: [number, number, SlotName][] = [[150, 112, 'RW'], [126, 150, 'TOP'], [92, 72, 'LB'], [60, 150, 'LS']];
      rest.forEach((i, k) => { const [x, y, n] = at[k]; place(this.off[i], x, y); this.off[i].home = n; });
      // the cuts: one pops to the wing, one curls to the top
      this.send(this.off[rest[0]], [{ x: 200, y: 104, speed: 1.15, hold: 0.6 }], 'RW');
      this.send(this.off[rest[1]], [{ x: 176, y: 160, speed: 1.1, hold: 0.6 }], 'RS', 0.5);
      setBall(ib); resetDef();
      // his man stands in his face on the line
      place(this.def[ib], SIDE_R - 13, 132);
      this.inbound = 5; this.inboundCount = 0; this.inbounder = ib; this.grace = 1;
      this.playT = 99; this.driveReacted = true;
      clockTo(14);
    } else if (sc === 'double') {
      const si = best(e => e.p.ratings.hnd + e.p.ratings.sht + e.p.ratings.fin);
      const side = Math.random() < 0.5 ? -1 : 1;
      const al: SlotName[] = side < 0 ? ['RW', 'RC', 'TOP', 'LB'] : ['LW', 'LC', 'TOP', 'RB'];
      let k = 0;
      this.off.forEach((e, i) => { if (i !== si) putHome(e, al[k++]); });
      this.off[si].home = side < 0 ? 'LW' : 'RW';
      place(this.off[si], HOOP.x + side * 70, 132);
      setBall(si); resetDef();
      // they leave the worst shooter to send help
      const leave = best(e => -e.p.ratings.sht, this.off.filter((_, i) => i !== si));
      this.trap = leave;
      const h = this.off[si];
      place(this.def[leave], h.x - side * 18, h.y - 10);
      this.playT = 99; this.driveReacted = true;
      clockTo(12);
    } else if (sc === 'needthree') {
      const si = best(e => e.p.ratings.sht);
      const spots: SlotName[] = ['TOP', 'RW', 'LW', 'RC', 'LC'];
      let k = 1;
      this.off.forEach((e, i) => putHome(e, i === si ? spots[0] : spots[k++]));
      setBall(si); resetDef();
      this.needThree = true;
      clockTo(12);
    } else if (sc === 'freethrows') {
      const si = best(e => e.p.ratings.fin + e.p.ratings.hnd * 0.5);
      const lane: [number, number][] = [[PAINT_L - 6, 62], [PAINT_R + 6, 62], [PAINT_L - 6, 84], [150, 150]];
      let k = 0;
      this.off.forEach((e, i) => { if (i !== si) { const q = lane[k++]; place(e, q[0], q[1]); e.home = 'TOP'; e.route = []; } });
      place(this.off[si], HOOP.x, 106);
      setBall(si);
      const dl: [number, number][] = [[PAINT_L - 6, 50], [PAINT_R + 6, 50], [PAINT_R + 6, 74], [PAINT_L - 6, 96], [100, 150]];
      this.def.forEach((d, i) => place(d, dl[i][0], dl[i][1]));
      this.ft = { left: 2, made: 0 };
      this.playT = 99; this.driveReacted = true;
    }
    this.ball.z = 8;
  }
  private get ftMode(): boolean { return this.ft.left > 0; }

  /** The passer does not stand and watch: give-and-go to the rim, or fill an open spot. */
  private afterPass(from: Ent): void {
    this.trap = -1;
    if (this.inbound > 0) {
      // in from the sideline: the inbounder steps onto the floor and fills a spot
      this.inbound = 0;
      this.send(from, [{ x: SIDE_R - 24, y: from.y, speed: 1, hold: 0.1 }], this.openSlot(PERIMETER, from), 0.2);
      return;
    }
    if (this.practice) return;
    const sgn = from.x < HOOP.x ? -1 : 1;
    const farFromRim = Math.hypot(from.x - HOOP.x, from.y - HOOP.y) > 70;
    if (farFromRim && Math.random() < 0.5) this.send(from, [{ x: HOOP.x + sgn * 9, y: HOOP.y + 16, speed: 1.1, hold: 0.7 }], this.openSlot(sgn < 0 ? ['RC', 'RW'] : ['LC', 'LW'], from));
    else this.send(from, [], this.openSlot(from.slot >= 3 ? [...INSIDE, 'TOP'] : PERIMETER, from), 0.2);
    this.playT = Math.max(this.playT, 0.9);
  }

  private steer(e: Ent, tx: number, ty: number, sp: number, dt: number): void {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    let vx = 0, vy = 0;
    if (d > 1.5) { const m = Math.min(sp, d * 8); vx = (dx / d) * m; vy = (dy / d) * m; }
    const acc = 1 - Math.exp(-dt * 10);
    e.vx += (vx - e.vx) * acc; e.vy += (vy - e.vy) * acc;
    e.x += e.vx * dt; e.y += e.vy * dt;
  }

  // ---- render -----------------------------------------------------------------------
  private render(): void {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.court, 0, 0);
    g.translate(0, TOP);
    { const span = raftersSpan(this.theme.banners, this.theme.rafters?.retired?.length); drawCrowd(g, this.time, this.crowd, this.theme.crowdA, this.theme.crowdB, span.left, span.right); if (this.theme.fence) drawFence(g); }
    if (this.shake > 0) g.translate(Math.round((Math.random() - 0.5) * this.shake * 10), Math.round((Math.random() - 0.5) * this.shake * 10));
    if (this.off.length) {
      const s = this.s;
      const { primary: dj, secondary: dt } = defenseKit(s.offColors, s.defColors);
      const live = this.phase === 'live' || this.phase === 'charge';
      const ents = [...this.off, ...this.def].sort((a, b) => a.y - b.y);
      // pass aim line
      if (this.ptr.down && this.ptr.mode === 'mate' && this.phase === 'live') {
        const m = this.off[this.ptr.mate], h = this.off[this.handler];
        g.fillStyle = PAL.white;
        const n = Math.floor(Math.hypot(m.x - h.x, m.y - h.y) / 5);
        for (let i = 1; i < n; i++) g.fillRect(Math.round(h.x + ((m.x - h.x) * i) / n), Math.round(h.y - 12 + ((m.y - h.y) * i) / n), 1, 1);
      }
      this.drawGuideFloor();
    this.drawRack();
    this.drawReboundCue();
      if (this.style && (this.phase === 'finish' || this.hang > 0)) this.drawDunkFx(s.offColors);
      // the first moments of a play: your five flash rings at their feet, so you know which side is yours
      const since = this.time - this.startAt;
      const teamFlash = this.phase !== 'idle' && !this.contest && since < 1.6 && Math.floor(since * 5) % 2 === 0;
      const base = lum(s.offColors.primary) > 0.75 ? s.offColors.secondary : s.offColors.primary, teamRing = lum(base) < 0.55 ? shade(base, 1.7) : base;
      let hoopDrawn = false;
      for (const e of ents) {
        if (!hoopDrawn && e.y >= HOOP.y - 3) { drawHoop(g, this.netKick, this.rimShake, this.time, this.rimGlow); hoopDrawn = true; }
        const isH = e.off && this.off[this.handler] === e;
        drawPlayer(g, {
          x: e.x, y: e.y, player: e.p, jersey: e.off ? s.offColors.primary : dj, trim: e.off ? s.offColors.secondary : dt,
          run: e.run, face: e.face, lift: e.lift, pose: this.poseOf(e, isH), up: e.off ? e.vy < 14 : e.vy < -14,
          ring: isH && this.phase !== 'pass' && this.phase !== 'idle' ? PAL.yellow : this.ptr.mode === 'mate' && e.off && this.off[this.ptr.mate] === e ? PAL.white : e.off && teamFlash ? teamRing : undefined,
          dizzy: e.stun > 0 ? this.time : 0,
          ...(isH && this.style && this.dunkPose && (this.phase === 'finish' || this.hang > 0) ? this.posed() : {}),
        });
      }
      if (!hoopDrawn) drawHoop(g, this.netKick, this.rimShake, this.time, this.rimGlow);
      // a player on fire
      for (const e of this.off) {
        if ((this.hot[e.p.id] ?? 0) < 3 || e !== this.off[this.handler]) continue;
        for (let k = 0; k < 5; k++) {
          const fy = ((this.time * 28 + k * 5) % 14);
          g.fillStyle = k % 2 ? '#ff8a3c' : PAL.yellow;
          g.fillRect(Math.round(e.x - 5 + k * 2.5 + Math.sin(this.time * 9 + k) * 1.5), Math.round(e.y - e.lift - spriteHeight(e.p) - 2 - fy), 2, 2);
        }
      }
      // star players wear a small gold star over their heads
      for (const e of ents) {
        if (ovr(e.p) < STAR_OVR) continue;
        const sx = Math.round(e.x), sy = Math.round(e.y - e.lift - spriteHeight(e.p) - (e.off && this.off[this.handler] !== e && live ? 16 : 7));
        g.fillStyle = PAL.ink; g.fillRect(sx - 3, sy - 1, 7, 3); g.fillRect(sx - 1, sy - 3, 3, 7);
        g.fillStyle = PAL.yellow; g.fillRect(sx - 2, sy, 5, 1); g.fillRect(sx, sy - 2, 1, 5); g.fillRect(sx - 1, sy - 1, 3, 3);
      }
      this.drawHandlerArrow();
      // taking it out: his five seconds over his head, and what to do, in words
      if (this.inbound > 0 && this.phase === 'live') {
        const ib = this.off[this.handler], n = Math.ceil(this.inbound);
        drawText(g, String(n), ib.x - 4, ib.y - spriteHeight(ib.p) - 26, n <= 2 ? PAL.red : PAL.white, { scale: 3, align: 'center', outline: PAL.ink });
        if (Math.floor(this.time * 2.5) % 4 !== 3) drawText(g, this.usedKeys ? 'PRESS 1-4 TO PASS IT IN' : 'TAP A TEAMMATE TO PASS IT IN', W / 2, 172, PAL.yellow, { align: 'center', outline: PAL.ink });
      }
      // badges: the man with the ball shows his, and a Lockdown defender is worth knowing about
      if (live && !this.ftMode) {
        const hb = this.off[this.handler], b = badgeOf(hb.p);
        if (b && this.phase === 'live' && !this.arrowOn()) drawText(g, BADGES[b].court, hb.x, hb.y + 7, PAL.yellow, { align: 'center', outline: PAL.ink });
        for (const d of this.def) if (hasBadge(d.p, 'lockdown')) drawText(g, 'LOCKDOWN', d.x, d.y + 5, PAL.red, { align: 'center', outline: PAL.ink });
      }
      // labels
      if (live) {
        let n = 0;
        this.off.forEach((e, i) => {
          if (i === this.handler) return;
          n++;
          const open = this.nearestDef(e.x, e.y).d > 20;
          const top = e.y - spriteHeight(e.p) - 9;
          drawText(g, this.usedKeys ? String(n) : POSITIONS[e.slot], e.x, top, open ? PAL.green : '#e8e0d0', { align: 'center', outline: PAL.ink });
        });
      }
      if (this.phase !== 'idle') drawBall(g, this.ball.x, this.ball.y, this.ball.z);
      for (const sp of this.sparks) { g.fillStyle = sp.t < 0.2 ? PAL.white : PAL.yellow; g.fillRect(Math.round(sp.x), Math.round(sp.y), 2, 2); }
      if (this.phase === 'charge') this.drawAim();
      this.drawGuideOver();
      // joystick
      if (this.ptr.down && this.ptr.mode === 'drag' && this.phase === 'live') {
        g.fillStyle = 'rgba(255,255,255,0.35)';
        const { x0, y0 } = this.ptr;
        for (let a = 0; a < 16; a++) g.fillRect(Math.round(x0 + Math.cos((a / 16) * 6.283) * 10), Math.round(y0 + Math.sin((a / 16) * 6.283) * 10), 1, 1);
        const dx = this.ptr.x - x0, dy = this.ptr.y - y0, d = Math.hypot(dx, dy) || 1, m = Math.min(10, d);
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.fillRect(Math.round(x0 + (dx / d) * m) - 1, Math.round(y0 + (dy / d) * m) - 1, 3, 3);
      }
      // shot clock: on top of the backboard, where the eyes go to aim
      if (this.phase !== 'over' && this.phase !== 'idle' && this.clockOn) {
        const sc = Math.ceil(this.shotClock), low = sc <= 5, flash = low && Math.floor(this.time * 6) % 2 === 0;
        const bx = HOOP.x - 13, by = HOOP.y - RIM_Z - 37;
        g.fillStyle = PAL.ink; g.fillRect(bx - 1, by - 1, 28, 18);
        g.fillStyle = low ? (flash ? PAL.red : '#5a1420') : '#3a3660'; g.fillRect(bx, by, 26, 16);
        g.fillStyle = PAL.ink; g.fillRect(bx + 2, by + 2, 22, 12);
        drawText(g, String(sc).padStart(2, '0'), HOOP.x, by + 3, low ? PAL.red : PAL.yellow, { scale: 2, align: 'center' });
        // and in the last five seconds, counted down over the man with the ball
        if (low && this.shotClock > 0) {
          const hh = this.off[this.handler];
          drawText(g, String(sc), hh.x, hh.y - spriteHeight(hh.p) - 30, flash ? PAL.red : PAL.white, { scale: 3, align: 'center', outline: PAL.ink });
        }
        if (this.guide?.clock !== undefined && !low && Math.floor(this.time * 3) % 2 === 0) drawText(g, 'SHOT CLOCK', HOOP.x + 44, by + 6, PAL.yellow, { align: 'center', outline: PAL.ink });
      }
    }
    if (!this.off.length) drawHoop(g, this.netKick, 0, this.time);
    g.setTransform(1, 0, 0, 1, 0, TOP);
    for (const p of this.popups) {
      const rise = Math.min(1, p.t * 6);
      const y = p.y - p.t * 10 + (1 - rise) * 6;
      if (p.t > 1.05 && Math.floor(p.t * 30) % 2) continue;
      drawText(g, p.text, W / 2, y, p.color, { scale: p.scale, align: 'center', outline: PAL.ink });
    }
    if (this.phase === 'live' || this.phase === 'charge') this.drawShootButton();
    if (this.flash > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(0.6, this.flash * 2)})`; g.fillRect(0, -TOP, W, VIEW_H); }
    // blit, crisp
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(c.clientWidth * dpr)), ch = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    this.out.imageSmoothingEnabled = false;
    if (this.cine.on) this.blitCine(cw, ch);
    else this.out.drawImage(this.buf, 0, 0, cw, ch);
  }

  /** The dunker's body for this frame: the move in the air, then both hands on the rim. */
  private posed(): { hands: { x: number; y: number }[]; offArm?: 'down' | 'out'; tuck: number; up: boolean; pose: Pose } {
    const p = this.dunkPose!;
    if (this.phase !== 'finish') {
      const ry = HOOP.y - RIM_Z + 1;
      return { hands: this.style === 'onehand' || this.style === 'windmill' ? [{ x: HOOP.x, y: ry }] : [{ x: HOOP.x - 3, y: ry }, { x: HOOP.x + 3, y: ry }], offArm: 'down', tuck: 0, up: p.up, pose: 'jump' };
    }
    return { hands: p.hands, offArm: p.offArm, tuck: p.tuck, up: p.up, pose: 'jump' };
  }

  /** Ghosts of the dunker's flight and speed lines around him. */
  /** A yellow arrow under the man with the ball, pointing up at him: bouncing when a play starts or he catches it.
   *  Under him, because his defender stands between him and the basket and would hide anything over his head. */
  private arrowOn(): boolean {
    if (this.ftMode || this.contest || this.style || (this.phase !== 'live' && this.phase !== 'charge')) return false;
    if (this.handler !== this.markFor) { this.markFor = this.handler; this.markAt = this.time; }
    return this.time - this.markAt < 2.2;
  }
  private drawHandlerArrow(): void {
    if (!this.arrowOn()) return;
    const h = this.off[this.handler];
    if (!h) return;
    const since = this.time - this.markAt, g = this.g, w = 5;
    const bob = Math.round(Math.abs(Math.sin(since * 7)) * 4);
    const cx = Math.round(h.x), tip = Math.round(h.y) + 5 + bob;
    // the head, pointing up, then a short stem
    g.fillStyle = PAL.ink;
    for (let r = 0; r <= w; r++) g.fillRect(cx - r - 1, tip + r - 1, r * 2 + 3, 3);
    g.fillRect(cx - 2, tip + w + 1, 5, 5);
    g.fillStyle = PAL.yellow;
    for (let r = 0; r <= w; r++) g.fillRect(cx - r, tip + r, r * 2 + 1, 1);
    g.fillRect(cx - 1, tip + w + 1, 3, 4);
  }
  private drawDunkFx(colors: { primary: string; secondary: string }): void {
    const g = this.g, h = this.off[this.handler];
    if (!h) return;
    this.trail.forEach((tr, i) => {
      g.globalAlpha = 0.12 + 0.07 * i;
      drawPlayer(g, { x: tr.x, y: tr.y, player: h.p, jersey: colors.primary, trim: colors.secondary, run: -1, face: tr.face, lift: tr.lift, pose: 'jump' });
    });
    g.globalAlpha = 1;
    if (this.phase !== 'finish') return;
    const cx = h.x, cy = h.y - h.lift - 12;
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.floor(this.time * 12) * 0.37;
      for (let r = 15; r < 26; r += 2) g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.8), 1, 1);
    }
  }

  /** The slam cam: zoom in on the rim, tilt the floor away like a camera on a crane, and swing around. */
  private blitCine(cw: number, ch: number): void {
    const o = this.out, c = this.cine, T = c.t;
    const smooth = (v: number) => v * v * (3 - 2 * v);
    const e = smooth(clamp(Math.min(T / 0.3, (CINE_DUR - T) / 0.45), 0, 1));
    const z = 1 + (c.ball ? 0.85 : 1.3) * e;
    const sw = W / z, sh = VIEW_H / z;
    const sx = clamp(c.fx - sw / 2, 0, W - sw), sy = clamp(c.fy - sh * 0.48, 0, VIEW_H - sh);
    const tilt = 0.34 * e;                              // the far (top) rows take in more width: depth
    const swing = Math.sin(T * 2.3) * 0.2 * e;           // top and bottom slide against each other: an orbit
    const N = 60;
    o.fillStyle = '#0b0a14'; o.fillRect(0, 0, cw, ch);
    for (let i = 0; i < N; i++) {
      const v = i / N;
      const srcW = Math.min(W, sw * (1 + tilt * (0.5 - v)));
      const srcX = clamp(sx + (sw - srcW) / 2 + swing * sw * (0.5 - v), 0, W - srcW);
      const dy = Math.floor(v * ch), dh = Math.floor((i + 1) / N * ch) - dy + 1;
      o.drawImage(this.buf, srcX, sy + v * sh, srcW, sh / N, 0, dy, cw, dh);
    }
    // camera flashes in the crowd
    if (Math.random() < 0.5) { o.fillStyle = 'rgba(255,255,255,0.85)'; const k = Math.max(2, Math.round(cw / W) * 2); o.fillRect(Math.random() * cw, Math.random() * ch * 0.18, k, k); }
    // letterbox bars and the shot's name
    const bar = Math.round(ch * 0.075 * e), k = Math.max(1, Math.round(cw / W));
    o.fillStyle = '#000'; o.fillRect(0, 0, cw, bar); o.fillRect(0, ch - bar, cw, bar);
    if (e > 0.6) {
      // a blinking red recording light, then the shot's name
      const lx = Math.round(cw * 0.04), ly = Math.round(bar / 2 - 2.5 * k);
      if (Math.floor(T * 3) % 2) { o.fillStyle = '#ff3b3b'; o.fillRect(lx, ly, 5 * k, 5 * k); }
      drawText(o, c.label, lx + 8 * k, ly, '#ffffff', { scale: k });
      drawText(o, 'REPLAY', Math.round(cw * 0.96), ch - Math.round(bar / 2 + 2.5 * k), PAL.yellow, { scale: k, align: 'right' });
    }
  }

  private drawShootButton(): void {
    const g = this.g, held = this.btn.down && this.phase === 'charge';
    const disc = (r: number, col: string) => {
      g.fillStyle = col;
      for (let y = -r; y <= r; y++) { const half = Math.floor(Math.sqrt(r * r - y * y)); g.fillRect(BTN.x - half, BTN.y + y, half * 2 + 1, 1); }
    };
    disc(BTN.r, held ? 'rgba(255,138,60,0.95)' : 'rgba(20,18,31,0.55)');
    disc(BTN.r - 2, held ? 'rgba(255,170,90,0.95)' : 'rgba(255,138,60,0.72)');
    const put = this.putback > 0 && !held;
    if (put && Math.floor(this.time * 10) % 2) disc(BTN.r - 2, 'rgba(255,210,60,0.95)');
    // the shot clock again, as a ring that drains around the button under your thumb
    if (this.clockOn) {
      const full = this.guide?.clock ?? 24, frac = clamp(this.shotClock / full, 0, 1), low = this.shotClock <= 5;
      const n = 56, lit = Math.ceil(n * frac);
      g.fillStyle = low ? (Math.floor(this.time * 6) % 2 ? PAL.red : PAL.white) : PAL.yellow;
      for (let i = 0; i < lit; i++) { const a = -Math.PI / 2 - (i / n) * Math.PI * 2; g.fillRect(Math.round(BTN.x + Math.cos(a) * (BTN.r + 2)), Math.round(BTN.y + Math.sin(a) * (BTN.r + 2)), 2, 2); }
    }
    if (this.usedKeys && !held) drawText(g, 'SPACE', BTN.x + 1, BTN.y + 6, put ? PAL.ink : PAL.yellow, { align: 'center', outline: put ? undefined : PAL.ink });
    if (held && !this.ftMode) drawText(g, this.usedKeys ? 'ESC: NO SHOT' : 'SLIDE OFF: NO SHOT', BTN.x + BTN.r - 1, BTN.y - BTN.r - 8, PAL.white, { align: 'right', outline: PAL.ink });
    drawText(g, held ? 'LET GO' : put ? 'PUT BACK' : 'SHOOT', BTN.x + 1, BTN.y - 2, held || put ? PAL.ink : PAL.white, { align: 'center', outline: held || put ? undefined : PAL.ink });
  }

  private poseOf(e: Ent, isHandler: boolean): Pose {
    if (e.act && e.actT > 0) return e.act;
    // after a make: the scorer pumps a fist, the man who was guarding him drops his head
    if (this.phase === 'over' && this.shot.made && this.shooter >= 0 && !this.ftMode) {
      if (e === this.off[this.shooter]) return 'celebrate';
      if (e === this.def[this.shooter]) return 'dejected';
    }
    if (isHandler) {
      // a dunk has its own poses; anything else at the rim is a one-handed reach
      if (this.phase === 'finish' || this.hang > 0) return this.style ? 'jump' : 'layup';
      if (this.phase === 'shot' && this.shot.type === 'layup' && e.armsUp > 0) return 'layup';
      if (this.phase === 'charge' || e.armsUp > 0) return 'shoot';
      if (this.phase === 'live') return this.dash.t > 0 ? 'cross' : 'dribble';
      return 'stand';
    }
    // hands up for the ball as it arrives
    if (this.phase === 'pass' && e.off && this.off[this.pass.to] === e && this.pass.t > this.pass.dur * 0.5) return 'catch';
    if (this.phase === 'rebound' && e.lift > 1) return 'rebound';
    if (e.lift > 1) return 'jump';
    if (e.armsUp > 0) return 'shoot';
    if (this.phase === 'rebound' && Math.hypot(e.x - this.reb.x1, e.y - this.reb.y1) < 16) return 'shoot';
    if (!e.off && this.def[this.handler] === e && (this.phase === 'live' || this.phase === 'charge') && e.stun <= 0) return 'defend';
    return 'stand';
  }

  /** A miss in the air: a ring closes on the spot where it will come down. Tap as it closes. */
  private drawReboundCue(): void {
    if (this.phase !== 'rebound' || this.contest) return;
    const rb = this.reb, g = this.g, left = rb.dur - rb.t;
    const target = 6, r = target + Math.max(0, left / rb.dur) * 22;
    const col = rb.jump >= 0 ? '#8f8ab8' : Math.abs(left) <= 0.1 ? PAL.green : Math.abs(left) <= 0.22 ? PAL.white : PAL.yellow;
    const ring = (rr: number, c: string) => { g.fillStyle = c; const n = Math.max(14, Math.round(rr * 3)); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.fillRect(Math.round(rb.x1 + Math.cos(a) * rr), Math.round(rb.y1 + Math.sin(a) * rr * 0.55), 2, 1); } };
    ring(target, 'rgba(255,255,255,0.55)');
    ring(r, col);
  }

  /** Three-point contest: the rack he is shooting from (or running to), with the balls still on it. */
  private drawRack(): void {
    const c = this.contest, g = this.g;
    if (!c || c.kind !== 'three' || !c.rack || this.phase === 'idle') return;
    const { x, y } = c.rack, side = x < HOOP.x ? -1 : 1;
    if (!this.atRack) {
      // where to run: a pulsing ring on the floor and an arrow over it
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 8), r = 10 + pulse * 3;
      g.fillStyle = 'rgba(95,211,95,0.25)';
      for (let yy = -7; yy <= 7; yy++) { const half = Math.floor(Math.sqrt(49 - yy * yy) * 1.4); g.fillRect(Math.round(x - half), Math.round(y + yy * 0.6), half * 2, 1); }
      g.fillStyle = PAL.green;
      for (let a = 0; a < 20; a++) { if ((a + Math.floor(this.time * 8)) % 2) continue; g.fillRect(Math.round(x + Math.cos((a / 20) * 6.283) * r * 1.3), Math.round(y + Math.sin((a / 20) * 6.283) * r * 0.6), 2, 1); }
      const by = y - 30 - Math.round(pulse * 3);
      g.fillRect(x - 1, by, 2, 6); g.fillRect(x - 3, by + 5, 6, 1); g.fillRect(x - 2, by + 6, 4, 1); g.fillRect(x - 1, by + 7, 2, 1);
    }
    // the rack stands just outside him, on the side away from the basket
    const rx = clamp(x + side * 13, 6, W - 16), ry = y - 6;
    g.fillStyle = PAL.ink; g.fillRect(rx - 1, ry + 2, 12, 2); g.fillRect(rx, ry + 4, 1, 5); g.fillRect(rx + 9, ry + 4, 1, 5);
    g.fillStyle = '#8f8ab8'; g.fillRect(rx - 1, ry + 1, 12, 1);
    const left = Math.max(0, (c.left ?? 1) - (this.phase === 'live' || this.phase === 'charge' ? 0 : 1));
    for (let i = 0; i < left; i++) {
      // the last ball on a rack is the money ball
      g.fillStyle = c.deep ? PAL.red : i === left - 1 ? PAL.yellow : PAL.ball;
      g.fillRect(rx + i * 4, ry - 2, 3, 3);
    }
  }

  /** Tutorial marks that lie on the floor, under the players. */
  private drawGuideFloor(): void {
    const gd = this.guide, g = this.g;
    if (!gd || this.phase !== 'live') return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    if (gd.target) {
      const { x, y } = gd.target, r = 11 + pulse * 2;
      g.fillStyle = 'rgba(255,210,60,0.22)';
      for (let yy = -8; yy <= 8; yy++) { const half = Math.floor(Math.sqrt(64 - yy * yy) * 1.3); g.fillRect(Math.round(x - half), Math.round(y + yy * 0.6), half * 2, 1); }
      g.fillStyle = PAL.yellow;
      for (let a = 0; a < 20; a++) { if ((a + Math.floor(this.time * 6)) % 2) continue; g.fillRect(Math.round(x + Math.cos((a / 20) * 6.283) * r * 1.3), Math.round(y + Math.sin((a / 20) * 6.283) * r * 0.6), 2, 1); }
      drawText(g, 'GO HERE', x, y - 20, PAL.yellow, { align: 'center', outline: PAL.ink });
    }
    if (gd.mate !== undefined && this.off[gd.mate] && gd.mate !== this.handler) {
      const m = this.off[gd.mate], r = 9 + pulse * 3;
      g.fillStyle = PAL.yellow;
      for (let a = 0; a < 18; a++) g.fillRect(Math.round(m.x + Math.cos((a / 18) * 6.283) * r), Math.round(m.y - 1 + Math.sin((a / 18) * 6.283) * r * 0.5), 2, 1);
    }
  }

  /** Tutorial marks on top of everything: labels and the demo finger. */
  private drawGuideOver(): void {
    const gd = this.guide, g = this.g;
    if (!gd || this.phase !== 'live') return;
    const h = this.off[this.handler];
    if (gd.mate !== undefined && this.off[gd.mate] && gd.mate !== this.handler) {
      const m = this.off[gd.mate];
      const num = this.off.map((_, i) => i).filter(i => i !== this.handler).indexOf(gd.mate) + 1;
      drawText(g, gd.demo === 'pull' ? 'PASS TO HIM' : this.usedKeys ? `PRESS ${num}` : 'TAP HIM', m.x, m.y - spriteHeight(m.p) - 18, PAL.yellow, { align: 'center', outline: PAL.ink });
    }
    if (!gd.demo || this.ptr.down) return;
    if (this.usedKeys && gd.demo !== 'pull') { this.drawKeyGuide(gd); return; }
    const t = this.time % 1.6;
    let fx = 0, fy = 0, pressed = true, label = '';
    if (gd.demo === 'hold') {
      // press the shoot button, hold it, lift off
      pressed = t < 1.25;
      fx = BTN.x + 4; fy = BTN.y - 6 - (pressed ? 0 : 6);
      drawText(g, pressed ? 'HOLD THIS' : 'LET GO', BTN.x, BTN.y - BTN.r - 10, PAL.yellow, { align: 'center', outline: PAL.ink });
    } else if (gd.demo === 'faketap') {
      // a quick tap on the shoot button: down and straight back up
      pressed = t % 0.8 < 0.18;
      fx = BTN.x + 4; fy = BTN.y - 6 - (pressed ? 0 : 6);
      drawText(g, 'TAP, DO NOT HOLD', BTN.x - 14, BTN.y - BTN.r - 10, PAL.yellow, { align: 'center', outline: PAL.ink });
    } else if (gd.demo === 'slide') {
      // hold the button, then slide off it before letting go
      const k = clamp((t - 0.6) / 0.5, 0, 1);
      pressed = t < 1.3;
      fx = BTN.x + 4 - 34 * k; fy = BTN.y - 6 - 14 * k - (pressed ? 0 : 6);
      drawText(g, k <= 0 ? 'HOLD' : pressed ? 'SLIDE OFF' : 'LET GO', BTN.x - 8, BTN.y - BTN.r - 10, PAL.yellow, { align: 'center', outline: PAL.ink });
    } else if (gd.demo === 'pull') {
      // start on your own player and pull straight away from the teammate, exactly as far as the pass needs
      const m = this.off[gd.mate ?? 1] ?? h;
      const dx = h.x - m.x, dy = h.y - m.y, d = Math.hypot(dx, dy) || 1;
      const len = d / AIM_GAIN + 2, k = clamp((t - 0.25) / 0.7, 0, 1);
      const sx = h.x, sy = h.y - 12;
      fx = sx + (dx / d) * len * k; fy = sy + (dy / d) * len * k; label = k <= 0 ? (this.usedKeys ? 'PRESS HERE' : 'TOUCH HIM') : k < 1 ? (this.usedKeys ? 'DRAG BACK' : 'PULL BACK') : 'LET GO';
      pressed = t < 1.3;
      g.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 8; i++) { const kk = (i / 8) * k; g.fillRect(Math.round(sx + (dx / d) * len * kk), Math.round(sy + (dy / d) * len * kk), 1, 1); }
    } else if (gd.demo === 'drag') {
      const tx = gd.target?.x ?? HOOP.x, ty = gd.target?.y ?? HOOP.y;
      const dx = tx - h.x, dy = ty - h.y, d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, t / 1.1);
      const sx = clamp(h.x + 34, 20, W - 20), sy = Math.min(H - 20, h.y + 26);
      fx = sx + (dx / d) * 26 * k; fy = sy + (dy / d) * 26 * k; label = 'DRAG';
      g.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 6; i++) { const kk = (i / 6) * k; g.fillRect(Math.round(sx + (dx / d) * 26 * kk), Math.round(sy + (dy / d) * 26 * kk), 1, 1); }
    } else if (gd.demo === 'tap') {
      const m = this.off[gd.mate ?? 1] ?? h;
      pressed = t % 0.8 < 0.35;
      fx = m.x + 5; fy = m.y - 10 + (pressed ? 0 : 5); label = '';
    } else {
      const k = Math.min(1, t / 0.22);
      pressed = t < 0.3;
      fx = h.x - 16 + 32 * k; fy = h.y + 26 - 8 * k; label = 'FLICK';
      if (pressed) { g.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 6; i++) g.fillRect(Math.round(h.x - 16 + 32 * k * (i / 6)), Math.round(h.y + 26 - 8 * k * (i / 6)), 1, 1); }
    }
    // a little pointing hand
    const X = Math.round(fx), Y = Math.round(fy);
    g.fillStyle = PAL.ink; g.fillRect(X - 2, Y - 1, 5, 9); g.fillRect(X - 4, Y + 3, 9, 8);
    g.fillStyle = pressed ? PAL.yellow : PAL.white; g.fillRect(X - 1, Y, 3, 7); g.fillRect(X - 3, Y + 4, 7, 6);
    g.fillStyle = PAL.ink; g.fillRect(X - 1, Y + 7, 1, 2); g.fillRect(X + 1, Y + 7, 1, 2);
    if (label) drawText(g, label, X, Y + 13, PAL.white, { align: 'center', outline: PAL.ink });
  }

  /** A key on the keyboard, lit while the demo "presses" it. */
  private keycap(label: string, x: number, y: number, lit: boolean): void {
    const g = this.g, w = Math.max(11, textWidth(label) + 6);
    g.fillStyle = PAL.ink; g.fillRect(Math.round(x - w / 2) - 1, y - 1, w + 2, 12);
    g.fillStyle = lit ? PAL.yellow : '#d8d4e8'; g.fillRect(Math.round(x - w / 2), y, w, lit ? 10 : 9);
    if (!lit) { g.fillStyle = '#8a86a8'; g.fillRect(Math.round(x - w / 2), y + 9, w, 1); }
    drawText(g, label, x, y + (lit ? 3 : 2), PAL.ink, { align: 'center' });
  }
  /** The tutorial demo for a computer: the keys to press, instead of a finger. */
  private drawKeyGuide(gd: Guide): void {
    const g = this.g, h = this.off[this.handler];
    const t = this.time % 1.6, label = (s: string, x: number, y: number) => drawText(g, s, x, y, PAL.yellow, { align: 'center', outline: PAL.ink });
    const bx = BTN.x - 6, by = BTN.y - BTN.r - 24;
    if (gd.demo === 'hold') { const on = t < 1.25; this.keycap('SPACE', bx, by, on); label(on ? 'HOLD' : 'LET GO', bx, by - 9); }
    else if (gd.demo === 'faketap') { const on = t % 0.8 < 0.18; this.keycap('SPACE', bx, by, on); label('TAP, DO NOT HOLD', bx - 12, by - 9); }
    else if (gd.demo === 'slide') { const esc = t > 0.7 && t < 1.2; this.keycap('SPACE', bx, by, t < 1.3); this.keycap('ESC', bx - 34, by, esc); label(t <= 0.7 ? 'HOLD SPACE' : 'THEN PRESS ESC', bx - 14, by - 9); }
    else if (gd.demo === 'drag' || gd.demo === 'flick') {
      // the WASD cluster, with the keys that point the right way lit
      const tx = gd.demo === 'flick' ? h.x + 40 : gd.target?.x ?? HOOP.x, ty = gd.demo === 'flick' ? h.y : gd.target?.y ?? HOOP.y;
      const dx = tx - h.x, dy = ty - h.y, on = t < 1.2;
      const cx = clamp(h.x + 44, 30, W - 30), cy = Math.min(H - 34, h.y + 10);
      this.keycap('W', cx, cy, on && dy < -8); this.keycap('A', cx - 13, cy + 13, on && dx < -8); this.keycap('S', cx, cy + 13, on && dy > 8); this.keycap('D', cx + 13, cy + 13, on && dx > 8);
      if (gd.demo === 'flick') { const sh = t > 0.5 && t < 1; this.keycap('SHIFT', cx - 40, cy + 13, sh); label(sh ? 'PRESS SHIFT' : 'HOLD A OR D', cx - 14, cy + 28); }
      else label('OR ARROWS', cx, cy + 28);
    }
    // 'tap' needs no demo: the teammate already says PRESS and his number
  }

  /** The aim: a dotted arc from the player to where the ball will come down, and a reticle there. */
  private drawAim(): void {
    const g = this.g, a = this.aim, h = this.off[this.handler];
    const { c } = this.contestAt(h);
    if (!this.ftMode && (a.kb || a.kind === 'shot')) {
      if (c > 0.3) drawText(g, 'CONTESTED', h.x, h.y + 6, PAL.red, { align: 'center', outline: PAL.ink });
      else if (c < 0.08) drawText(g, 'OPEN', h.x, h.y + 6, PAL.green, { align: 'center', outline: PAL.ink });
    }
    if (a.kind === 'none') {
      // touching him but not pulled yet: show which way to drag
      g.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 12; i++) g.fillRect(Math.round(h.x + Math.cos((i / 12) * 6.283) * 11), Math.round(h.y - 10 + Math.sin((i / 12) * 6.283) * 11), 1, 1);
      if (this.guide?.demo === 'pull') drawText(g, a.armed ? 'PULL FARTHER' : 'PULL AWAY FROM HIM', h.x, h.y + 8, PAL.yellow, { align: 'center', outline: PAL.ink });
      return;
    }
    const shot = a.kind === 'shot';
    const ex = a.tx + a.wx, ey = a.ty + a.wy;
    const d = Math.hypot(a.wx, a.wy);
    let col = shot ? (d <= R_SWISH ? PAL.green : d <= R_RIM ? PAL.yellow : PAL.white) : a.kind === 'pass' ? PAL.green : PAL.white;
    if (a.kind === 'lead' && (ex < SIDE_L || ex > SIDE_R || ey < BASE_Y)) col = PAL.red;
    // arc: a shot comes down on the rim, a pass stays low
    const sx = h.x, sy = h.y, zs = spriteHeight(h.p) + 4, ze = shot ? RIM_Z : 12;
    const arc = shot ? 20 + Math.hypot(ex - sx, ey - sy) * 0.14 : 5;
    const n = Math.max(6, Math.floor(Math.hypot(ex - sx, ey - sy) / 6));
    g.fillStyle = col;
    for (let i = 1; i < n; i++) {
      if ((i + Math.floor(this.time * 10)) % 2) continue;
      const k = i / n;
      g.fillRect(Math.round(sx + (ex - sx) * k), Math.round(sy + (ey - sy) * k - (zs + (ze - zs) * k + Math.sin(k * Math.PI) * arc)), 2, 2);
    }
    if (shot) {
      // the reticle sits at rim height: get it over the rim, then let go
      const rx = Math.round(ex), ry = Math.round(ey - RIM_Z + 2);
      g.fillStyle = PAL.ink;
      g.fillRect(rx - 5, ry - 2, 11, 5); g.fillRect(rx - 2, ry - 5, 5, 11);
      g.fillStyle = col;
      g.fillRect(rx - 4, ry, 3, 1); g.fillRect(rx + 2, ry, 3, 1); g.fillRect(rx, ry - 4, 1, 3); g.fillRect(rx, ry + 2, 1, 3);
      g.fillRect(rx, ry, 1, 1);
    } else if (a.kind === 'pass' && this.off[a.mate]) {
      const m = this.off[a.mate];
      for (let i = 0; i < 16; i++) g.fillRect(Math.round(m.x + Math.cos((i / 16) * 6.283) * 10), Math.round(m.y - 1 + Math.sin((i / 16) * 6.283) * 5), 2, 1);
    } else {
      const rx = Math.round(ex), ry = Math.round(ey);
      g.fillRect(rx - 3, ry, 7, 1); g.fillRect(rx, ry - 2, 1, 5);
    }
  }
}

/** What the other team wears against you: their colors, turned around if they clash with yours. */
export function defenseKit(off: { primary: string; secondary: string }, def: { primary: string; secondary: string }): { primary: string; secondary: string } {
  const clash = colorDist(off.primary, def.primary) < 110;
  return clash ? { primary: def.secondary, secondary: def.primary } : def;
}
function colorDist(a: string, b: string): number {
  const p = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const x = p(a), y = p(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
