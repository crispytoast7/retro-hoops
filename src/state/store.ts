// The current save in memory, with change notification and auto-save.
import { setHaptics } from './native';
import { useEffect, useState } from 'preact/hooks';
import { newLeague, NewGameOpts } from '../core/gen/league';
import { chooseTeam } from '../core/offseason/offseason';
import { Rng } from '../core/rng';
import type { Save } from '../core/types';
import { setMusic } from '../audio/music';
import { setSound } from '../audio/sfx';
import { askPersistent, loadStored, migrate, store } from './persist';
import { movedSave } from './moved';
import { enshrine } from './hall';
import { activeSlot, rememberSlot } from './slots';

let save: Save | null = null;
/** The save slot in use (1, or 2 with the Support Pack). */
let slot = 1;
export const currentSlot = (): number => slot;
let version = 0;
const subs = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
export let lastSaveOk = true;

function notify(): void { version++; subs.forEach(f => f()); }
function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void flush(); }, 250);
}
export async function flush(): Promise<void> {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (save) { save.savedAt = Date.now(); lastSaveOk = await store(save, slot); }
}

export const getSave = (): Save => save!;
export const hasSave = (): boolean => save !== null;

/** Re-render the calling component whenever the save changes. */
export function useSave(): Save {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(v => v + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return save!;
}

/** Run a change against the save with the seeded RNG, then notify and auto-save. */
export function act<T>(fn: (save: Save, rng: Rng) => T): T {
  const rng = new Rng(save!.rng);
  try {
    return fn(save!, rng);
  } finally {
    save!.rng = rng.state;
    notify();
    scheduleSave();
  }
}
/** A change kept without redrawing anything (the score of a game in progress, noted as it goes). */
export function touchQuiet(fn: (save: Save) => void): void { if (save) { fn(save); scheduleSave(); } }
/** A change that needs no randomness. */
export function touch(fn?: (save: Save) => void): void {
  fn?.(save!);
  notify();
  scheduleSave();
}

export async function boot(): Promise<boolean> {
  slot = activeSlot();
  save = await loadStored(slot);
  // a save brought over from the old address: take it, asking first if there is already a game here
  const moved = await movedSave().catch(() => null);
  if (moved) {
    const coach = moved.coach?.name ? `Coach ${moved.coach.name}, ` : '';
    const ok = !save || window.confirm(`Bring over your save from the old site (${coach}season ${moved.year})? It replaces the game on this site.`);
    if (ok) { save = moved; await store(save, slot); }
  }
  if (save) { setSound(save.settings.sound); setMusic(save.settings.music !== false); setHaptics(save.settings.haptics !== false); }
  return save !== null;
}
export function startLeague(opts: NewGameOpts): Save {
  // the career this replaces goes to the Hall of Coaches
  enshrine(save);
  save = newLeague(opts);
  notify();
  return save;
}
export function pickTeam(teamId: number): void {
  act((s, rng) => chooseTeam(s, teamId, rng));
  askPersistent();
  void flush();
}
export async function resetSave(): Promise<void> {
  enshrine(save);
  save = null;
  await store(null, slot);
  notify();
}
/** Switch to another save slot: this one is saved first, then the other one loads (or is empty, for a new game). */
export async function switchSlot(n: number): Promise<void> {
  if (n === slot) return;
  await flush();
  slot = n; rememberSlot(n);
  save = await loadStored(n);
  if (save) { setSound(save.settings.sound); setMusic(save.settings.music !== false); setHaptics(save.settings.haptics !== false); }
  notify();
}
/** A quick look at what is in a slot, for the slot picker. */
export async function peekSlot(n: number): Promise<{ coach: string; team: string; year: number } | null> {
  const s = n === slot ? save : await loadStored(n);
  if (!s || !s.teams?.length) return null;
  const t = s.teams[s.userTeamId];
  return { coach: s.coach.name, team: t ? `${t.city} ${t.name}` : '', year: s.year };
}

// Save before the tab goes away.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
  window.addEventListener('pagehide', () => { void flush(); });
}

// dev only: lets test scripts reach the live save
if (import.meta.env.DEV) (window as any).__store = { touch, getSave, act };
