import { useEffect, useRef, useState } from 'preact/hooks';
import { updateNow, onUpdate, updateWaiting } from '../state/pwa';
import { currentSlot, flush, hasSave, getSave, peekSlot, switchSlot, useSave } from '../state/store';
import { hasSupportPack, showPack } from '../state/support';
import { SLOTS } from '../state/slots';
import { loadHall } from '../state/hall';
import { boardChoice, boardTold, loadBoard, markBoardTold, onBoard } from '../state/board';
import { legacyOf } from '../core/org/legacy';
import { courtFor } from '../core/org/progress';
import type { Player, Save } from '../core/types';
import { TOP, VIEW_H, W, drawBall, drawCrowd, drawHoop, drawPlayer, makeCourt, raftersSpan } from '../game/render';
import { Warmup } from './titleShow';
import { Btn, Modal, confirmDialog, fullName } from './kit';
import { nav, reset } from './router';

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
    // the starting five (a club between lineups borrows the guests so the floor is never empty)
    const mine = me ? me.lineup.map(id => save!.players[id]).filter((p): p is Player => !!p) : [];
    const five = mine.length >= 5 ? mine.slice(0, 5) : [...mine, ...GUESTS].slice(0, 5);
    const fans = save ? Math.max(40, save.fans) : 70;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    let raf = 0;
    const t0 = performance.now();
    const warmup = new Warmup(five.length);
    const frame = (now: number) => {
      const t = still ? 0.9 : (now - t0) / 1000;
      const f = warmup.frame(t);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(court, 0, 0);
      g.translate(0, TOP);
      drawCrowd(g, t, fans, colors.primary, colors.secondary, span.left, span.right);
      // the hoop goes behind anyone standing below it, in front of no one
      drawHoop(g, Math.max(0, f.kick), f.shake, t, 0);
      const order = f.acts.map((a, i) => ({ a, i })).sort((x, y) => x.a.y - y.a.y);
      for (const { a, i } of order) {
        drawPlayer(g, { x: a.x, y: a.y, player: five[i], jersey: colors.primary, trim: colors.secondary, run: a.run, face: a.face, up: a.up ?? (a.pose !== 'celebrate' && a.pose !== 'catch'), lift: a.lift, pose: a.pose, tuck: a.tuck, ...(a.hands ? { hands: a.hands, offArm: a.offArm ?? 'up' } : {}) });
      }
      for (const b of f.balls) drawBall(g, b.x, b.y, b.z);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={W} height={VIEW_H} class="arena" />;
}

export function TitleScreen(_p: { params: Record<string, any> }) {
  useSave(); // redraw when the save changes (switching slots, a new game)
  const save = hasSave() ? getSave() : null;
  const ready = save && save.schedule.length > 0 ? save : null;
  const [upd, setUpd] = useState(updateWaiting());
  const hall = loadHall().length;
  useEffect(() => onUpdate(() => setUpd(true)), []);
  const [rank, setRank] = useState(() => (boardChoice() === 'yes' ? loadBoard()?.rank ?? null : null));
  useEffect(() => onBoard(c => setRank(boardChoice() === 'yes' ? c.rank : null)), []);
  // once: you are on the world leaderboard, and here is how to come off it
  const [told, setTold] = useState(boardTold());
  const tell = () => { markBoardTold(); setTold(true); };
  const fresh = async () => {
    if (ready && !(await confirmDialog('A new game is a new career: your name carries over, but your reputation and legacy start again from zero. This career stays in the Hall of Coaches.', 'New game'))) return;
    nav('newgame');
  };
  const l = ready ? legacyOf(ready) : null;
  const me = ready ? ready.teams[ready.userTeamId] : null;
  const small = [<Btn onClick={() => nav('board')}>Leaderboard</Btn>, showPack() && <Btn onClick={() => nav('support')}>{hasSupportPack() ? '♥ Supporter' : '♥ Support Pack'}</Btn>, hall > 0 && <Btn onClick={() => nav('hall')}>Hall of Coaches</Btn>, ready && <Btn onClick={fresh}>New Game</Btn>, <Btn onClick={() => nav('settings')}>Settings</Btn>].filter(Boolean);
  return (
    <div class="screen title2">
      <div class="arenawrap"><Arena key={ready ? `${ready.createdAt}-${ready.userTeamId}` : "none"} save={ready} /></div>
      <div class="arenashade" />
      <div class="titlebody">
        <div class="logo">RETRO<span>HOOPS</span></div>
        <div class="dim tagline">Run the franchise. Play the big possessions.</div>
        <div class="grow" />
        {hasSupportPack() && <SlotPicker />}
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
          <Modal onClose={tell}>
            <h2>YOU ARE ON THE BOARD</h2>
            <div>{ready.coach.name} is #{rank} on the world leaderboard. To opt out, go to Settings.</div>
            <Btn kind="primary" onClick={tell}>OK</Btn>
          </Modal>
        )}
      </div>
    </div>
  );
}

/** With the Support Pack: two franchises, one tap apart. */
function SlotPicker() {
  const [peek, setPeek] = useState<(Awaited<ReturnType<typeof peekSlot>>)[]>([]);
  const cur = currentSlot();
  useEffect(() => { void Promise.all(Array.from({ length: SLOTS }, (_, i) => peekSlot(i + 1))).then(setPeek); }, [cur]);
  return (
    <div class="slots">
      {Array.from({ length: SLOTS }, (_, i) => {
        const n = i + 1, p = peek[i];
        return (
          <button class={`slot ${n === cur ? 'on' : ''}`} onClick={() => { if (n !== cur) void switchSlot(n); }}>
            <span class="slot-n">SLOT {n}</span>
            <span class="slot-who">{p ? `${p.coach} · S${p.year}` : 'Empty'}</span>
          </button>
        );
      })}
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
