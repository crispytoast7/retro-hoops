// The Support Pack: one purchase in the iPhone app ($2.99) for a second save slot, a supporter badge on the
// world leaderboard and supporter-only courts and kits. Purchases are switched off until the App Store
// listing exists (PURCHASES_ON); until then nobody can buy it, and nothing here changes the game.
import { setSupporter } from '../core/org/progress';
import { isNative } from './native';

export const PACK_PRICE = '$2.99';
export const PACK_ID = 'app.retrohoops.game.supportpack';
/** Flip when the App Store product is live and the purchase plugin is in. Off: the pack is hidden everywhere. */
export const PURCHASES_ON = false;
/** Whether to show the pack at all: on sale, owned, or a developer testing it. */
export const showPack = (): boolean => PURCHASES_ON || hasSupportPack() || import.meta.env.DEV;

const KEY = 'retro-hoops-support';
export function hasSupportPack(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
function grant(on: boolean): void {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* not kept */ }
  setSupporter(on);
}
/** At start-up: tell the game whether the supporter looks are open. */
export function initSupport(): void { setSupporter(hasSupportPack()); }

/** Where it can be bought: only in the iPhone app. */
export const canBuyHere = (): boolean => PURCHASES_ON && isNative() && /iphone|ipad|ipod/i.test(navigator.userAgent);

export async function buySupportPack(): Promise<'ok' | 'off' | 'failed'> {
  if (!canBuyHere()) return 'off';
  // the App Store purchase goes here once the listing exists
  return 'failed';
}
export async function restoreSupportPack(): Promise<'ok' | 'none' | 'off'> {
  if (!canBuyHere()) return 'off';
  return 'none';
}
/** For testing on a computer while the store is off. */
export const devGrant = (on: boolean): void => { if (import.meta.env.DEV) grant(on); };
