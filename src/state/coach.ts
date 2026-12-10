// You: your coach's name and look belong to you, not to one save. They carry over to every new game
// (reputation and legacy do not: each game is a fresh career). Kept on this device next to the Hall of Coaches.
import type { Save } from '../core/types';

export interface Me { name: string; look: { skin: number; hair: number; hairColor: number } }
const KEY = 'retro-hoops-me';

export function loadMe(current?: Save | null): Me | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v.name === 'string' && v.look) return v as Me;
  } catch { /* fall through */ }
  // a coach from before this was kept: take the one in the current save
  return current ? { name: current.coach.name, look: { ...current.coach.look } } : null;
}
export function saveMe(me: Me): void {
  try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* storage full or blocked */ }
}
