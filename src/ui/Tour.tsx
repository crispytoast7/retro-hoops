// A walk through a club's buildings: one room at a time, drawn in pixels, with arrows to the next.
// Your own club (from Facilities) or another coach's (from the world leaderboard).
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { FacilityKey, Player, Save } from '../core/types';
import { FACILITY_KEYS } from '../core/types';
import { IH, IW, ROOM_NAME, drawInterior } from '../game/interiors';
import type { RoomOpts } from '../game/interiors';
import { makeCourt } from '../game/render';
import { COURTS, PATTERNS, courtFor, decorOf } from '../core/org/progress';
import type { PatternId } from '../core/org/progress';
import { sfx } from '../audio/sfx';
import { Modal } from './kit';

export type Rooms = Record<FacilityKey, Omit<RoomOpts, 't'>>;
/** The order you walk through them: the same left to right as the street view. */
const WALK: FacilityKey[] = ['scouting', 'training', 'store', 'arena', 'trophy', 'medical'];

/** Your club's rooms, as they are right now. */
export function myRooms(save: Save): Rooms {
  const me = save.teams[save.userTeamId];
  const f = courtFor(save, me.id);
  const retired = (me.retired ?? []).map(r => r.num);
  const court = makeCourt(me.colors.primary, me.colors.secondary, me.titles.length, f.wood, { years: me.titles, retired }, f.design);
  const people = me.lineup.map(id => save.players[id]).filter((p): p is Player => !!p);
  const bench = me.roster.map(id => save.players[id]).filter((p): p is Player => !!p && !people.includes(p));
  return Object.fromEntries(FACILITY_KEYS.map(k => {
    const fac = me.facilities[k] ?? { level: 1, condition: 100 };
    return [k, { key: k, level: Math.max(1, Math.min(5, fac.level)), condition: fac.condition, pending: fac.pending, p1: me.colors.primary, p2: me.colors.secondary,
      abbr: me.abbr, titles: me.titles, retired, decor: decorOf(save, k), people: [...people, ...bench].slice(0, 8), court }];
  })) as Rooms;
}

/** Another coach's rooms, from what the leaderboard knows about them. */
export interface TourLook { primary: string; secondary: string; abbr?: string; club?: string; court?: string; pat?: string; logo?: string; titles?: number[]; retired?: number[]; fac?: number[]; decor?: string[] }
export function lookRooms(l: TourLook): Rooms {
  const style = COURTS.find(c => c.id === l.court) ?? COURTS[0];
  const pat = PATTERNS.find(p => p.id === (l.pat as PatternId));
  const years = (l.titles ?? []).slice(-12);
  const design = { ...(pat ? pat.design : style.design), ...(l.club && l.abbr ? { wordmark: { name: l.club, abbr: l.abbr } } : {}), ...(l.logo ? { logo: l.logo } : {}) };
  const court = makeCourt(l.primary, l.secondary, years.length, style, { years, retired: l.retired ?? [] }, design);
  return Object.fromEntries(FACILITY_KEYS.map((k, i) => [k, {
    key: k, level: Math.max(1, Math.min(5, l.fac?.[i] ?? 1)), condition: 100, p1: l.primary, p2: l.secondary, abbr: l.abbr ?? 'HOME',
    titles: years, retired: l.retired ?? [], decor: l.decor?.[i] ?? 'auto', people: [] as Player[], court,
  }])) as Rooms;
}

/** The room canvas, animated (still when the device asks for less motion). */
export function RoomView({ room }: { room: Omit<RoomOpts, 't'> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(room);
  live.current = room;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const buf = document.createElement('canvas');
    buf.width = IW; buf.height = IH;
    const g = buf.getContext('2d')!, out = c.getContext('2d')!;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, last = -1e9;
    const t0 = performance.now();
    const frame = (now: number) => {
      if (!still) raf = requestAnimationFrame(frame);
      if (now - last < 50) return;
      last = now;
      drawInterior(g, { ...live.current, t: still ? 2.2 : (now - t0) / 1000 });
      const k = Math.max(1, Math.round((c.clientWidth * (window.devicePixelRatio || 1)) / IW));
      if (c.width !== IW * k) { c.width = IW * k; c.height = IH * k; }
      out.imageSmoothingEnabled = false;
      out.drawImage(buf, 0, 0, IW * k, IH * k);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} class="room" style={{ aspectRatio: `${IW} / ${IH}` }} />;
}

/** The tour: a room, arrows either side of its name, and whatever the caller puts under it. */
export function Tour({ rooms, start, title, onClose, children }: {
  rooms: Rooms; start: FacilityKey; title?: string; onClose: () => void; children?: (k: FacilityKey) => ComponentChildren;
}) {
  const [i, setI] = useState(Math.max(0, WALK.indexOf(start)));
  const k = WALK[i];
  const step = (d: number) => { setI(n => (n + d + WALK.length) % WALK.length); sfx.click(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <Modal onClose={onClose}>
      {title && <div class="tour-title">{title}</div>}
      <RoomView room={rooms[k]} />
      <div class="tour-nav">
        <button class="btn small" aria-label="Previous building" onClick={() => step(-1)}>◀</button>
        <div class="grow tour-name">{ROOM_NAME[k]}<div class="tour-dots">{WALK.map((_, n) => <i class={n === i ? 'on' : ''} />)}</div></div>
        <button class="btn small" aria-label="Next building" onClick={() => step(1)}>▶</button>
      </div>
      {children?.(k)}
      <button class="btn" onClick={onClose}>Close</button>
    </Modal>
  );
}
