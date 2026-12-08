// A save carried over from the game's old address (crispytoast7.github.io). Browsers keep saves per address,
// so the rescue page there reads the old save and sends it here in the link: #moveSave=<gzip, base64url>.
import type { Save } from '../core/types';
import { migrate } from './persist';

const TAG = '#moveSave=';
/** The old address, where saves from before the move still sit in each browser. */
export const OLD_SITE = 'https://crispytoast7.github.io/';
const CHECKED = 'retro-hoops-oldcheck';

/**
 * On the new address with no save yet: look at the old address once, in case this browser played there.
 * The page there sends the save back in the link, or comes straight back with #noOldSave.
 * Returns true when it is on its way there (so nothing should render).
 */
export function checkOldSite(hasSave: boolean): boolean {
  if (typeof location === 'undefined' || location.hostname !== 'retrohoops.austinf.me') return false;
  try {
    if (location.hash === '#noOldSave') { localStorage.setItem(CHECKED, '1'); history.replaceState(null, '', location.pathname + location.search); return false; }
    if (hasSave || localStorage.getItem(CHECKED)) return false;
    localStorage.setItem(CHECKED, '1');
    if (localStorage.getItem(CHECKED) !== '1') return false; // storage blocked: never risk a loop
  } catch { return false; }
  location.replace(OLD_SITE + '?auto');
  return true;
}

async function unzip(b64: string): Promise<string> {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** The save in the link, if there is one (the link is cleaned up either way). */
export async function movedSave(): Promise<Save | null> {
  if (typeof location === 'undefined' || !location.hash.startsWith(TAG)) return null;
  const data = location.hash.slice(TAG.length);
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* fine */ }
  try { return migrate(JSON.parse(await unzip(data))); } catch { return null; }
}
