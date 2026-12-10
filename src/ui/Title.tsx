import { useEffect, useRef, useState } from 'preact/hooks';
import { updateNow, onUpdate, updateWaiting } from '../state/pwa';
import { flush, hasSave, getSave } from '../state/store';
import { loadHall } from '../state/hall';
import { boardChoice, boardTold, loadBoard, markBoardTold, onBoard, setBoardChoice } from '../state/board';
import { legacyOf } from '../core/org/legacy';
import { courtFor } from '../core/org/progress';
import type { Player, Save } from '../core/types';
import { HOOP, RIM_Z, TOP, VIEW_H, W, drawBall, drawCrowd, drawHoop, drawPlayer, makeCourt, raftersSpan } from '../game/render';
import { Btn, Modal, confirmDialog, fullName } from './kit';
import { nav, reset } from './router';

/** Where the five stand while they shoot around, and who faces which way. */
const SPOTS: [number, number, number][] = [[120, 132, 0], [64, 102, 1], [176, 106, -1], [90, 176, 0], [154, 170, 0]];
const CYCLE = 2.6; // seconds per shot

/** Five made-up players for a first visit, before there is a club. */
const GUESTS = [0, 1, 2, 3, 4].map(i => ({ id: -10 - i, num: [3, 11, 24, 7, 32][i], look: { skin: (i * 2 + 1) % 5, hair: (i * 3) % 6, hairColor: i % 5, height: [1, 0, 2, 1, 2][i] } }) as unknown as Player);

