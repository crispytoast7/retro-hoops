// The warmup behind the title: all five at once, each with his own ball, freestyling like a team before tip-off.
// Nobody follows a script: when a player finishes something he picks what is next (a three, a pull-up, a
// crossover, a layup, a dunk), jogs to a new spot to do it, and now and then two of them improvise an alley-oop.
// They take turns at the rim, jog rather than sprint, and never land on a spot someone else is using.
import { HOOP, RIM_Z } from '../game/render';
import type { Pose } from '../game/render';

/** Places on the floor: three-point spots, the elbows, the line, and deep on both sides. */
export const SPOTS: [number, number][] = [
  [120, 158], [46, 118], [194, 118], [30, 74], [210, 74], // 0 top, 1-2 wings, 3-4 corners (all threes)
  [88, 100], [152, 100], [120, 114], [70, 156], [170, 156], // 5-6 elbows, 7 the line, 8-9 deep
  [HOOP.x - 12, HOOP.y + 18], [HOOP.x + 12, HOOP.y + 18], // 10-11 under the rim, where a drive ends
];
const FLOOR = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Which side of the rim a drive from spot s goes up on (the middle alternates by player). */
const rimSide = (s: number, i: number) => (SPOTS[s][0] < HOOP.x ? -1 : SPOTS[s][0] > HOOP.x ? 1 : i % 2 ? 1 : -1);
const rimSpot = (s: number, i: number) => (rimSide(s, i) < 0 ? 10 : 11);
export interface Act { x: number; y: number; lift: number; pose: Pose; run: number; face: number; hands?: { x: number; y: number }[]; offArm?: 'down' | 'out' | 'up' }
export interface Ball { x: number; y: number; z: number }
export interface ShowFrame { acts: Act[]; balls: Ball[]; kick: number; shake: number }

type Kind = 'idle' | 'walk' | 'three' | 'mid' | 'cross' | 'layup' | 'dunk' | 'dunk1' | 'oop' | 'lob';
const DRIVES: Kind[] = ['layup', 'dunk', 'dunk1', 'oop'];
const WALK = 30; // px a second: an easy jog
const dist = (a: number, b: number) => Math.hypot(SPOTS[a][0] - SPOTS[b][0], SPOTS[a][1] - SPOTS[b][1]);

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const ease = (f: number) => f * f * (3 - 2 * f);
const seg = (u: number, a: number, b: number) => Math.max(0, Math.min(1, (u - a) / (b - a)));
const JOG = 1.25; // leg cycles a second: a jog, not a sprint

interface Out { a: Act; ball: Ball | null; kick: number; shake: number }

/** Dribbling in place (or holding the ball) at (x, y), between moves. */
function idle(i: number, t: number, x: number, y: number): Out {
  const holding = Math.sin(t * 0.7 + i * 2) > 0.55;
  return {
    a: { x, y, lift: 0, pose: holding ? 'stand' : 'dribble', run: -1, face: x < HOOP.x ? 1 : x > HOOP.x ? -1 : 0 },
    ball: holding ? { x: x + 4, y: y + 1, z: 11 } : { x: x + 5, y: y + 1, z: 9 * Math.abs(Math.cos(t * 4.2 + i)) },
    kick: 0, shake: 0,
  };
}

