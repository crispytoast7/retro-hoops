// Save storage: IndexedDB is the main store, localStorage is a fallback copy.
import { refreshBadges } from '../core/badges';
import { retireJersey } from '../core/org/jerseys';
import { SAVE_VERSION } from '../core/constants';
import type { Save } from '../core/types';
import { FACILITY_KEYS } from '../core/types';
import { fileGet, fileSet } from './native';

const DB = 'retro-hoops', STORE = 'kv';
// a save slot's keys: slot 1 keeps the names it always had, so nobody's save moves
const keyFor = (slot: number) => (slot === 1 ? 'save' : `save-${slot}`);
const lsFor = (slot: number) => (slot === 1 ? 'retro-hoops-save' : `retro-hoops-save-${slot}`);

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(slot: number): Promise<string | null> {
  const db = await openDb();
  return new Promise((res, rej) => {
    const r = db.transaction(STORE).objectStore(STORE).get(keyFor(slot));
    r.onsuccess = () => res((r.result as string) ?? null);
    r.onerror = () => rej(r.error);
  });
}
async function idbSet(v: string | null, slot: number): Promise<void> {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    if (v === null) tx.objectStore(STORE).delete(keyFor(slot)); else tx.objectStore(STORE).put(v, keyFor(slot));
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/** Upgrade older saves step by step. Returns null if the data is not a usable save. */
export function migrate(raw: unknown): Save | null {
  const s = raw as Save;
  if (!s || typeof s !== 'object' || typeof s.version !== 'number' || !Array.isArray(s.teams) || !s.players) return null;
  if (s.version > SAVE_VERSION) return null;
  // v1 is the first version; future migrations go here: if (s.version === 1) { ...; s.version = 2; }
  // buildings added after launch start at level 1
  for (const t of s.teams) if (t?.facilities) for (const k of FACILITY_KEYS) if (!t.facilities[k]) t.facilities[k] = { level: 1, condition: 100 };
  s.draftClass ??= [];
  s.tradeOffer ??= null;
  // saves from before badges: anyone who has already earned one gets it, quietly
  refreshBadges(s);
  // saves from before numbers could go up at more than one club: Hall of Famers who missed out get theirs now
  // at other clubs (yours is asked: see jerseyChoices)
  // (safe on every load: a player's number is never hung twice at the same club)
  if (Array.isArray(s.hallOfFame)) for (const h of s.hallOfFame) { const p = s.players[h.playerId]; if (p?.seasons) retireJersey(s, p, true, s.userTeamId); }
  return s;
}
function parse(text: string | null): Save | null {
  if (!text) return null;
  try { return migrate(JSON.parse(text)); } catch { return null; }
}

export async function loadStored(slot = 1): Promise<Save | null> {
  let a: Save | null = null, b: Save | null = null;
  try { a = parse(await idbGet(slot)); } catch { /* IndexedDB unavailable */ }
  try { b = parse(localStorage.getItem(lsFor(slot))); } catch { /* storage blocked */ }
  // in the phone apps, a third copy lives in the app's own files: the newest of the three wins
  const c = parse(await fileGet(slot));
  return [a, b, c].filter((x): x is Save => !!x).sort((x, y) => y.savedAt - x.savedAt)[0] ?? null;
}
export async function store(save: Save | null, slot = 1): Promise<boolean> {
  const text = save ? JSON.stringify(save) : null;
  let ok = false;
  try { await idbSet(text, slot); ok = true; } catch { /* fall through to localStorage */ }
  try { if (text === null) localStorage.removeItem(lsFor(slot)); else localStorage.setItem(lsFor(slot), text); ok = true; } catch { /* quota or blocked */ }
  if (await fileSet(text, slot)) ok = true;
  return ok;
}
export function askPersistent(): void {
  try { void navigator.storage?.persist?.(); } catch { /* optional */ }
}
