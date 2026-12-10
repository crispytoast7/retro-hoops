import { describe, expect, test } from 'vitest';
import { Warmup } from '../src/ui/titleShow';

/** A steady random source, so a failure can be replayed. */
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

describe('the title warmup', () => {
  test('a freestyle warmup: nobody teleports or sprints, everyone stays on the floor, for minutes', () => {
    for (const seed of [1, 2, 3]) {
      const w = new Warmup(5, seeded(seed)), dt = 1 / 30;
      let prev = w.frame(0), fastest = 0;
      const kinds = new Set<string>();
      for (let t = dt; t < 240; t += dt) {
        const f = w.frame(t);
        expect(f.acts.length).toBe(5);
        f.acts.forEach((a, i) => {
          expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
          expect(a.x).toBeGreaterThan(10); expect(a.x).toBeLessThan(230);
          fastest = Math.max(fastest, Math.hypot(a.x - prev.acts[i].x, a.y - prev.acts[i].y) / dt);
          kinds.add(a.pose);
        });
        prev = f;
      }
      // an easy jog, never a dash
      expect(fastest).toBeLessThan(90);
      // and over four minutes they really do mix it up: shots, dribble moves, dunks, celebrations
      for (const pose of ['shoot', 'dribble', 'jump', 'celebrate', 'cross']) expect(kinds.has(pose), pose).toBe(true);
    }
  });

  test('the makes are spaced out: the net never snaps twice within a beat', () => {
    for (const seed of [4, 5, 6]) {
      const w = new Warmup(5, seeded(seed)), dt = 1 / 60;
      let last = -99, prevKick = 0, closest = 99;
      for (let t = 0; t < 300; t += dt) {
        const k = w.frame(t).kick;
        if (k > 0.9 && prevKick < 0.5) { closest = Math.min(closest, t - last); last = t; }
        prevKick = k;
      }
      expect(closest).toBeGreaterThan(0.6);
    }
  });

  test('the easter egg: three balls stuck on the rim, and someone goes up to knock them out', () => {
    const w = new Warmup(5, seeded(9), 0.5), dt = 1 / 30;
    let prev = w.frame(0), fastest = 0, stuckFrames = 0, swats = 0;
    for (let t = dt; t < 180; t += dt) {
      const f = w.frame(t);
      f.acts.forEach((a, i) => { fastest = Math.max(fastest, Math.hypot(a.x - prev.acts[i].x, a.y - prev.acts[i].y) / dt); });
      // three balls up on the rim at once
      if (f.balls.filter(b => b.z > 30 && Math.abs(b.x - 120) <= 4 && Math.abs(b.y - 44) < 1).length >= 3) stuckFrames++;
      if (f.acts.some(a => a.pose === 'block' && a.lift > 18)) swats++;
      prev = f;
    }
    expect(stuckFrames).toBeGreaterThan(30);
    expect(swats).toBeGreaterThan(3);
    expect(fastest).toBeLessThan(90);
  });

  test('a club with fewer than five never breaks it', () => {
    for (const n of [0, 1, 3]) { const w = new Warmup(n); expect(() => { for (let t = 0; t < 30; t += 0.5) w.frame(t); }).not.toThrow(); }
  });
});