/** A jumper from where he stands: gather, rise, the flight (higher for a three), through, and back to him. */
function jumper(x: number, y: number, u: number, deep: boolean): Out {
  const a: Act = { x, y, lift: 0, pose: 'stand', run: -1, face: 0 };
  let ball: Ball = { x: x + 3, y: y + 1, z: 12 }, kick = 0;
  if (u < 0.22) { /* gather */ }
  else if (u < 0.32) { const f = seg(u, 0.22, 0.32); a.pose = 'shoot'; a.lift = Math.sin(f * Math.PI) * 7; ball = { x, y, z: 16 + f * 8 }; }
  if (u >= 0.3 && u < 0.64) {
    const f = seg(u, 0.3, 0.64), d = Math.hypot(HOOP.x - x, HOOP.y - y);
    ball = { x: lerp(x, HOOP.x, f), y: lerp(y, HOOP.y, f), z: 22 + (RIM_Z + 4 - 22) * f + Math.sin(f * Math.PI) * ((deep ? 34 : 24) + d * 0.16) };
  } else if (u >= 0.64 && u < 0.72) { const f = seg(u, 0.64, 0.72); ball = { x: HOOP.x, y: HOOP.y, z: RIM_Z + 4 - f * 16 }; kick = 1 - f * 0.4; }
  else if (u >= 0.72) {
    // the bounce comes back to him; a fist pump while it does
    const f = seg(u, 0.72, 1);
    ball = { x: lerp(HOOP.x, x + 4, f), y: lerp(HOOP.y + 6, y + 1, f), z: Math.abs(Math.sin(f * Math.PI * 3)) * 12 * (1 - f) + (f > 0.95 ? 11 : 0) };
    kick = Math.max(0, 0.6 - f * 2);
    if (f < 0.4) a.pose = 'celebrate';
  }
  return { a, ball, kick, shake: 0 };
}

/** To the rim and back: a layup, a two-hand dunk that hangs on the rim, or a one-hand slam. */
function attack(i: number, u: number, t: number, kind: 'layup' | 'dunk' | 'dunk1', from: number): Out {
  const [sx, sy] = SPOTS[from], [ex, ey] = SPOTS[rimSpot(from, i)];
  const side = rimSide(from, i);
  const dunk = kind !== 'layup', hang = kind === 'dunk';
  const rx = HOOP.x + side * (dunk ? 4 : 10), ry = HOOP.y + (dunk ? 10 : 14);
  const a: Act = { x: sx, y: sy, lift: 0, pose: 'dribble', run: -1, face: 0 };
  let ball: Ball = { x: sx + 4, y: sy + 1, z: 10 }, kick = 0, shake = 0;
  const peak = dunk ? 20 : 12, up = 0.4, at = 0.52, off = hang ? 0.66 : 0.58, down = hang ? 0.72 : 0.64;
  if (u < up) {
    // the approach: a jog with the ball
    const f = ease(seg(u, 0, up));
    a.x = lerp(sx, rx, f); a.y = lerp(sy, ry, f); a.run = (t * JOG) % 1; a.face = Math.sign(rx - sx) || 1;
    ball = { x: a.x + (a.face < 0 ? -5 : 5), y: a.y + 1, z: 9 * Math.abs(Math.cos(t * 5)) };
  } else if (u < at) {
    // the take-off, ball up to the rim
    const f = seg(u, up, at);
    a.x = rx; a.y = ry; a.lift = Math.sin(f * Math.PI * 0.5) * peak; a.face = -side;
    a.pose = dunk ? 'jump' : 'layup';
    if (dunk) { a.hands = [{ x: lerp(rx, HOOP.x, f), y: HOOP.y - RIM_Z - 5 * (1 - f) }]; a.offArm = kind === 'dunk1' ? 'out' : 'up'; }
    ball = { x: lerp(rx, HOOP.x, f), y: lerp(ry, HOOP.y, f), z: lerp(20, RIM_Z + 7, f) };
  } else if (u < down) {
    // through: the rim shakes on a dunk, and the two-hander hangs there a moment
    const f = seg(u, at, down);
    a.x = rx; a.y = ry; a.face = -side;
    const hold = seg(u, at, off) < 1;
    a.lift = hold ? peak : lerp(peak, 0, seg(u, off, down));
    a.pose = dunk ? 'jump' : 'layup';
    if (dunk && hold) { a.hands = hang ? [{ x: HOOP.x - 3, y: HOOP.y - RIM_Z }, { x: HOOP.x + 3, y: HOOP.y - RIM_Z }] : [{ x: HOOP.x, y: HOOP.y - RIM_Z }]; a.offArm = 'out'; }
    if (dunk) shake = Math.max(0, 1 - f * 3);
    const nf = Math.min(1, f * 2.5);
    ball = nf < 1 ? { x: HOOP.x, y: HOOP.y, z: RIM_Z + 4 - nf * 20 } : { x: HOOP.x + side * 5, y: HOOP.y + 8, z: Math.abs(Math.sin(f * Math.PI * 2)) * 8 };
    kick = 1 - nf * 0.4;
  } else {
    // a fist pump, the ball scooped up, a step under the rim (the jog out comes next)
    const f = seg(u, down, 1), back = ease(seg(f, 0.25, 1));
    a.x = lerp(rx, ex, back); a.y = lerp(ry, ey, back); a.face = Math.sign(ex - rx) || 0;
    a.pose = f < 0.25 ? 'celebrate' : 'dribble'; a.run = f > 0.25 && f < 0.98 ? (t * JOG) % 1 : -1;
    ball = f < 0.25 ? { x: HOOP.x + side * 5, y: HOOP.y + 9, z: 0 } : { x: a.x + (a.face < 0 ? -5 : 5), y: a.y + 1, z: 9 * Math.abs(Math.cos(t * 5)) };
  }
  return { a, ball, kick, shake };
}

