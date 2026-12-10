// Service worker registration. Updates are offered on the title screen, never forced mid-game.
import { registerSW } from 'virtual:pwa-register';
import { isNative } from './native';

let apply: ((reload?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | null = null;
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
        if (canAuto()) applyUpdate();
      },
      // the browser only looks for a new version on a fresh load; a home-screen app that is resumed never does.
      // Look again whenever the game comes back to the front, on every change of screen (at most once a minute)
      // and every two minutes while it stays open.
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        registration = reg;
        check = () => { if (!waiting && navigator.onLine !== false) void reg.update().catch(() => { /* offline */ }); };
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastCheck = Date.now(); check?.(); } });
        setInterval(checkForUpdate, 2 * 60 * 1000);
      },
    });
  } catch { /* offline support is optional */ }
}
export const updateWaiting = (): boolean => waiting;
export const onUpdate = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
/**
 * Switch to the new version and reload. Done here rather than by the plugin: it only reloads for a version it
 * found itself, and most updates are found by our own checks (on resume, every two minutes), so the button
 * used to send the new version in and then sit there. Reload once it takes over, or after a moment regardless.
 */
let reloading = false;
/** The Update button: save first (but never wait on a stuck save for more than two seconds), then switch. */
export function updateNow(save: () => Promise<void>): void {
  void Promise.race([save().catch(() => { /* the save is also kept as it goes */ }), new Promise(r => setTimeout(r, 2000))]).then(applyUpdate);
}
export function applyUpdate(): void {
  if (reloading) return;
  const reload = () => { if (reloading) return; reloading = true; window.location.reload(); };
  const sw = navigator.serviceWorker;
  const go = (reg: ServiceWorkerRegistration | null | undefined) => {
    const w = reg?.waiting;
    if (!sw || !w) { reload(); return; } // already switched over (another tab did it): a reload picks it up
    sw.addEventListener('controllerchange', reload, { once: true });
    w.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(reload, 2500);
  };
  if (registration) go(registration);
  else if (sw) void sw.getRegistration().then(go, reload);
  else void apply?.(true);
}
