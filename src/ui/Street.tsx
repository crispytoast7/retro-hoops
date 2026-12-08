// Streetball on the Blacktop: your best three against a crew of locals, make it, take it, first to eleven.
// Every trip of yours is played by hand; theirs go by in a line each.
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import { STREET_TO, settleCharity, streetCrew, streetMine, streetOver, streetPoints, theirTrip } from '../core/org/street';
import { myKit, perk } from '../core/org/progress';
import { Rng } from '../core/rng';
import { Arcade } from '../game/arcade';
import { VIEW_H } from '../game/render';
import { DESKTOP } from '../state/device';
import { act, getSave } from '../state/store';
import { Btn } from './kit';
import { replace } from './router';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const last = (name: string): string => name.split(' ').pop() ?? name;
const THEIR_COLORS = { primary: '#2b2b33', secondary: '#ff7a3c' };

export function StreetScreen({ params }: { params: Record<string, any> }) {
  const save = getSave();
  const charity = !!params.charity;
  const me = save.teams[save.userTeamId];
  const mine = streetMine(save), crew = streetCrew(save);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const arcade = useRef<Arcade | null>(null);
  const alive = useRef(true);
  const [state, setState] = useState<'brief' | 'play' | 'done'>('brief');
  const [score, setScore] = useState({ us: 0, them: 0 });
  const [lines, setLines] = useState<string[]>([]);
  const [paid, setPaid] = useState<string | null>(null);

  useEffect(() => {
    const fit = () => {
      const w = wrap.current, c = canvas.current;
      if (!w || !c) return;
      const k = Math.min(w.clientWidth / 240, w.clientHeight / VIEW_H);
      c.style.width = `${Math.floor(240 * k)}px`; c.style.height = `${Math.floor(VIEW_H * k)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap.current!);
    arcade.current = new Arcade(canvas.current!, {
      paint: '#3a3a44', accent: '#ffd23c', banners: 0, crowdA: '#c8c8d0', crowdB: '#ff7a3c',
      design: { floor: 'asphalt' }, fence: true,
    });
    return () => { alive.current = false; ro.disconnect(); arcade.current?.destroy(); };
  }, []);

  const say = (t: string) => setLines(ls => [...ls.slice(-3), t]);
  const run = async () => {
    setState('play');
    const rng = new Rng((save.rng ^ (save.year * 7919) ^ Date.now()) >>> 0);
    let us = 0, them = 0, ours = true;
    while (alive.current && !streetOver(us, them)) {
      if (ours) {
        const r = await arcade.current!.play({
          poss: { quarter: 1, clock: 600, userScore: us, oppScore: them, offense: mine.map(p => p.id), defense: crew.players.map(p => p.id), clutch: Math.max(us, them) >= STREET_TO - 2, lastShot: false, crowd: 60 + us * 3 },
          offense: mine, defense: crew.players, offColors: myKit(save, false, false), defColors: THEIR_COLORS,
          ocStars: 0, difficulty: save.settings.difficulty,
          perks: { shooting: perk(save, 'shooting'), handles: perk(save, 'handles'), passing: perk(save, 'passing'), rim: perk(save, 'rim') },
          scenario: 'halfcourt', keys: DESKTOP,
        });
        if (!alive.current) return;
        const three = r.outcome.events.some(e => e.t === 'shot' && e.made && e.type === 'three');
        const pts = streetPoints(r.points, three);
        us += pts;
        // make it, take it: score and the ball stays yours
        if (pts) { say(`You: ${pts === 2 ? 'from deep, 2' : 'bucket, 1'}. ${us}-${them}`); sfx.good(); } else { say(`You: no good. Their ball.`); ours = false; }
      } else {
        // their trips go by in a line each, and they keep it while they score
        await sleep(700);
        if (!alive.current) return;
        const pts = theirTrip(rng, mine, crew.players);
        them += pts;
        if (pts) say(`${crew.name}: ${pts === 2 ? 'from deep, 2' : 'bucket, 1'}. ${us}-${them}`);
        else { say(`${crew.name}: no good. Your ball.`); ours = true; }
      }
      setScore({ us, them });
    }
    if (!alive.current) return;
    const won = us > them;
    if (won) { sfx.cheer(true); sfx.fanfare(); } else sfx.groan();
    if (charity) setPaid(act(s => settleCharity(s, won, crew.name)));
    setState('done');
  };

  const won = score.us > score.them;
  return (
    <div class="game">
      <div class="scorebar">
        <div class="side"><span class="swatch" style={{ background: myKit(save, false, false).primary }} /><span>{me.abbr}</span><span class="pts">{score.us}</span></div>
        <div class="mid">STREETBALL<b>FIRST TO {STREET_TO}</b></div>
        <div class="side r"><span class="swatch" style={{ background: THEIR_COLORS.secondary }} /><span>{crew.name.split(' ').map(w => w[0]).join('').toUpperCase()}</span><span class="pts">{score.them}</span></div>
      </div>
      <div class="courtwrap" ref={wrap}>
        <canvas ref={canvas} />
        {state === 'brief' && (
          <div class="overlay dimmed">
            <div class="head dim">{charity ? 'SUMMER CHARITY GAME' : 'JUST FOR FUN'}</div>
            <div class="bigcall">THE BLACKTOP</div>
            <div class="panel col" style={{ maxWidth: '330px', fontSize: '19px', textAlign: 'left', gap: '6px' }}>
              <div>{mine.map(p => last(p.name)).join(', ')} take on the <span class="gold">{crew.name}</span>.</div>
              <div>Buckets count 1, deep shots 2. Score and you keep the ball. First to {STREET_TO}, win by 2.</div>
              {charity && <div class="dim" style={{ fontSize: '17px' }}>The club earns credits and fans, more for a win.</div>}
            </div>
            <Btn kind="primary big" onClick={() => { void run(); }}>Check ball</Btn>
            <Btn onClick={() => replace(charity ? 'offseason' : 'practice')}>Not now</Btn>
          </div>
        )}
        {state === 'done' && (
          <div class="overlay dimmed">
            <div class="bigcall" style={{ color: won ? 'var(--good)' : 'var(--bad)' }}>{won ? 'YOU RUN THE BLACKTOP' : `${crew.name.toUpperCase()} WIN`}</div>
            <div class="head">{score.us} - {score.them}</div>
            {paid && <div class="gold">{paid}</div>}
            <Btn kind="primary big" onClick={() => replace(charity ? 'offseason' : 'practice')}>Done</Btn>
          </div>
        )}
      </div>
      <div class="ticker">
        <div class="lines">{lines.length ? lines.map(l => <div>{l}</div>) : <div class="dim">{DESKTOP ? 'WASD/arrows: move · Space: hold to shoot' : 'Drag: move · Hold SHOOT, let go on the rim'}</div>}</div>
      </div>
    </div>
  );
}
