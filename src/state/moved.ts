// A save carried over from the game's old address (crispytoast7.github.io). Browsers keep saves per address,
// so the rescue page there reads the old save and sends it here in the link: #moveSave=<gzip, base64url>.
import type { Save } from '../core/types';
import { migrate } from './persist';

const TAG = '#moveSave=';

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
