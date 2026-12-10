// Save slots: one franchise for everyone, a second with the Support Pack. The active slot is remembered on
// this device. Slot 1 is the save everyone already had: it never moves.
import { hasSupportPack } from './support';

export const SLOTS = 2;
const KEY = 'retro-hoops-slot';
export function activeSlot(): number {
  let n = 1;
  try { n = Number(localStorage.getItem(KEY)) || 1; } catch { /* default */ }
  // without the pack only the first slot is open (a second one stays safe, just closed)
  return n >= 1 && n <= SLOTS && (n === 1 || hasSupportPack()) ? n : 1;
}
export function rememberSlot(n: number): void { try { localStorage.setItem(KEY, String(n)); } catch { /* not kept */ } }
