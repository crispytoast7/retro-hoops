// The shoot-around behind the title: a loop of little plays, one player at a time. A pull-up jumper, a drive
// and a dunk (hanging on the rim), a crossover into a pull-up, a pass and a catch-and-shoot, a layup. Every make
// gets a fist pump. Pure: given the time, it says where everyone and the ball are.
import { HOOP, RIM_Z } from '../game/render';
import type { Pose } from '../game/render';

/** Where the five stand, and which way each faces. */
export const SPOTS: [number, number, number][] = [[120, 132, 0], [64, 102, 1], [176, 106, -1], [90, 176, 0], [154, 170, 0]];

export interface Act { x: number; y: number; lift: number; pose: Pose; run: number; face: number; hands?: { x: number; y: number }[] }
export interface ShowFrame { acts: Act[]; ball: { x: number; y: number; z: number }; kick: number; shake: number }

type Play = 'shot' | 'dunk' | 'cross' | 'pass' | 'layup';
const PLAYS: [Play, number][] = [['shot', 2.6], ['dunk', 3.4], ['cross', 3.2], ['pass', 3.2], ['layup', 2.8]];
const LOOP = PLAYS.reduce((s, [, d]) => s + d, 0);

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const ease = (f: number) => f * f * (3 - 2 * f);
const clamp01 = (f: number) => Math.max(0, Math.min(1, f));

/** A shot from (x0, y0): it rises, flies, drops through the net and bounces back toward (rx, ry). u in 0..1. */
function shotBall(u: number, x0: number, y0: number, rx: number, ry: number): { ball: ShowFrame['ball']; kick: number } {
  if (u < 0.08) return { ball: { x: x0, y: y0, z: 14 + u * 60 }, kick: 0 };
  if (u < 0.5) {
    const f = (u - 0.08) / 0.42, d = Math.hypot(HOOP.x - x0, HOOP.y - y0);
    return { ball: { x: lerp(x0, HOOP.x, f), y: lerp(y0, HOOP.y, f), z: 19 + (RIM_Z + 4 - 19) * f + Math.sin(f * Math.PI) * (24 + d * 0.18) }, kick: 0 };
  }
  if (u < 0.62) { const f = (u - 0.5) / 0.12; return { ball: { x: HOOP.x, y: HOOP.y, z: RIM_Z + 4 - f * 14 }, kick: 1 - f * 0.5 }; }
  const f = (u - 0.62) / 0.38;
  return { ball: { x: lerp(HOOP.x, rx, f), y: lerp(HOOP.y + 6, ry, f), z: Math.abs(Math.sin(f * Math.PI * 3)) * 14 * (1 - f) }, kick: Math.max(0, 0.5 - f) };
}
/** The ball on a dribble at his side. */
const dribble = (a: Act, t: number) => ({ x: a.x + (a.face < 0 ? -5 : 5), y: a.y + 1, z: 10 * Math.abs(Math.cos(t * 11)) });