/** A crossover, side to side at his spot, into a pull-up. */
function cross(i: number, u: number, t: number, at: number): Out {
  const [x, y] = SPOTS[at];
  if (u < 0.46) {
    const w = Math.sin(seg(u, 0, 0.46) * Math.PI * 4);
    const a: Act = { x: x + w * 4, y, lift: 0, pose: Math.abs(w) > 0.5 ? 'cross' : 'dribble', run: -1, face: w > 0 ? 1 : -1 };
    return { a, ball: { x: a.x - a.face * 5 * Math.cos(seg(u, 0, 0.46) * Math.PI * 8), y: y + 1, z: 2 + 4 * Math.abs(Math.sin(t * 7)) }, kick: 0, shake: 0 };
  }
  return jumper(x, y, seg(u, 0.46, 1), at <= 4);
}

/** The alley-oop: the passer lobs it up from his spot, the cutter goes up, catches it above the rim and slams it. */
function alleyOop(cut: number, cutFrom: number, passAt: number, u: number, t: number): { cutter: Out; passer: Out; ownBall: Ball } {
  const [cx, cy] = SPOTS[cutFrom], [px, py] = SPOTS[passAt], [ex, ey] = SPOTS[rimSpot(cutFrom, cut)];
  const side = rimSide(cutFrom, cut), rx = HOOP.x + side * 3, ry = HOOP.y + 10;
  const passer: Out = { a: { x: px, y: py, lift: 0, pose: 'stand', run: -1, face: 0 }, ball: null, kick: 0, shake: 0 };
  const cutter: Out = { a: { x: cx, y: cy, lift: 0, pose: 'stand', run: -1, face: 0 }, ball: null, kick: 0, shake: 0 };
  // he leaves his own ball where he started, and picks it up on the way out (it rides with him from there)
  let ball: Ball = { x: px + 4, y: py + 1, z: 12 };
  // the cutter: jog to the rim, up, the catch, the slam, the hang, down, and back
  if (u < 0.44) { const f = ease(seg(u, 0, 0.44)); Object.assign(cutter.a, { x: lerp(cx, rx, f), y: lerp(cy, ry, f), run: (t * JOG) % 1, face: Math.sign(rx - cx) || 1 }); }
  else if (u < 0.74) {
    const f = seg(u, 0.44, 0.52), hold = u < 0.66;
    Object.assign(cutter.a, { x: rx, y: ry, face: -side, pose: 'jump', lift: hold ? Math.sin(Math.min(1, f) * Math.PI * 0.5) * 24 : lerp(24, 0, seg(u, 0.66, 0.74)) });
    if (u < 0.53) cutter.a.hands = [{ x: HOOP.x - 2, y: HOOP.y - RIM_Z - 14 + f * 6 }, { x: HOOP.x + 3, y: HOOP.y - RIM_Z - 14 + f * 6 }];
    else if (hold) { cutter.a.hands = [{ x: HOOP.x - 3, y: HOOP.y - RIM_Z }, { x: HOOP.x + 3, y: HOOP.y - RIM_Z }]; cutter.shake = Math.max(0, 1 - seg(u, 0.53, 0.6)); }
  } else {
    const f = seg(u, 0.74, 1), back = ease(seg(f, 0.3, 1));
    Object.assign(cutter.a, { x: lerp(rx, ex, back), y: lerp(ry, ey, back), face: Math.sign(ex - rx) || 0, pose: f < 0.3 ? 'celebrate' : 'stand', run: f > 0.3 && f < 0.98 ? (t * JOG) % 1 : -1 });
  }
  // the passer: the lob, then a fist pump when it goes down
  if (u >= 0.18 && u < 0.27) { passer.a.pose = 'pass'; passer.a.face = Math.sign(rx - px) || 1; }
  if (u >= 0.74 && u < 0.84) passer.a.pose = 'celebrate';
  // the ball: lobbed high, caught at the top, slammed through, and rolled back to the passer
  if (u >= 0.2 && u < 0.5) { const f = seg(u, 0.2, 0.5); ball = { x: lerp(px, HOOP.x, f), y: lerp(py, HOOP.y, f), z: 14 + (RIM_Z + 16 - 14) * f + Math.sin(f * Math.PI) * 40 }; }
  else if (u >= 0.5 && u < 0.53) ball = { x: HOOP.x, y: HOOP.y, z: RIM_Z + 16 - seg(u, 0.5, 0.53) * 6 };
  else if (u >= 0.53 && u < 0.6) { const f = seg(u, 0.53, 0.6); ball = { x: HOOP.x, y: HOOP.y, z: RIM_Z + 8 - f * 26 }; cutter.kick = 1 - f * 0.4; }
  else if (u >= 0.6) { const f = seg(u, 0.6, 1); ball = { x: lerp(HOOP.x, px + 4, f), y: lerp(HOOP.y + 8, py + 1, f), z: Math.abs(Math.sin(f * Math.PI * 3)) * 10 * (1 - f) + (f > 0.95 ? 12 : 0) }; }
  passer.ball = ball;
  const ownBall = u < 0.8 ? { x: cx + 6, y: cy + 2, z: 0 } : { x: cutter.a.x + 5, y: cutter.a.y + 1, z: 9 * Math.abs(Math.cos(t * 5)) };
  return { cutter, passer, ownBall };
}

