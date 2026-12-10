// The world leaderboard: the best career of every coach who joined, ranked by legacy points.
import { useEffect, useState } from 'preact/hooks';
import { bestCareer, boardChoice, loadBoard, onBoard, setBoardChoice, syncBoard } from '../state/board';
import type { BoardCache } from '../state/board';
import { getSave, hasSave } from '../state/store';
import { Btn, Panel, Screen } from './kit';

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
};

export function BoardScreen(_p: { params: Record<string, any> }) {
  const save = hasSave() ? getSave() : null;
  const [board, setBoard] = useState<BoardCache | null>(loadBoard());
  const [choice, setChoice] = useState(boardChoice());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const off = onBoard(setBoard);
    const before = loadBoard()?.at ?? 0;
    void syncBoard(save).then(c => { setLoading(false); setFailed(!c || c.at === before); if (c) setBoard(c); });
    return off;
  }, []);
  const mine = bestCareer(save);
  const choose = async (join: boolean) => { setChoice(join ? 'yes' : 'no'); setLoading(true); await setBoardChoice(join, save); setBoard(loadBoard()); setLoading(false); };
  const rows = board?.rows ?? [];
  return (
    <Screen title="World Leaderboard">
      {choice === null && mine && (
        <Panel title="JOIN THE BOARD?">
          <div>Put {mine.name} on the world leaderboard, with your best career ({mine.pts} legacy points)?</div>
          <div class="dim" style={{ fontSize: '17px', margin: '6px 0 8px' }}>Only your coach name and career numbers are shared, so use a nickname, not your full name. You can leave any time in Settings.</div>
          <div class="row"><Btn kind="primary" onClick={() => choose(true)}>Join</Btn><Btn onClick={() => choose(false)}>Not now</Btn></div>
        </Panel>
      )}
      {choice === 'yes' && board?.rank != null && (
        <Panel class="ring">
          <div class="row" style={{ justifyContent: 'space-between' }}>
            <span class="gold" style={{ fontFamily: 'var(--head)', fontSize: '14px' }}>#{board.rank}</span>
            <span class="dim">of {board.total} coaches</span>
          </div>
          {mine && <div class="dim" style={{ fontSize: '18px' }}>Your best: {mine.name}, {mine.pts} pts{mine.active ? ' (this career)' : ''}</div>}
        </Panel>
      )}
      {choice === 'no' && mine && <div class="dim" style={{ fontSize: '18px', textAlign: 'center' }}>You are not on the board. <span class="tap gold" onClick={() => choose(true)}>Join</span></div>}
      {!mine && <div class="dim" style={{ fontSize: '18px', textAlign: 'center' }}>Win your first game to get on the board.</div>}
      {(failed || (navigator.onLine === false)) && board && <div class="dim" style={{ fontSize: '17px', textAlign: 'center' }}>Offline: this is the board from {ago(board.at)}.</div>}
      <Panel title="BEST CAREERS">
        {loading && !rows.length && <div class="dim">Loading...</div>}
        {!loading && !rows.length && <div class="dim">{board ? 'Nobody is on the board yet. Be the first.' : 'Connect to the internet to see the board.'}</div>}
        <div class="list boardlist">
          {rows.map((r, i) => (
            <div class={`item ${r.me ? 'me' : ''}`}>
              <span class="brank">{i + 1}</span>
              <div class="grow" style={{ minWidth: 0 }}>
                <div class="bname">{r.name}{r.active && <span class="tag good">ACTIVE</span>}</div>
                <div class="dim bline">{r.tier} · {r.titles} title{r.titles === 1 ? '' : 's'} · {r.w}-{r.l}{r.clubs.length ? ` · ${r.clubs.join(', ')}` : ''}</div>
              </div>
              <span class="bpts">{r.pts}</span>
            </div>
          ))}
        </div>
      </Panel>
    </Screen>
  );
}
