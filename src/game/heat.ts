// Heat: one meter for how your team is going in a game, built from the big moments you play yourself.
// Score them and you heat up; miss one and you cool off; let the other side run and it drains.
// Heating up steadies everyone's shot; on fire steadies it more, draws a double team on the ball,
// and every score you make sets off a full run in the simulated play, with their shots going cold.

export type HeatLevel = 0 | 1 | 2 | 3;
export const HEAT_NAMES: Record<HeatLevel, string> = { 0: 'STEADY', 1: 'WARM', 2: 'HEATING UP', 3: 'ON FIRE' };
export const HEAT_COLOR: Record<HeatLevel, string> = { 0: '#8fa4c8', 1: '#ffd23c', 2: '#ffa04d', 3: '#ff5a3c' };
/** What each level does, a line each, for the meter's explainer. */
export const HEAT_HELP: [HeatLevel, string][] = [
  [1, 'Score your big moments to heat up. Threes and dunks count most.'],
  [2, 'Every shot you take is steadier.'],
  [3, 'Steadier still. They double-team the ball, and each score you make sends their shots cold for a while.'],
  [0, 'A miss or a turnover cools you off. Let them go on a run and it drains.'],
];

export const heatLevel = (h: number): HeatLevel => (h >= 90 ? 3 : h >= 55 ? 2 : h >= 20 ? 1 : 0);

/** After one of your big moments: points scored, and whether it was a three, a dunk or an and-one. */
export function heatAfterMoment(h: number, points: number, big: boolean): number {
  if (points >= 2) return Math.min(100, h + (big ? 45 : 35));
  if (points === 1) return Math.min(100, h + 10);
  return Math.floor(h * 0.4);
}

/** Between your moments: a run by the other side takes some of it away. */
export function heatAfterRun(h: number, mine: number, theirs: number): number {
  return theirs - mine >= 8 ? Math.max(0, h - 15) : h;
}

/** How the arcade feels it: 0 nothing, 1 heating up, 2 on fire. */
export const fireOf = (h: number): 0 | 1 | 2 => (heatLevel(h) === 3 ? 2 : heatLevel(h) === 2 ? 1 : 0);