interface State { kind: Kind; t0: number; dur: number; at: number; to: number; partner: number }

/** The warmup itself: five players, each deciding his own next move. Call frame(t) with the time in seconds. */
export class Warmup {
  private st: State[] = [];
  private started = false;
  constructor(private n: number, private rnd: () => number = Math.random) { this.n = Math.max(0, Math.min(n, 5)); }

  private pick<T>(xs: T[]): T { return xs[Math.floor(this.rnd() * xs.length) % xs.length]; }
  /** Floor spots nobody is standing on or heading to. */
  private freeSpots(me: number): number[] {
    const taken = new Set(this.st.flatMap((s, i) => (i === me ? [] : [s.at, s.to])));
    return FLOOR.filter(x => !taken.has(x));
  }
  /** Somebody already going to the rim: the others wait their turn. */
  private rimBusy(me: number): boolean { return this.st.some((s, i) => i !== me && DRIVES.includes(s.kind)); }

  private set(i: number, kind: Kind, t0: number, dur: number, at: number, to = at, partner = -1): void {
    this.st[i] = { kind, t0, dur, at, to, partner };
  }
  /** What he does next, from where he is (spot `at`), starting at time t. */
  private next(i: number, t: number): void {
    const cur = this.st[i], at = cur.to;
    // after a drive he is under the rim; after a shot he moves on: either way, a jog to somewhere new
    if (cur.kind !== 'walk' && cur.kind !== 'idle' && (DRIVES.includes(cur.kind) || this.rnd() < 0.8)) {
      const free = this.freeSpots(i).filter(x => x !== at && x !== cur.at);
      const to = free.length ? this.pick(free) : at;
      if (to !== at) { this.set(i, 'walk', t, dist(at, to) / WALK, at, to); return; }
    }
    // just got here: a breath, a dribble or two
    if (cur.kind === 'walk') { this.set(i, 'idle', t, 0.3 + this.rnd() * 1.1, at); return; }
    // a move from here: what the spot suits, and the rim if it is free
    const three = at <= 4, deep = at === 8 || at === 9;
    const canDrive = !this.rimBusy(i) && at < 10;
    const r = this.rnd();
    if (canDrive && r < 0.12) {
      // an alley-oop with a teammate who is free at a spot
      const mates = this.st.map((s, j) => ({ s, j })).filter(({ s, j }) => j !== i && s.kind === 'idle' && s.at < 10);
      if (mates.length) {
        const mate = this.pick(mates).j, dur = Math.max(5.6, dist(at, rimSpot(at, i)) / 36 / 0.44);
        this.set(i, 'oop', t, dur, at, rimSpot(at, i), mate);
        this.set(mate, 'lob', t, dur, this.st[mate].at, this.st[mate].at, i);
        return;
      }
    }
    if (canDrive && r < (deep ? 0.55 : 0.45)) {
      const kind = this.pick<Kind>(['layup', 'dunk', 'dunk', 'dunk1']);
      const base = kind === 'layup' ? 4.6 : kind === 'dunk' ? 5.6 : 5.2;
      // a long way to the rim takes longer: the approach stays a jog
      this.set(i, kind, t, Math.max(base, dist(at, rimSpot(at, i)) / 36 / 0.4), at, rimSpot(at, i));
      return;
    }
    if (r < 0.75 || at >= 10) this.set(i, three ? 'three' : 'mid', t, three ? 3.4 : 3.2, at);
    else this.set(i, 'cross', t, 5.6, at);
  }

