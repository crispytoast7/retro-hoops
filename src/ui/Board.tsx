// The world leaderboard: every coach's best career, ranked by legacy points. The top three stand on a podium
// as their own coaches, in their clubs' colors; everyone else is a row with a tier badge; you are always shown.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Player } from '../core/types';
import { TOP, VIEW_H, W, drawCrowd, drawHoop, drawPlayer, makeCourt, raftersSpan } from '../game/render';
import { COURTS, PATTERNS } from '../core/org/progress';
import { Tour, lookRooms } from './Tour';
import { bestCareer, boardChoice, loadBoard, onBoard, setBoardChoice, syncBoard } from '../state/board';
import type { BoardCache, BoardLook, BoardRow } from '../state/board';
import { getSave, hasSave } from '../state/store';
import { Btn, Modal, Screen, Stars } from './kit';

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
};
const n = (v: number) => v.toLocaleString('en-US');
const TIER_CLASS: Record<string, string> = { Unknown: 't0', Journeyman: 't1', Respected: 't2', Elite: 't3', Legend: 't4', 'Hall of Famer': 't5' };
/** A coach nobody has seen yet: a plain look in neutral colors (varied a little so a list is not all twins). */
const PLAIN: BoardLook = { skin: 1, hair: 1, hairColor: 0, primary: '#5a5496', secondary: '#cfcaea' };

function Coach({ look, scale, seed = 0 }: { look?: BoardLook | null; scale: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const l = look ?? { ...PLAIN, skin: seed % 5, hair: (seed * 3) % 6, hairColor: (seed * 7) % 5 };
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.clearRect(0, 0, 20, 34);
    drawPlayer(g, { x: 10, y: 32, player: { id: -1, num: 0, look: { skin: l.skin, hair: l.hair, hairColor: l.hairColor, height: 1 } } as unknown as Player, jersey: l.primary, trim: l.secondary, run: -1, face: 0, lift: 0, pose: scale > 1 ? 'celebrate' : 'stand' });
  }, [l.skin, l.hair, l.hairColor, l.primary, l.secondary]);
  return <canvas ref={ref} width={20} height={34} style={{ width: `${20 * scale}px`, height: `${34 * scale}px`, imageRendering: 'pixelated', flex: 'none' }} />;
}

/** The arena over the board: a crowd on its feet. */
function Crowd() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    let raf = 0; const t0 = performance.now();
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const frame = (now: number) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#0b0a14'; g.fillRect(0, 0, W, 64);
      g.translate(0, TOP + 6); drawCrowd(g, still ? 0.4 : (now - t0) / 1000, 95, '#ffd23c', '#ff8a3c', 0, W);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={W} height={64} class="bd-crowd" />;
}

