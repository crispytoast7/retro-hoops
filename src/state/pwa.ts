// Service worker registration. Updates are offered on the title screen, never forced mid-game.
import { registerSW } from 'virtual:pwa-register';
import { isNative } from './native';

let apply: ((reload?: boolean) => Promise<void>) | null = null;
/** Ask the server for a new version now (no more than once a minute; nothing to do offline or once one is waiting). */
let check: (() => void) | null = null;
let lastCheck = 0;
export function checkForUpdate(): void { if (check && Date.now() - lastCheck > 60_000) { lastCheck = Date.now(); check(); } }
let waiting = false;
const subs = new Set<() => void>();
/** Whether a new version may be applied without asking (set by the UI: true only where nothing can be lost). */
let canAuto: () => boolean = () => false;
export const setCanAuto = (f: () => boolean): void => { canAuto = f; };

export function initPwa(): void {
  if (import.meta.env.DEV) return;
  // inside the native iPhone or Android shell the files are already on the device: no service worker needed.
  // (Not `window.Capacitor`: the Capacitor library defines that in a plain browser too.)
  if (isNative()) return;
  try {
    apply = registerSW({
      onNeedRefresh() {
        // on the title screen nothing is in progress: take the new version straight away, no button needed
        // (if that cannot reload the page, the Update button is there as soon as he leaves the title screen)
        waiting = true; subs.forEach(f => f());
        if (canAuto()) void apply?.(true);
      },
      // the browser only looks for a new version on a fresh load; a home-screen app that is resumed never does.
      // Look again whenever the game comes back to the front, on every change of screen (at most once a minute)
      // and every two minutes while it stays open.
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        check = () => { if (!waiting && navigator.onLine !== false) void reg.update().catch(() => { /* offline */ }); };
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastCheck = Date.now(); check?.(); } });
        setInterval(checkForUpdate, 2 * 60 * 1000);
      },
    });
  } catch { /* offline support is optional */ }
}
export const updateWaiting = (): boolean => waiting;
export const onUpdate = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function applyUpdate(): void { void apply?.(true); }