  frame(t: number): ShowFrame {
    const n = this.n;
    if (!this.started) {
      // everyone on his own spot, starting at different moments
      const spots = FLOOR.slice().sort(() => this.rnd() - 0.5);
      for (let i = 0; i < n; i++) this.set(i, 'idle', t, 0.2 + i * 0.7 + this.rnd() * 0.5, spots[i]);
      this.started = true;
    }
    // anyone whose move is over picks the next one (a lob ends with its alley-oop)
    for (let guard = 0; guard < 20; guard++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        const s = this.st[i];
        if (t >= s.t0 + s.dur) { this.next(i, s.t0 + s.dur); moved = true; }
      }
      if (!moved) break;
    }
    const outs: Out[] = [], extra: Ball[] = [];
    for (let i = 0; i < n; i++) {
      const s = this.st[i], u = Math.max(0, Math.min(1, (t - s.t0) / s.dur));
      const [x, y] = SPOTS[s.at];
      if (s.kind === 'idle' || s.kind === 'lob') outs[i] = idle(i, t, x, y);
      else if (s.kind === 'walk') {
        const [tx, ty] = SPOTS[s.to], f = ease(u);
        const a: Act = { x: lerp(x, tx, f), y: lerp(y, ty, f), lift: 0, pose: 'dribble', run: (t * JOG) % 1, face: Math.sign(tx - x) || 0 };
        outs[i] = { a, ball: { x: a.x + (a.face < 0 ? -5 : 5), y: a.y + 1, z: 9 * Math.abs(Math.cos(t * 5)) }, kick: 0, shake: 0 };
      } else if (s.kind === 'three' || s.kind === 'mid') outs[i] = jumper(x, y, u, s.kind === 'three');
      else if (s.kind === 'cross') outs[i] = cross(i, u, t, s.at);
      else if (s.kind === 'oop') outs[i] = idle(i, t, x, y);
      else outs[i] = attack(i, u, t, s.kind, s.at);
    }
    // the alley-oop moves two players at once
    for (let i = 0; i < n; i++) {
      const s = this.st[i];
      if (s.kind !== 'oop' || s.partner < 0 || s.partner >= n) continue;
      const u = Math.max(0, Math.min(1, (t - s.t0) / s.dur));
      const o = alleyOop(i, s.at, this.st[s.partner].at, u, t);
      outs[i] = o.cutter; outs[s.partner] = o.passer; extra.push(o.ownBall);
    }
    return {
      acts: outs.map(o => o.a),
      balls: [...outs.map(o => o.ball).filter((b): b is Ball => !!b), ...extra],
      kick: Math.max(0, ...outs.map(o => o.kick)),
      shake: Math.max(0, ...outs.map(o => o.shake)),
    };
  }
}
