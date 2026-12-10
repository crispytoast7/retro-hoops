// The Retro Hoops world leaderboard.
//   GET  /board  the top 100 (cached for a minute)
//   POST /sync   { key, entry? } -> stores your best career (if you joined) and returns the board and your rank
//   POST /leave  { key }         -> takes your row off the board
// No accounts: each device makes a random key and keeps it; the row is filed under a hash of it.
import { NAME_MAX, nameProblem } from '../../src/core/names/clean';

interface Env { DB: D1Database }
interface Look { skin: number; hair: number; hairColor: number; primary: string; secondary: string }
interface Entry { name: string; pts: number; tier: string; titles: number; w: number; l: number; seasons: number; clubs: string[]; active: boolean; look: Look | null }

const ORIGINS = new Set(['https://retrohoops.austinf.me', 'capacitor://localhost', 'https://localhost', 'http://localhost', 'http://localhost:5173']);
const TIERS: [string, number][] = [['Unknown', 0], ['Journeyman', 100], ['Respected', 250], ['Elite', 500], ['Legend', 900], ['Hall of Famer', 1400]];
const TOP = 100;
const MIN_GAP_MS = 10_000; // one write per device every ten seconds is plenty

const tierFor = (pts: number) => TIERS.reduce((t, [n, at]) => (pts >= at ? n : t), 'Unknown');
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Reject anything a real career could not produce. A determined cheat can still fake a plausible one. */
function clean(e: unknown): Entry | string {
  if (!e || typeof e !== 'object') return 'bad entry';
  const x = e as Record<string, unknown>;
  const name = typeof x.name === 'string' ? x.name.trim() : '';
  if (!name || name.length > NAME_MAX || nameProblem(name)) return 'bad name';
  if (!isInt(x.seasons, 1, 200)) return 'bad seasons';
  const seasons = x.seasons;
  if (!isInt(x.titles, 0, seasons)) return 'bad titles';
  if (!isInt(x.w, 0, seasons * 40) || !isInt(x.l, 0, seasons * 40)) return 'bad record';
  // at most about 100 points a season from games and titles, plus every milestone (740)
  if (!isInt(x.pts, 0, 760 + seasons * 100)) return 'bad points';
  const clubs = Array.isArray(x.clubs) ? x.clubs.filter((c): c is string => typeof c === 'string' && /^[A-Za-z .'-]{1,24}$/.test(c)).slice(0, 16) : [];
  return { name, pts: x.pts, tier: tierFor(x.pts), titles: x.titles, w: x.w, l: x.l, seasons, clubs, active: x.active === true, look: cleanLook(x.look) };
}

/** How the coach looks on the podium: the game's own sprite options and two club colors. */
function cleanLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>, hex = (c: unknown) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null);
  const primary = hex(x.primary), secondary = hex(x.secondary);
  if (!isInt(x.skin, 0, 4) || !isInt(x.hair, 0, 5) || !isInt(x.hairColor, 0, 4) || !primary || !secondary) return null;
  return { skin: x.skin, hair: x.hair, hairColor: x.hairColor, primary, secondary };
}

async function idFor(key: unknown): Promise<string | null> {
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(key)) return null;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

type Row = Omit<Entry, 'active' | 'clubs' | 'look'> & { id: string; clubs: string; active: number; look: string | null };
async function board(env: Env) {
  const { results } = await env.DB.prepare('SELECT id, name, pts, tier, titles, w, l, seasons, clubs, active, look FROM coaches ORDER BY pts DESC, updated ASC LIMIT ?').bind(TOP).all<Row>();
  return results.map(r => ({ ...r, clubs: JSON.parse(r.clubs) as string[], active: !!r.active, look: r.look ? (JSON.parse(r.look) as Look) : null }));
}

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('Origin') ?? '';
  return ORIGINS.has(o) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : { Vary: 'Origin' };
}
const json = (req: Request, body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(req), ...extra } });

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    if (req.method === 'GET' && url.pathname === '/board') {
      const cache = caches.default, ck = new Request(`${url.origin}/board`);
      const hit = await cache.match(ck);
      const rows = hit ? ((await hit.json()) as Awaited<ReturnType<typeof board>>) : await board(env);
      if (!hit) ctx.waitUntil(cache.put(ck, new Response(JSON.stringify(rows), { headers: { 'Cache-Control': 'max-age=60' } })));
      // the stored ids are hashes; still, nobody needs them
      return json(req, { rows: rows.map(({ id: _id, ...r }) => r) });
    }

    if (req.method === 'POST' && (url.pathname === '/sync' || url.pathname === '/leave')) {
      if ((Number(req.headers.get('Content-Length')) || 0) > 4000) return json(req, { error: 'too big' }, 413);
      let body: { key?: unknown; entry?: unknown };
      try { body = await req.json(); } catch { return json(req, { error: 'bad json' }, 400); }
      const id = await idFor(body.key);
      if (!id) return json(req, { error: 'bad key' }, 400);

      if (url.pathname === '/leave') {
        await env.DB.prepare('DELETE FROM coaches WHERE id = ?').bind(id).run();
        return json(req, { ok: true });
      }

      let error: string | undefined;
      if (body.entry) {
        const e = clean(body.entry);
        if (typeof e === 'string') error = e;
        else {
          const now = Date.now();
          // keep the best career: a lower one never replaces a higher one (a rename of the same one does)
          await env.DB.prepare(
            `INSERT INTO coaches (id, name, pts, tier, titles, w, l, seasons, clubs, active, updated, look) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, pts = excluded.pts, tier = excluded.tier, titles = excluded.titles, w = excluded.w,
               l = excluded.l, seasons = excluded.seasons, clubs = excluded.clubs, active = excluded.active, updated = excluded.updated, look = excluded.look
             WHERE excluded.pts >= coaches.pts AND coaches.updated <= ?`,
          ).bind(id, e.name, e.pts, e.tier, e.titles, e.w, e.l, e.seasons, JSON.stringify(e.clubs), e.active ? 1 : 0, now, e.look ? JSON.stringify(e.look) : null, now - MIN_GAP_MS).run();
        }
      }
      const rows = await board(env);
      const mine = await env.DB.prepare('SELECT pts, updated FROM coaches WHERE id = ?').bind(id).first<{ pts: number; updated: number }>();
      const rank = mine ? ((await env.DB.prepare('SELECT COUNT(*) AS n FROM coaches WHERE pts > ? OR (pts = ? AND updated < ?)').bind(mine.pts, mine.pts, mine.updated).first<{ n: number }>())?.n ?? 0) + 1 : null;
      const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM coaches').first<{ n: number }>())?.n ?? 0;
      return json(req, { rows: rows.map(({ id: rid, ...r }) => ({ ...r, me: rid === id })), rank, total, ...(error ? { error } : {}) });
    }

    return json(req, { error: 'not found' }, 404);
  },
} satisfies ExportedHandler<Env>;