export function showFrame(t: number, n: number): ShowFrame {
  const base = (i: number): Act => ({ x: SPOTS[i][0], y: SPOTS[i][1], lift: 0, pose: 'stand', run: -1, face: SPOTS[i][2] });
  const acts = Array.from({ length: n }, (_, i) => base(i));
  // which play, by whom, and how far through it
  const loop = Math.floor(t / LOOP), tl = t % LOOP;
  let k = 0, start = 0;
  while (k < PLAYS.length - 1 && tl >= start + PLAYS[k][1]) start += PLAYS[k++][1];
  const [play, dur] = PLAYS[k];
  const u = (tl - start) / dur;
  const who = (k * 2 + loop) % n, a = acts[who];
  const [sx, sy] = SPOTS[who];
  let ball = { x: sx, y: sy, z: 14 }, kick = 0, shake = 0;

  const jumper = (p: Act, v: number) => {
    const s = shotBall(v, p.x, p.y, p.x, p.y);
    if (v < 0.12) { p.pose = 'shoot'; p.lift = Math.sin((v / 0.12) * Math.PI) * 6; }
    if (v > 0.6 && v < 0.85) p.pose = 'celebrate';
    ball = s.ball; kick = s.kick;
  };

  if (play === 'shot') jumper(a, u);
  else if (play === 'dunk' || play === 'layup') {
    const dunk = play === 'dunk', side = sx < HOOP.x ? -1 : 1;
    const rx = HOOP.x + side * (dunk ? 3 : 10), ry = HOOP.y + (dunk ? 9 : 14);
    if (u < 0.45) {
      // the drive: dribbling hard at the rim
      const f = ease(u / 0.45);
      a.x = lerp(sx, rx, f); a.y = lerp(sy, ry, f); a.pose = 'dribble'; a.run = (t * 2.4) % 1; a.face = Math.sign(rx - sx) || 1;
      ball = dribble(a, t);
    } else if (u < 0.62) {
      // the take-off: up to the rim, ball in hand
      const f = (u - 0.45) / 0.17;
      a.x = rx; a.y = ry; a.lift = Math.sin(f * Math.PI * 0.5) * (dunk ? 20 : 12);
      a.pose = dunk ? 'jump' : 'layup'; a.face = -side;
      if (dunk) a.hands = [{ x: lerp(rx, HOOP.x, f), y: HOOP.y - RIM_Z - 4 * (1 - f) }];
      ball = { x: lerp(rx, HOOP.x, f), y: lerp(ry, HOOP.y, f), z: lerp(20, RIM_Z + 6, f) };
    } else if (u < (dunk ? 0.8 : 0.72)) {
      // through: a dunk hangs on the rim for a moment, a layup is laid in
      const f = (u - 0.62) / (dunk ? 0.18 : 0.1);
      a.x = rx; a.y = ry; a.face = -side;
      if (dunk) { a.lift = f < 0.6 ? 20 : lerp(20, 0, (f - 0.6) / 0.4); a.pose = 'jump'; if (f < 0.6) a.hands = [{ x: HOOP.x - side * 2, y: HOOP.y - RIM_Z }, { x: HOOP.x + side * 2, y: HOOP.y - RIM_Z }]; shake = f < 0.3 ? 1 - f / 0.3 : 0; }
      else { a.lift = lerp(12, 0, f); a.pose = 'layup'; }
      const nf = clamp01(f * 2);
      ball = nf < 1 ? { x: HOOP.x, y: HOOP.y, z: RIM_Z + 4 - nf * 18 } : { x: HOOP.x + side * 4, y: HOOP.y + 8, z: Math.abs(Math.sin(f * Math.PI * 2)) * 8 };
      kick = 1 - nf * 0.4;
    } else {
      // back to his spot, pumped
      const s0 = dunk ? 0.8 : 0.72, f = ease((u - s0) / (1 - s0));
      a.x = lerp(rx, sx, f); a.y = lerp(ry, sy, f); a.run = f < 1 ? (t * 1.6) % 1 : -1;
      a.pose = f < 0.35 ? 'celebrate' : 'stand'; a.face = Math.sign(sx - rx) || 0;
      ball = { x: a.x + 4, y: a.y + 1, z: f < 0.35 ? 0 : 10 * Math.abs(Math.cos(t * 9)) };
    }
  } else if (play === 'cross') {
    if (u < 0.5) {
      // between the legs, side to side, the ball low and quick
      const w = Math.sin(u * Math.PI * 7);
      a.x = sx + w * 5; a.pose = Math.abs(w) > 0.4 ? 'cross' : 'dribble'; a.face = w > 0 ? 1 : -1; a.run = (t * 3) % 1;
      ball = { x: a.x - a.face * 6 * Math.cos(u * Math.PI * 14), y: sy + 1, z: 2 + 5 * Math.abs(Math.sin(t * 16)) };
    } else jumper(a, (u - 0.5) / 0.5);
  } else {
    // a pass across the floor, the catch, and the shot
    const b = acts[(who + 2) % n];
    if (u < 0.4) {
      if (u < 0.15) { a.pose = 'pass'; a.face = Math.sign(b.x - a.x) || 1; }
      const f = clamp01((u - 0.08) / 0.24);
      ball = { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: 14 + Math.sin(f * Math.PI) * 6 };
      if (u > 0.26) { b.pose = 'catch'; b.face = Math.sign(a.x - b.x) || 0; }
    } else jumper(b, (u - 0.4) / 0.6);
  }
  return { acts, ball, kick, shake };
}