/** His home court on a game night: his floor and club name, the crowd in his colors, the banners in the rafters. */
function HomeCourt({ look }: { look: BoardLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const style = COURTS.find(c => c.id === look.court) ?? COURTS[0];
    const pat = PATTERNS.find(p => p.id === look.pat);
    const years = (look.titles ?? []).slice(-12);
    const court = makeCourt(look.primary, look.secondary, years.length, style, { years, retired: look.retired ?? [] }, { ...(pat ? pat.design : style.design), ...(look.club && look.abbr ? { wordmark: { name: look.club, abbr: look.abbr } } : {}), ...(look.logo ? { logo: look.logo } : {}) });
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const span = raftersSpan(years.length, 0);
    let raf = 0; const t0 = performance.now();
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const frame = (now: number) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(court, 0, 0);
      g.translate(0, TOP);
      drawCrowd(g, still ? 0.4 : (now - t0) / 1000, 92, look.primary, look.secondary, span.left, span.right);
      drawHoop(g, 0, 0, 0, 0);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={W} height={VIEW_H} class="homecourt" />;
}

/** One coach's career, opened from the board. */
function CoachCard({ r, rank, onClose }: { r: BoardRow; rank: number; onClose: () => void }) {
  const d = r.detail;
  const games = r.w + r.l;
  const [tour, setTour] = useState(false);
  // the tour takes the card's place, and closing it comes back to the card
  if (tour && r.look?.fac) return <Tour rooms={lookRooms(r.look)} start="arena" title={r.look.club ? `HOME OF THE ${r.look.club.toUpperCase()}` : r.name.toUpperCase()} onClose={() => setTour(false)} />;
  return (
    <Modal onClose={onClose}>
      <div class="cc-card">
        <div class="cc-head">
          <Coach look={r.look} scale={3} seed={r.pts} />
          <div class="grow" style={{ minWidth: 0 }}>
            <div class="cc-rankline">#{rank} IN THE WORLD</div>
            <h2 class="nowrap">{r.name}</h2>
            <div class="row" style={{ gap: '6px' }}><span class={`tierchip ${TIER_CLASS[r.tier] ?? 't0'}`}>{r.tier}</span><span class="bpts">{n(r.pts)}</span>{r.active && <span class="dim" style={{ fontSize: '16px' }}><span class="livedot" /> still coaching</span>}</div>
          </div>
        </div>
        {r.look && (
          <div class="hc-wrap">
            <HomeCourt look={r.look} />
            <div class="hc-label">{r.look.club ? `${r.look.club.toUpperCase()} HOME COURT` : 'HOME COURT'}</div>
          </div>
        )}
        {r.look?.fac && <Btn onClick={() => setTour(true)}>Tour their facilities</Btn>}
        <div class="fw-stats">
          <div><b>{r.titles}</b><span>TITLES</span></div>
          <div><b>{r.w}-{r.l}</b><span>RECORD</span></div>
          <div><b>{games ? Math.round((r.w / games) * 100) : 0}%</b><span>WINS</span></div>
          <div><b>{r.seasons}</b><span>SEASONS</span></div>
        </div>
        {d ? (
          <>
            {(d.coy > 0 || d.mvps > 0 || d.hofs > 0) && (
              <div class="cc-honors">
                {d.coy > 0 && <span class="tag gold">{d.coy}x COACH OF THE YEAR</span>}
                {d.mvps > 0 && <span class="tag">{d.mvps} MVP{d.mvps > 1 ? 'S' : ''} COACHED</span>}
                {d.hofs > 0 && <span class="tag">{d.hofs} HALL OF FAMER{d.hofs > 1 ? 'S' : ''}</span>}
              </div>
            )}
            {d.clubs.length > 0 && (
              <div>
                <div class="head dim">CLUBS</div>
                {d.clubs.map(c => <div class="lrow"><span class="grow nowrap">{c.name}</span><span class="dim">{c.seasons} season{c.seasons === 1 ? '' : 's'}</span>{c.titles > 0 && <b class="gold">{c.titles}x ♛</b>}</div>)}
              </div>
            )}
            {d.stars.length > 0 && (
              <div>
                <div class="head dim">BEST PLAYERS COACHED</div>
                {d.stars.map(p => (
                  <div class="lrow"><span class="tag pos">{p.pos}</span><span class="grow nowrap">{p.name}</span>{p.mvps > 0 && <span class="gold">{p.mvps}x MVP</span>}{p.hof && <span class="tag gold">HOF</span>}<Stars v={p.peak} /></div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {r.clubs.length > 0 && <div class="dim">Clubs: {r.clubs.join(', ')}</div>}
            <div class="dim" style={{ fontSize: '17px' }}>More about this career shows once the coach opens the newest version of the game.</div>
          </>
        )}
        <Btn kind="primary" onClick={onClose}>Close</Btn>
      </div>
    </Modal>
  );
}

function Podium({ rows, open }: { rows: BoardRow[]; open: (i: number) => void }) {
  const spot = (r: BoardRow | undefined, place: 1 | 2 | 3) => (
    <div class={`pod p${place} ${r?.me ? 'me' : ''} ${r ? 'tap' : ''}`} onClick={() => r && open(place - 1)}>
      {r ? (
        <>
          {place === 1 && <div class="pod-crown">♛</div>}
          <Coach look={r.look} scale={place === 1 ? 3 : 2} seed={r.pts} />
          <div class="pod-name">{r.name}</div>
          <div class={`tierchip ${TIER_CLASS[r.tier] ?? 't0'}`}>{r.tier}</div>
          <div class="pod-pts">{n(r.pts)}</div>
        </>
      ) : <div class="pod-empty">?</div>}
      <div class="pod-block">{place}</div>
    </div>
  );
  return <div class="podium">{spot(rows[1], 2)}{spot(rows[0], 1)}{spot(rows[2], 3)}</div>;
}

export function BoardScreen(_p: { params: Record<string, any> }) {
  const save = hasSave() ? getSave() : null;
  const [board, setBoard] = useState<BoardCache | null>(loadBoard());
  const [choice, setChoice] = useState(boardChoice());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    const off = onBoard(setBoard);
    const before = loadBoard()?.at ?? 0;
    void syncBoard(save).then(c => { setLoading(false); setFailed(!c || c.at === before); if (c) setBoard(c); });
    return off;
  }, []);
  const mine = bestCareer(save);
  const join = async () => { setChoice('yes'); setLoading(true); await setBoardChoice(true, save); setBoard(loadBoard()); setLoading(false); };
  const rows = board?.rows ?? [];
  const myRow = rows.find(r => r.me) ?? null;
  const rank = choice === 'yes' ? board?.rank ?? null : null;
  // the coach just above you, to chase
  const above = rank && rank > 1 ? rows[rank - 2] : null;
  const total = board ? board.total || rows.length : 0;
  return (
    <Screen title="World Leaderboard">
      <div class="bd-hero">
        <Crowd />
        <div class="bd-title">WORLD<span>LEADERBOARD</span></div>
        {board && <div class="bd-sub">{n(total)} coach{total === 1 ? '' : 'es'} · best careers ever</div>}
      </div>

      {(failed || navigator.onLine === false) && board && <div class="dim" style={{ fontSize: '17px', textAlign: 'center' }}>Offline: this is the board from {ago(board.at)}.</div>}
      {loading && !rows.length && <div class="dim" style={{ textAlign: 'center' }}>Loading...</div>}
      {!loading && !rows.length && <div class="dim" style={{ textAlign: 'center' }}>{board ? 'Nobody is on the board yet. Be the first.' : 'Connect to the internet to see the board.'}</div>}

      {rows.length > 0 && <Podium rows={rows} open={setOpen} />}

      {rank != null && mine && (
        <div class="bd-you tap" onClick={() => { const i = rows.findIndex(r => r.me); if (i >= 0) setOpen(i); }}>
          <div class="bd-yourank">#{rank}</div>
          <div class="grow" style={{ minWidth: 0 }}>
            <div class="gold">YOU · {mine.name}</div>
            <div class="dim" style={{ fontSize: '17px' }}>{rank === 1 ? 'Number one in the world. Stay there.' : above ? `${n(above.pts - (myRow?.pts ?? mine.pts) + 1)} pts to pass ${above.name} for #${rank - 1}` : `${n(mine.pts)} legacy points`}</div>
          </div>
          <div class="bpts">{n(myRow?.pts ?? mine.pts)}</div>
        </div>
      )}
      {choice === 'no' && mine && <div class="dim" style={{ fontSize: '18px', textAlign: 'center' }}>You are not on the board. <span class="tap gold" onClick={join}>Join</span></div>}
      {!mine && <div class="dim" style={{ fontSize: '18px', textAlign: 'center' }}>Win your first game to get on the board.</div>}

      {rows.length > 3 && (
        <div class="bd-list">
          {rows.slice(3).map((r, i) => (
            <div class={`bd-row tap ${r.me ? 'me' : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 35}ms` }} onClick={() => setOpen(i + 3)}>
              <span class="brank">{i + 4}</span>
              <Coach look={r.look} scale={1} seed={r.pts} />
              <div class="grow" style={{ minWidth: 0 }}>
                <div class="bname"><span class="nowrap">{r.name}</span>{r.active && <span class="livedot" title="Still coaching" />}</div>
                <div class="dim bline">{r.titles} title{r.titles === 1 ? '' : 's'} · {r.w}-{r.l}{r.clubs.length ? ` · ${r.clubs.join(', ')}` : ''}</div>
              </div>
              <div class="bd-right"><span class={`tierchip ${TIER_CLASS[r.tier] ?? 't0'}`}>{r.tier}</span><span class="bpts">{n(r.pts)}</span></div>
            </div>
          ))}
        </div>
      )}
      {rows.length > 0 && <div class="dim" style={{ fontSize: '16px', textAlign: 'center' }}><span class="livedot" /> still coaching · points come from wins, titles and milestones</div>}
 {open !== null && rows[open] && <CoachCard r={rows[open]} rank={open + 1} onClose={() => setOpen(null)} />}
      {!loading && <div style={{ textAlign: 'center' }}><Btn kind="small" onClick={() => { setLoading(true); void syncBoard(save).then(c => { setLoading(false); if (c) setBoard(c); }); }}>Refresh</Btn></div>}
    </Screen>
  );
}