/** The arena behind the title: your own floor under the lights, the crowd moving, your five taking turns shooting. */
function Arena({ save }: { save: Save | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const me = save ? save.teams[save.userTeamId] : null;
    const colors = me?.colors ?? { primary: '#ff8a3c', secondary: '#f4e9d0' };
    let court: HTMLCanvasElement;
    if (me && save) {
      const f = courtFor(save, me.id);
      court = makeCourt(colors.primary, colors.secondary, me.titles.length, f.wood, { years: me.titles, retired: (me.retired ?? []).map(r => r.num) }, f.design);
    } else court = makeCourt(colors.primary, colors.secondary, 0);
    const span = raftersSpan(me?.titles.length ?? 0, (me?.retired ?? []).length);
    const five = me ? me.lineup.map(id => save!.players[id]).filter((p): p is Player => !!p) : GUESTS;
    const fans = save ? Math.max(40, save.fans) : 70;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = still ? 0.9 : (now - t0) / 1000;
      const k = Math.floor(t / CYCLE), u = (t % CYCLE) / CYCLE; // which shot, and how far through it
      const who = k % five.length, [sx, sy] = SPOTS[who];
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(court, 0, 0);
      g.translate(0, TOP);
      drawCrowd(g, t, fans, colors.primary, colors.secondary, span.left, span.right);
      // the shot: rises from his hands (0-0.08), flies (0.08-0.5), drops through the net (0.5-0.62), then bounces away
      let bx = sx, by = sy, bz = 18, kick = 0;
      if (u < 0.08) bz = 14 + u * 60;
      else if (u < 0.5) {
        const f = (u - 0.08) / 0.42;
        bx = sx + (HOOP.x - sx) * f; by = sy + (HOOP.y - sy) * f;
        bz = 19 + (RIM_Z + 4 - 19) * f + Math.sin(f * Math.PI) * (28 + Math.hypot(HOOP.x - sx, HOOP.y - sy) * 0.18);
      } else if (u < 0.62) { bx = HOOP.x; by = HOOP.y; bz = RIM_Z + 4 - ((u - 0.5) / 0.12) * 14; kick = 1 - (u - 0.5) / 0.3; }
      else { const f = (u - 0.62) / 0.38; bx = HOOP.x + (sx - HOOP.x) * f * 0.8; by = HOOP.y + 6 + (sy - HOOP.y) * f * 0.8; bz = Math.abs(Math.sin(f * Math.PI * 3)) * 14 * (1 - f); kick = Math.max(0, 1 - (u - 0.5) / 0.3); }
      drawHoop(g, Math.max(0, kick), 0, t, 0);
      const order = five.map((p, i) => ({ p, i })).sort((a, b) => SPOTS[a.i][1] - SPOTS[b.i][1]);
      for (const { p, i } of order) {
        const shooting = i === who && u < 0.12;
        drawPlayer(g, { x: SPOTS[i][0], y: SPOTS[i][1], player: p, jersey: colors.primary, trim: colors.secondary, run: -1, face: SPOTS[i][2], up: true, lift: shooting ? Math.sin((u / 0.12) * Math.PI) * 6 : 0, armsUp: shooting });
      }
      drawBall(g, bx, by, bz);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={W} height={VIEW_H} class="arena" />;
}

export function TitleScreen(_p: { params: Record<string, any> }) {
  const save = hasSave() ? getSave() : null;
  const ready = save && save.schedule.length > 0 ? save : null;
  const [upd, setUpd] = useState(updateWaiting());
  const hall = loadHall().length;
  useEffect(() => onUpdate(() => setUpd(true)), []);
  const [rank, setRank] = useState(() => (boardChoice() === 'yes' ? loadBoard()?.rank ?? null : null));
  useEffect(() => onBoard(c => setRank(boardChoice() === 'yes' ? c.rank : null)), []);
  // once: you are on the world leaderboard, and here is how to come off it
  const [told, setTold] = useState(boardTold());
  const tell = (leave: boolean) => { markBoardTold(); setTold(true); if (leave) { setRank(null); void setBoardChoice(false, ready); } };
  const fresh = async () => {
    if (ready && !(await confirmDialog('A new game is a new career: your name carries over, but your reputation and legacy start again from zero. This career stays in the Hall of Coaches.', 'New game'))) return;
    nav('newgame');
  };
  const l = ready ? legacyOf(ready) : null;
  const me = ready ? ready.teams[ready.userTeamId] : null;
  const small = [<Btn onClick={() => nav('board')}>Leaderboard</Btn>, hall > 0 && <Btn onClick={() => nav('hall')}>Hall of Coaches</Btn>, ready && <Btn onClick={fresh}>New Game</Btn>, <Btn onClick={() => nav('settings')}>Settings</Btn>].filter(Boolean);
  return (
    <div class="screen title2">
      <div class="arenawrap"><Arena save={ready} /></div>
      <div class="arenashade" />
      <div class="titlebody">
        <div class="logo">RETRO<span>HOOPS</span></div>
        <div class="dim tagline">Run the franchise. Play the big possessions.</div>
        <div class="grow" />
        {ready && me && l && (
          <div class="panel coachcard">
            <CoachSprite save={ready} />
            <div class="cc-main">
              <div class="cc-name"><span>{ready.coach.name.toUpperCase()}</span>{rank != null && <span class="cc-rank">#{rank} WORLD</span>}</div>
              <div class="dim cc-club">{fullName(me)} · Season {ready.year} · {me.record.w}-{me.record.l}</div>
              <div class="cc-tier"><span>{l.tier}</span><span class="dim">{l.next ? `${l.next.need} to ${l.next.name}` : `${l.pts} pts`}</span></div>
              <div class="cc-bar"><div style={{ width: `${l.pct}%` }} /></div>
            </div>
          </div>
        )}
        {ready ? <Btn kind="primary big" class="wide" onClick={() => reset('hub')}>Continue</Btn> : <Btn kind="primary big" class="wide" onClick={fresh}>New Game</Btn>}
        <div class={`titlegrid ${small.length % 2 ? 'odd' : ''}`}>{small}</div>
        {upd && <Btn kind="good" class="wide" onClick={() => updateNow(flush)}>Update available: reload</Btn>}
        {!told && rank != null && ready && (
          <Modal onClose={() => tell(false)}>
            <h2>YOU ARE ON THE BOARD</h2>
            <div>{ready.coach.name} is #{rank} on the world leaderboard, with your best career. Only your coach name and career numbers are shown; leave any time in Settings.</div>
            <div class="row"><Btn kind="primary" onClick={() => { tell(false); nav('board'); }}>See the board</Btn><Btn onClick={() => tell(false)}>OK</Btn></div>
            <Btn kind="small" onClick={() => tell(true)}>Take me off</Btn>
          </Modal>
        )}
      </div>
    </div>
  );
}

/** Your coach, in the club's colors. */
function CoachSprite({ save }: { save: Save }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const me = save.teams[save.userTeamId];
    const coach = { id: -1, look: { ...save.coach.look, height: 1 } } as unknown as Player;
    const g = ref.current!.getContext('2d')!;
    g.clearRect(0, 0, 20, 34);
    drawPlayer(g, { x: 10, y: 32, player: coach, jersey: '#2a2840', trim: me.colors.primary, run: -1, face: 0, lift: 0 });
  }, []);
  return <canvas ref={ref} width={20} height={34} class="cc-sprite" />;
}
