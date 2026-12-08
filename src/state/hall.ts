// The Hall of Coaches lives on this device, outside any one save, so a career is remembered after a new game.
import { addToHall, hallEntry, hallWorthy } from '../core/org/legacy';
import type { HallEntry } from '../core/org/legacy';
import type { Save } from '../core/types';

const KEY = 'retro-hoops-hall';
export function loadHall(): HallEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** Put a career into the Hall (or update it, if it is already there). */
export function enshrine(save: Save | null): void {
  if (!save || !hallWorthy(save)) return;
  try { localStorage.setItem(KEY, JSON.stringify(addToHall(loadHall(), hallEntry(save)))); } catch { /* storage full or blocked */ }
}
