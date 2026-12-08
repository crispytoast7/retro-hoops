// Little celebrations: credits that count up with a spinning coin, confetti for a win, a burst of stars for
// a level-up. All in steps so they look like the pixel art, and all off for anyone who asks for less motion.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PixelIcon } from './icons';

/** The last credit total the player saw, so a rise is counted up from there (across screens). */
let shownCredits: number | null = null;

/** Credits with the coin: when they rise, the coin spins, the number counts up and a "+N" floats away. */
export function Credits({ value, team }: { value: number; team?: string }) {
  const [shown, setShown] = useState(shownCredits ?? value);
  const [gain, setGain] = useState(0);
  const spin = useRef(0);
  useEffect(() => {
    const from = shownCredits ?? value;
    shownCredits = value;
    if (value <= from) { setShown(value); return; }
    setGain(value - from); spin.current++;
    const steps = Math.min(12, value - from), dt = 70;
    let i = 0;
    const t = setInterval(() => { i++; setShown(Math.round(from + ((value - from) * i) / steps)); if (i >= steps) clearInterval(t); }, dt);
    const clear = setTimeout(() => setGain(0), 1300);
    return () => { clearInterval(t); clearTimeout(clear); setShown(value); };
  }, [value]);
  return (
    <span class="credits head gold" title="Credits">
      <PixelIcon name="coin" size={14} class={gain ? 'coinspin' : ''} key={spin.current} />
      <span>{shown}</span>
      {gain > 0 && <span class="floatup">+{gain}</span>}
    </span>
  );
}

const CONF = ['#ffd23c', '#ff5a3c', '#4dc3ff', '#5ee07a', '#f4f4f4'];
/** Pixel confetti over the whole screen, once. */
export function Confetti({ n = 60 }: { n?: number }) {
  const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.7, dx: (Math.random() - 0.5) * 90, c: CONF[i % CONF.length], size: Math.random() < 0.3 ? 8 : 6,
  })), [n]);
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), 3200); return () => clearTimeout(t); }, []);
  if (!on) return null;
  return (
    <div class="fx-layer" aria-hidden="true">
      {bits.map(b => <span class="conf" style={{ left: `${b.left}%`, background: b.c, width: `${b.size}px`, height: `${b.size}px`, animationDelay: `${b.delay}s`, '--dx': `${b.dx}px` } as any} />)}
    </div>
  );
}

/** A big word with stars flying out of it, gone after a moment (or a tap). */
export function Burst({ text, sub, color }: { text: string; sub?: string; color?: string }) {
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), 1900); return () => clearTimeout(t); }, []);
  if (!on) return null;
  const stars = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return { dx: Math.cos(a) * 130, dy: Math.sin(a) * 95 }; });
  return (
    <div class="fx-layer burst" onClick={() => setOn(false)}>
      {stars.map(s => <span class="star" style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px` } as any} />)}
      <div class="burst-box">
        <div class="burst-text" style={color ? { color } : undefined}>{text}</div>
        {sub && <div class="burst-sub">{sub}</div>}
      </div>
    </div>
  );
}

const still = (): boolean => { try { return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; } catch { return false; } };
/** A number that ticks up from zero when it first shows (a final score, a total). */
export function CountUp({ value, ms = 700 }: { value: number; ms?: number }) {
  const [shown, setShown] = useState(() => (still() ? value : 0));
  useEffect(() => {
    if (still()) { setShown(value); return; }
    const steps = 14; let i = 0;
    const t = setInterval(() => { i++; setShown(Math.round((value * i) / steps)); if (i >= steps) clearInterval(t); }, ms / steps);
    return () => clearInterval(t);
  }, [value]);
  return <>{shown}</>;
}
