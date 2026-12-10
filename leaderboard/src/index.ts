// The Retro Hoops world leaderboard.
//   GET  /board  the top 100 (cached for a minute)
//   POST /sync   { key, entry? } -> stores your best career (if you joined) and returns the board and your rank
//   POST /leave  { key }         -> takes your row off the board
// No accounts: each device makes a random key and keeps it; the row is filed under a hash of it.
import { NAME_MAX, nameProblem } from '../../src/core/names/clean';

interface Env { DB: D1Database }
interface Look { skin: number; hair: number; hairColor: number; primary: string; secondary: string; court?: string; club?: string; abbr?: string; titles?: number[]; pat?: string; logo?: string; retired?: number[]; fac?: number[]; decor?: string[] }
interface Detail {
  clubs: { name: string; seasons: number; titles: number }[];
  coy: number; mvps: number; hofs: number;
  stars: { name: string; pos: string; peak: number; mvps: number; hof: boolean }[];
}
interface Entry { name: string; pts: number; tier: string; titles: number; w: number; l: number; seasons: number; clubs: string[]; active: boolean; look: Look | null; detail: Detail | null }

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
  return { name, pts: x.pts, tier: tierFor(x.pts), titles: x.titles, w: x.w, l: x.l, seasons, clubs, active: x.active === true, look: cleanLook(x.look), detail: cleanDetail(x.detail, seasons) };
}

const CLUB = /^[A-Za-z .'-]{1,24}$/;
/** A plain name, every word of it passing the same filter as coach names. */
const okName = (v: unknown): v is string => typeof v === 'string' && CLUB.test(v) && v.split(' ').every(w => !w || !nameProblem(w));
/** The career's story for the detail card: checked field by field; anything odd is dropped, not stored. */
function cleanDetail(v: unknown, seasons: number): Detail | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  const clubs = (Array.isArray(x.clubs) ? x.clubs : []).slice(0, 12).flatMap(c => {
    const o = c as Record<string, unknown>;
    return o && okName(o.name) && isInt(o.seasons, 0, seasons) && isInt(o.titles, 0, seasons) ? [{ name: o.name, seasons: o.seasons, titles: o.titles }] : [];
  });
  const stars = (Array.isArray(x.stars) ? x.stars : []).slice(0, 5).flatMap(c => {
    const o = c as Record<string, unknown>;
    return o && okName(o.name) && typeof o.pos === 'string' && ['PG', 'SG', 'SF', 'PF', 'C'].includes(o.pos) && isInt(o.peak, 30, 99) && isInt(o.mvps, 0, seasons)
      ? [{ name: o.name, pos: o.pos, peak: o.peak, mvps: o.mvps, hof: o.hof === true }] : [];
  });
  return { clubs, stars, coy: isInt(x.coy, 0, seasons) ? x.coy : 0, mvps: isInt(x.mvps, 0, seasons * 2) ? x.mvps : 0, hofs: isInt(x.hofs, 0, 500) ? x.hofs : 0 };
}

/** How the coach looks on the podium: the game's own sprite options and two club colors. */
function cleanLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>, hex = (c: unknown) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null);
  const primary = hex(x.primary), secondary = hex(x.secondary);
  if (!isInt(x.skin, 0, 4) || !isInt(x.hair, 0, 5) || !isInt(x.hairColor, 0, 4) || !primary || !secondary) return null;
  const look: Look = { skin: x.skin, hair: x.hair, hairColor: x.hairColor, primary, secondary };
  // the home court: a floor style by name, the club's name and short name on it, and the banners
  if (typeof x.court === 'string' && /^[a-z]{2,12}$/.test(x.court)) look.court = x.court;
  if (okName(x.club) && x.club.length <= 16) look.club = x.club;
  if (typeof x.abbr === 'string' && /^[A-Z]{2,4}$/.test(x.abbr)) look.abbr = x.abbr;
  if (Array.isArray(x.titles)) look.titles = x.titles.filter((y): y is number => isInt(y, 1, 500)).slice(0, 12);
  // the floor pattern and centre logo they picked, and their buildings: levels and how each is painted
  if (typeof x.pat === 'string' && /^[a-z]{2,10}$/.test(x.pat)) look.pat = x.pat;
  if (typeof x.logo === 'string' && /^[a-z]{2,10}$/.test(x.logo)) look.logo = x.logo;
  if (Array.isArray(x.retired)) look.retired = x.retired.filter((n): n is number => isInt(n, 0, 99)).slice(0, 6);
  if (Array.isArray(x.fac) && x.fac.length === 6 && x.fac.every(n => isInt(n, 1, 5))) look.fac = x.fac as number[];
  if (Array.isArray(x.decor) && x.decor.length === 6 && x.decor.every(d => typeof d === 'string' && /^[a-z]{2,10}$/.test(d))) look.decor = x.decor as string[];
  return look;
}

async function idFor(key: unknown): Promise<string | null> {
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(key)) return null;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

type Row = Omit<Entry, 'active' | 'clubs' | 'look' | 'detail'> & { id: string; clubs: string; active: number; look: string | null; detail: string | null };
async function board(env: Env) {
  const { results } = await env.DB.prepare('SELECT id, name, pts, tier, titles, w, l, seasons, clubs, active, look, detail FROM coaches ORDER BY pts DESC, updated ASC LIMIT ?').bind(TOP).all<Row>();
  return results.map(r => ({ ...r, clubs: JSON.parse(r.clubs) as string[], active: !!r.active, look: r.look ? (JSON.parse(r.look) as Look) : null, detail: r.detail ? (JSON.parse(r.detail) as Detail) : null }));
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
      if ((Number(req.headers.get('Content-Length')) || 0) > 8000) return json(req, { error: 'too big' }, 413);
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
            `INSERT INTO coaches (id, name, pts, tier, titles, w, l, seasons, clubs, active, updated, look, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, pts = excluded.pts, tier = excluded.tier, titles = excluded.titles, w = excluded.w,
               l = excluded.l, seasons = excluded.seasons, clubs = excluded.clubs, active = excluded.active, updated = excluded.updated, look = excluded.look, detail = excluded.detail
             WHERE excluded.pts >= coaches.pts AND coaches.updated <= ?`,
          ).bind(id, e.name, e.pts, e.tier, e.titles, e.w, e.l, e.seasons, JSON.stringify(e.clubs), e.active ? 1 : 0, now, e.look ? JSON.stringify(e.look) : null, e.detail ? JSON.stringify(e.detail) : null, now - MIN_GAP_MS).run();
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
