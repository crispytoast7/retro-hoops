import { QUARTER_SECONDS } from '../core/constants';
import { Confetti } from './fx';
import { chasesTonight } from '../core/org/marks';
import { ringNightDue, ringWinners } from '../core/org/rings';
import { BADGES, badgeOf } from '../core/badges';
import { DESKTOP } from '../state/device';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cal, isFinals, ROUND_NAMES } from '../core/season/calendar';
import { Objective, offerObjectives } from '../core/org/objectives';
import { MomentStats, adaptChallenge, careerGames, challenge, coachTips, courtFor, myKit, perk, tutorialNeeded } from '../core/org/progress';
import { edgeFor, intel, pressure, withForm, withPressure } from '../core/org/week';
import { Rng } from '../core/rng';
import { CONTROLLED_POSSESSIONS, finishUserGame, startLiveGame, PostGame } from '../core/season/flow';
import { FIGHT_NAMES, HEAT_CLASS, Fight, FightEnd, fightBan, fightFine, h2hText, heatLevel as rivalHeat, peekRivalry, rollFight, settleFight } from '../core/org/rivalry';
import { FightScene } from '../game/fight';
import { provokedFight } from '../core/org/rivalry';
import { boxStat, recordTargets } from '../core/org/records';
import type { PossessionResult } from '../core/sim/api';
import type { Team } from '../core/types';
import { VIEW_H } from '../game/render';
import { Arcade, SCENARIOS, Scenario, defenseKit } from '../game/arcade';
import type { UserPossessionSetup } from '../core/sim/api';
import { setCrowd, sfx, stopCrowd } from '../audio/sfx';
import { act, getSave, touchQuiet, flush } from '../state/store';
import { Btn, FormTag, Stars, short } from './kit';
import { announce } from '../game/announcer';
import { HEAT_COLOR, HEAT_HELP, HEAT_NAMES, fireOf, heatAfterMoment, heatAfterRun, heatLevel } from '../game/heat';
import { replace } from './router';

const fmtClock = (s: number): string => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const STAT_WORD: Record<string, string> = { pts: 'points', reb: 'rebounds', ast: 'assists', tpm: 'threes', stl: 'steals', blk: 'blocks' };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** A mouse (and so, most likely, a keyboard) rather than a touch screen. */

/** Choose the situation for the next key moment: varied, never the same twice running. */
type Adjust = 'rim' | 'shoot' | 'lock';
const ADJUST: Record<Adjust, { label: string; effect: string }> = {
  rim: { label: 'Attack the rim', effect: 'Layups and dunks +8%, more breaks and post-ups' },
  shoot: { label: 'Let it fly', effect: 'Steadier aim, more open looks' },
  lock: { label: 'Lock down', effect: 'They shoot worse in simulated play' },
};

function pickScenario(s: UserPossessionSetup, momentum: number, used: Scenario[], adjust: Adjust | null): Scenario {
  // down three at the death: only a three will do
  if ((s.clutch || s.lastShot) && s.oppScore - s.userScore === 3) return 'needthree';
  if (s.lastShot) return Math.random() < 0.55 ? 'iso' : Math.random() < 0.5 ? 'inbound' : 'halfcourt';
  const last = used[used.length - 1], prev = used[used.length - 2];
  const w: [Scenario, number][] = [
    ['halfcourt', 1.6], ['pnr', 2], ['post', adjust === 'rim' ? 2.6 : 1.6], ['iso', 1.6], ['open', adjust === 'shoot' ? 3 : 1.6], ['lateclock', 1],
    ['fastbreak', (momentum > 15 ? 3.2 : 1.6) * (adjust === 'rim' ? 1.5 : 1)],
    ['freethrows', used.length >= 2 && used.filter(u => u === 'freethrows').length < 2 ? (s.clutch ? 1.6 : 0.9) : 0],
    ['inbound', used.length >= 1 ? 1.1 : 0],
    ['double', used.length >= 2 ? (momentum > 10 ? 1.8 : 1.1) : 0],
  ];
  const pool = w.filter(([k]) => k !== last && (k !== prev || Math.random() < 0.4));
  let r = Math.random() * pool.reduce((a, [, v]) => a + v, 0);
  for (const [k, v] of pool) { r -= v; if (r < 0) return k; }
  return 'halfcourt';
}

interface Line { text: string; cls: string }
type Overlay =
  | { kind: 'intro' } | { kind: 'ball'; text: string; sub: string; hint: string; run: string; heat: string; timeout: boolean } | { kind: 'half' } | { kind: 'period'; text: string } | { kind: 'final'; post: PostGame } | { kind: 'fight'; fight: Fight }
  | { kind: 'crunch'; sub: string } | { kind: 'defense'; sub: string; call: string; behind: boolean } | null;

export function GameScreen({ params }: { params: Record<string, any> }) {
  const save = getSave();
  const g = save.schedule.find(x => x.id === params.gameId)!;
  const me = save.teams[save.userTeamId];
  const home = save.teams[g.homeId], away = save.teams[g.awayId];
  const iAmHome = g.homeId === me.id;
  // the kit for tonight: home, road, or the one saved for the rival
  const kitColors = myKit(save, iAmHome, peekRivalry(save).teamId === (iAmHome ? g.awayId : g.homeId));
  // and what they wear against it (turned around if the colors clash), as it looks on the floor
  const theirKit = defenseKit(kitColors, (iAmHome ? away : home).colors);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const clockEl = useRef<HTMLElement>(null);
  const [score, setScore] = useState({ home: 0, away: 0, q: 1 });
  const [lines, setLines] = useState<Line[]>([]);
  const [overlay, setOverlay] = useState<Overlay>({ kind: 'intro' });
  const [playing, setPlaying] = useState(false);
  const [crowd, setCrowdLevel] = useState(50);
  const [heatNow, setHeatNow] = useState(0);
  const [heatHelp, setHeatHelp] = useState(false);
  const [swing, setSwing] = useState<{ text: string; color: string } | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const ctl = useRef({ fast: false, skip: false, started: null as null | (() => void), cancel: false, go: null as null | (() => void), objective: null as Objective | null, timeouts: 2, callTimeout: null as null | (() => void), adjust: null as null | ((a: Adjust) => void), fight: null as null | ((end: FightEnd) => void), crunch: null as null | (() => void), defend: null as null | ((how: 'play' | 'foul' | 'stop') => void) });
  const [crunchOn, setCrunchOn] = useState(false);
  const [timeouts, setTimeouts] = useState(2);
  const offers = useRef<Objective[]>(offerObjectives(save, g.id)).current;
  // read once: the edge is spent when the game ends
  const edge = useRef(edgeFor(save)).current;
  const info = useRef(intel(save, g)).current;
  // tonight's milestone chase and ring night, as the game starts
  const chases = useRef(chasesTonight(save)).current;
  const rings = useRef(ringNightDue(save, g) ? ringWinners(save) : null).current;
  const [fast, setFast] = useState(false);
  const tipsRef = useRef<string[]>([]);

  // keep the 8:9 court as large as the space allows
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
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (g.played) { replace('hub'); return; }
    if (tutorialNeeded(save)) { replace('practice'); return; } // the controls tutorial comes first
    const c = ctl.current;
    const arcade = new Arcade(canvas.current!, {
      paint: home.colors.primary, accent: home.colors.secondary, banners: home.titles.length,
      crowdA: home.colors.primary, crowdB: home.colors.secondary,
      ...courtFor(save, home.id),
      rafters: { years: home.titles, retired: (home.retired ?? []).map(r => r.num) },
    });
    arcade.onClock = clock => { if (clockEl.current) clockEl.current.textContent = fmtClock(clock); };
    const live = startLiveGame(save, g, new Rng((save.rng ^ (g.id * 2654435761)) >>> 0));
    const highlights: string[] = [];
    const userCrowd = () => (iAmHome ? live.crowd : 100 - live.crowd);
    // records within reach in this game: marked the moment they fall
    const targets = recordTargets(save), broke = new Set<string>();
    const recordCheck = (): { call: string; label: string } | null => {
      if (!targets.length) return null;
      const box = live.result().box, mine = iAmHome ? box.home : box.away;
      for (const t of targets) {
        const k = `${t.playerId}:${t.stat}:${t.label}`;
        if (broke.has(k)) continue;
        const l = mine.find(x => x.playerId === t.playerId);
        if (l && boxStat(l, t.stat) >= t.need) { broke.add(k); return { call: `RECORD! ${save.players[t.playerId]?.name.split(' ').pop()?.toUpperCase()}`, label: `${save.players[t.playerId]?.name}: ${t.label.toLowerCase()} for ${STAT_WORD[t.stat]}` }; }
      }
      return null;
    };
    const celebrate = async () => {
      const rec = recordCheck();
      if (!rec || c.skip) return;
      sfx.cheer(true);
      setLines(ls => [...ls.slice(-5), { text: `RECORD! ${rec.label}`, cls: 'mine' }]);
      setSwing({ text: rec.call, color: 'var(--gold)' }); await sleep(1500); setSwing(null);
    };
    let lastQ = 1;
    const push = (r: PossessionResult) => {
      const mine = r.offense === me.id;
      lastQ = r.quarter;
      setLines(ls => [...ls.slice(-5), { text: r.text, cls: r.points > 0 ? (mine ? 'mine' : 'theirs') : '' }]);
      setScore({ home: r.homeScore, away: r.awayScore, q: r.quarter });
      touchQuiet(s => { if (s.liveGame?.gameId === g.id) { s.liveGame.me = iAmHome ? r.homeScore : r.awayScore; s.liveGame.them = iAmHome ? r.awayScore : r.homeScore; } });
      if (clockEl.current) clockEl.current.textContent = fmtClock(r.clockEnd);
      arcade.setCrowd(live.crowd); setCrowdLevel(userCrowd()); setCrowd(live.crowd);
    };
    const used: Scenario[] = [];
    // the team's heat, from the big moments: one meter for how it is going
    let heat = 0;
    let myRun = 0, oppRun = 0, moments = 0;
    let adjust: Adjust | null = null;
    let scored = 0;
    const lean = pressure(save);
    const stats: MomentStats = { moments: 0, scored: 0, turnovers: 0, wayOff: 0, shotClock: 0, fakes: 0, passes: 0 };
    // once in a long while, a hot rivalry game boils over
    const forceAt = import.meta.env.DEV ? (window as unknown as { __fightAt?: number }).__fightAt : undefined;
    const fight: Fight | null = forceAt ? { mine: me.lineup[0], theirs: (iAmHome ? away : home).lineup[0], at: forceAt, level: (window as unknown as { __fightLevel?: 1 | 2 | 3 }).__fightLevel ?? 2 } : rollFight(save, g, new Rng(((save.rng ^ (g.id * 40503)) + 7) >>> 0), CONTROLLED_POSSESSIONS);
    let fought = false;
    const run = async () => {
      await new Promise<void>(res => { c.started = res; });
      // from tip-off the game counts: leave it now and it is finished without you (a loss if you were behind)
      touchQuiet(s => { s.liveGame = { gameId: g.id, me: 0, them: 0 }; }); void flush();
      sfx.whistle();
      let crunched = false;
      const when = (q: number, clock: number) => `${q > 4 ? 'OT' : `Q${q}`} · ${fmtClock(clock)}`;
      const lead = (mine: number, theirs: number) => (mine === theirs ? 'TIED' : mine > theirs ? `UP ${mine - theirs}` : `DOWN ${theirs - mine}`);
      while (!c.cancel) {
        // the last two minutes of a close game are played live
        // (test scripts can force it in a dev build, however far apart the scores are)
        if (!crunched && !c.skip && live.crunchDue(import.meta.env.DEV && (window as unknown as { __crunch?: boolean }).__crunch ? 999 : undefined)) {
          crunched = true;
          live.startCrunch(); setCrunchOn(true);
          const st = live.result(), mine = iAmHome ? st.homeScore : st.awayScore, theirs = iAmHome ? st.awayScore : st.homeScore;
          sfx.whistle();
          setOverlay({ kind: 'crunch', sub: `${lastQ > 4 ? 'OT' : `Q${lastQ}`} · ${clockEl.current?.textContent ?? '2:00'} · ${lead(mine, theirs)}` });
          await Promise.race([sleep(4000), new Promise<void>(res => { c.crunch = res; })]);
          c.crunch = null; setOverlay(null);
          if (c.cancel) break;
        }
        const step = live.next();
        if (step.kind === 'possession') {
          push(step.result);
          if (step.result.offense === me.id) myRun += step.result.points; else oppRun += step.result.points;
          if (!c.skip) await sleep(c.fast ? 12 : 55);
          if (step.result.offense === me.id) await celebrate();
        } else if (step.kind === 'user') {
          if (c.skip) { push(live.simUser()); continue; }
          const s = step.setup;
          const sc = pickScenario(s, live.momentum, used, adjust);
          used.push(sc); moments++;
          const info = SCENARIOS[sc];
          if (moments > 1) { heat = heatAfterRun(heat, myRun, oppRun); setHeatNow(heat); }
          const isRun = Math.abs(myRun - oppRun) >= 6 && Math.min(myRun, oppRun) <= Math.max(myRun, oppRun) * 0.6;
          const run = moments === 1 ? '' : !isRun ? `Since your last play: you ${myRun}, them ${oppRun}` : myRun > oppRun ? `Your team went on a ${myRun}-${oppRun} run` : `They went on a ${oppRun}-${myRun} run`;
          // the heat, in a line: what it is doing for you on this play
          const hl = heatLevel(heat);
          const heatLine = hl >= 2 ? `${HEAT_NAMES[hl]}: ${hl === 3 ? 'steadiest shot, and they will double the ball' : 'everyone\'s shot is steadier'}` : '';
          setOverlay({ kind: 'ball', text: s.lastShot ? 'LAST SHOT' : s.clutch ? `CLUTCH: ${info.name}` : info.name, sub: `${s.userScore}-${s.oppScore} · ${s.quarter > 4 ? 'OT' : `Q${s.quarter}`} ${fmtClock(s.clock)}`, hint: info.hint, run, heat: heatLine, timeout: c.timeouts > 0 && oppRun - myRun >= 6 && live.momentum < 0 });
          c.callTimeout = () => { if (c.timeouts <= 0) return; c.timeouts--; setTimeouts(c.timeouts); live.timeout(); sfx.whistle(); c.callTimeout = null; setOverlay(o => (o && o.kind === 'ball' ? { ...o, timeout: false, run: 'Timeout. Their run is over.' } : o)); };
          sfx.select();
          // read the situation, then tap (or wait) to play it
          await Promise.race([sleep(c.fast ? 1400 : crunched ? 1800 : 3200), new Promise<void>(res => { c.go = res; })]);
          c.go = null; c.callTimeout = null;
          if (c.cancel) break;
          setOverlay(null); setPlaying(true);
          const res = await arcade.play({
            poss: s, offense: s.offense.map(id => withForm(save.players[id])), defense: s.defense.map(id => withPressure(save.players[id], lean)),
            offColors: kitColors, defColors: (iAmHome ? away : home).colors,
            ocStars: me.staff.oc?.stars ?? 0, difficulty: save.settings.difficulty,
            perks: { shooting: perk(save, 'shooting') + (adjust === 'shoot' ? 2 : 0) + (edge?.kind === 'shoot' ? 1 : 0), handles: perk(save, 'handles'), passing: perk(save, 'passing'), rim: perk(save, 'rim') + (adjust === 'rim' ? 2 : 0) },
            scenario: sc, fire: fireOf(heat), challenge: challenge(save), keys: DESKTOP, feature: chases[0]?.playerId,
          });
          if (c.cancel) break;
          setPlaying(false);
          highlights.push('played', ...res.highlights);
          if (res.points > 0) scored++;
          stats.moments++; if (res.points > 0) stats.scored++;
          stats.passes += res.passes;
          if (res.highlights.includes('fake')) stats.fakes++;
          for (const ev of res.outcome.events) if (ev.t === 'tov') { if ((ev as { kind?: string }).kind === 'shotclock') stats.shotClock++; else stats.turnovers++; }
          if (res.quality === 0 || res.quality === 1) stats.wayOff++;
          const was = heatLevel(heat);
          const big = res.highlights.some(h => h === 'three' || h === 'dunk' || h === 'andone');
          heat = heatAfterMoment(heat, res.points, big);
          const now = heatLevel(heat);
          const after = live.resolveUser(res.outcome);
          push(after);
          // on fire, every score you make sets off a full run
          if (now === 3 && res.points >= 2) live.heatUp();
          setHeatNow(heat);
          myRun = 0; oppRun = 0;
          // the announcer calls it, with who did it and how his night is going
          const madeBy = res.shots.filter(x => x.made).pop()?.by;
          const line = madeBy !== undefined ? (iAmHome ? live.result().box.home : live.result().box.away).find(l => l.playerId === madeBy) : undefined;
          const scorer = madeBy !== undefined && line ? { name: save.players[madeBy]?.name ?? '', pts: line.pts, tpm: line.tpm, tpa: line.tpa } : undefined;
          const lead = iAmHome ? after.homeScore - after.awayScore : after.awayScore - after.homeScore;
          const ann = c.skip ? null : announce({ highlights: res.highlights, points: res.points, scorer, clutch: s.clutch || s.lastShot, lead, seed: moments * 7 + g.id });
          if (ann) { setSwing({ text: ann.big, color: ann.color }); setCaption(ann.caption); await sleep(c.fast ? 700 : 1400); setSwing(null); setCaption(null); }
          const call = now > was && now >= 2 ? `${HEAT_NAMES[now]}!` : now < was && was >= 2 ? 'COOLED OFF' : '';
          if (call) { setSwing({ text: call, color: HEAT_COLOR[now] }); await sleep(now === 3 ? 1200 : 900); setSwing(null); }
          await celebrate();
          // a poster dunk or a crossover that drops a man is how a rivalry game boils over
          const provoked = !fought && !c.skip && (res.highlights.includes('posterdunk') || res.highlights.includes('ankles'))
            ? provokedFight(save, g, new Rng(((save.rng ^ (g.id * 7919) ^ (moments * 104729)) + 11) >>> 0), madeBy ?? res.outcome.events.find(e => e.t === 'shot')?.by) : null;
          const brawl = provoked ?? (fight && !fought && moments >= fight.at && !c.skip ? fight : null);
          if (brawl) {
            fought = true;
            sfx.whistle();
            setOverlay({ kind: 'fight', fight: brawl });
            const end = await new Promise<FightEnd>(res => { c.fight = res; });
            c.fight = null;
            if (c.cancel) break;
            const text = act((s2, rng) => settleFight(s2, brawl, end, rng));
            if (end !== 'calm') live.eject([brawl.mine, brawl.theirs]);
            setLines(ls => [...ls.slice(-5), { text, cls: end !== 'calm' ? 'theirs' : '' }]);
            setOverlay(null);
          }
        } else if (step.kind === 'defense') {
          // crunch time, their ball: let them play it, foul to stop the clock, or burn a timeout for a stop
          if (c.skip) { push(live.defend('play')); continue; }
          const behind = step.userScore < step.oppScore;
          setOverlay({ kind: 'defense', sub: `${when(step.quarter, step.clock)} · THEY HAVE THE BALL`, call: lead(step.userScore, step.oppScore), behind });
          sfx.select();
          const how = await new Promise<'play' | 'foul' | 'stop'>(res => { c.defend = res; });
          c.defend = null; setOverlay(null);
          if (c.cancel) break;
          if (how === 'stop') { c.timeouts--; setTimeouts(c.timeouts); sfx.whistle(); }
          const r = live.defend(how);
          push(r);
          oppRun += r.points;
          await sleep(c.fast ? 200 : 600);
        } else if (step.kind === 'period') {
          if (!c.skip && step.ended === 2 && !step.ot) {
            sfx.buzzer();
            setOverlay({ kind: 'half' });
            adjust = await new Promise<Adjust>(res => { c.adjust = res; });
            c.adjust = null;
            if (adjust === 'lock') live.tightenDefense(0.035);
            setOverlay(null);
          } else if (!c.skip) {
            sfx.buzzer();
            setOverlay({ kind: 'period', text: step.ot ? 'END OF OVERTIME' : step.ended === 2 ? 'HALFTIME' : step.ended === 4 ? 'END OF REGULATION' : `END OF Q${step.ended}` });
            await sleep(c.fast ? 500 : 1300);
            setOverlay(null);
          }
        } else break;
      }
      if (c.cancel) return;
      const result = live.result();
      const post = act((s, rng) => { adaptChallenge(s, scored, moments); return finishUserGame(s, s.schedule.find(x => x.id === g.id)!, result, highlights, rng, c.objective); });
      setScore(sc => ({ ...sc, home: result.homeScore, away: result.awayScore }));
      sfx.buzzer(); if (post.won) { sfx.cheer(true); sfx.fanfare(); } else sfx.groan();
      tipsRef.current = coachTips(stats, save.settings.difficulty, challenge(getSave()), DESKTOP);
      setOverlay({ kind: 'final', post });
    };
    void run();
    return () => { c.cancel = true; arcade.destroy(); stopCrowd(); };
  }, []);

  const start = () => { setOverlay(null); ctl.current.started?.(); };
  // mouse and keyboard: every prompt in the game answers to a key
  const overlayNow = useRef(overlay);
  overlayNow.current = overlay;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase(), o = overlayNow.current, go = k === ' ' || k === 'enter';
      if (!o) return;
      if (o.kind === 'intro') {
        if (go) { e.preventDefault(); start(); }
        else if (careerGames(save) > 0 && k >= '1' && k <= '3' && offers[+k - 1]) { ctl.current.objective = offers[+k - 1]; start(); }
      } else if (o.kind === 'ball') {
        if (go) { e.preventDefault(); ctl.current.go?.(); }
        else if (k === 't') ctl.current.callTimeout?.();
      } else if (o.kind === 'half') {
        const a = (['rim', 'shoot', 'lock'] as Adjust[])['123'.indexOf(k)];
        if (a && k !== '') ctl.current.adjust?.(a);
      } else if (o.kind === 'crunch') {
        if (go) { e.preventDefault(); ctl.current.crunch?.(); }
      } else if (o.kind === 'defense') {
        if (k === '1' || go) { e.preventDefault(); ctl.current.defend?.('play'); }
        else if (k === '2' && o.behind) ctl.current.defend?.('foul');
        else if ((k === 't' || k === '3') && ctl.current.timeouts > 0) ctl.current.defend?.('stop');
      } else if (o.kind === 'final' && go) { e.preventDefault(); replace('postgame', { post: o.post, tips: tipsRef.current }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // the very first game is just the game: no challenge to pick. The one-line reminder stays for two games.
  const first = careerGames(save) === 0, early = careerGames(save) < 2;
  const [pickChal, setPickChal] = useState(false);
  const q = score.q > 4 ? `OT${score.q - 4 > 1 ? score.q - 4 : ''}` : `Q${score.q}`;
  const myScore = iAmHome ? score.home : score.away, oppScore = iAmHome ? score.away : score.home;

  return (
    <div class="game">
      <div class="scorebar">
        <div class="side"><span class="swatch" style={{ background: iAmHome ? theirKit.primary : kitColors.primary }} /><span class="abbr">{away.abbr}{!iAmHome && <i class="you">YOU</i>}</span><span class="pts">{score.away}</span></div>
        <div class="mid">{g.playoff ? 'PLAYOFFS' : `WEEK ${g.week}`} · {q}<b ref={clockEl as any}>{fmtClock(QUARTER_SECONDS)}</b>{crunchOn && <span class="tag bad livetag">LIVE</span>}</div>
        <div class="side r"><span class="swatch" style={{ background: iAmHome ? kitColors.primary : theirKit.primary }} /><span class="abbr">{home.abbr}{iAmHome && <i class="you">YOU</i>}</span><span class="pts">{score.home}</span></div>
      </div>
      <div class="courtwrap" ref={wrap}>
        <canvas ref={canvas} />
        {overlay?.kind === 'intro' && (
          <div class="overlay dimmed scroll">
            <div class="head dim">{g.playoff ? ROUND_NAMES[g.week - cal(save).regWeeks].toUpperCase() : `WEEK ${g.week}`}</div>
            <div class="bigcall">{away.name.toUpperCase()}<br />AT<br />{home.name.toUpperCase()}</div>
            {info.rival && (() => { const rv = peekRivalry(save), lv = rivalHeat(rv.heat); return <div class="head gold">RIVALRY GAME · <span class={HEAT_CLASS[lv]}>{lv}</span> · {h2hText(save, rv.teamId).toUpperCase()}</div>; })()}
            {edge && <div class="good" style={{ maxWidth: '330px' }}>EDGE · {edge.label}</div>}
            {rings && (
              <div class="panel ringnight">
                <Confetti n={70} />
                <div class="head gold">RING NIGHT</div>
                <div class="rn-banner">CHAMPIONS<br />S{save.year - 1}</div>
                <div style={{ fontSize: '18px' }}>{rings.length ? `Rings for ${rings.slice(0, 6).join(', ')}${rings.length > 6 ? ` and ${rings.length - 6} more` : ''}.` : 'The banner goes up for the champions.'}</div>
              </div>
            )}
            {chases.length > 0 && (
              <div class="panel chasecard">
                <div class="head gold">MILESTONE CHASE</div>
                {chases.slice(0, 2).map(c => <div style={{ fontSize: '19px' }}>{c.text}.</div>)}
                <div class="dim" style={{ fontSize: '16px' }}>He gets the ball in the key moments.</div>
              </div>
            )}
            {early && (
              <div class="panel tutcard" style={{ fontSize: '20px' }}>
                <div>You play the big moments. Score, and your team goes on a run.</div>
                {DESKTOP && <div class="dim tuthint">WASD move · hold Space to shoot · 1-4 pass · Shift crossover</div>}
              </div>
            )}
            <Btn kind="primary big" onClick={start}>Tip off{DESKTOP ? ' (Space)' : ''}</Btn>
            {!first && (pickChal ? (
              <div class="panel col" style={{ maxWidth: '330px', gap: '6px', textAlign: 'left' }}>
                <div class="head gold">PICK A CHALLENGE</div>
                {offers.map((o, i) => (
                  <Btn class="opt" onClick={() => { ctl.current.objective = o; start(); }} silent>
                    <span>{DESKTOP ? `${i + 1}. ` : ''}{o.text}</span><span class="fx gold">{o.reward}</span>
                  </Btn>
                ))}
              </div>
            ) : <Btn kind="small" onClick={() => setPickChal(true)}>Add a challenge for credits</Btn>)}
          </div>
        )}
        {overlay?.kind === 'ball' && (
          <div class="overlay dimmed" onClick={e => { if (!(e.target as HTMLElement).closest('.btn')) ctl.current.go?.(); }}>
            <div class="head dim">KEY MOMENT</div>
            <div class="bigcall">{overlay.text}</div>
            <div class="head">{overlay.sub}</div>
            <Sides mine={kitColors} theirs={theirKit} />
            <div class="panel" style={{ maxWidth: '300px', fontSize: '20px' }}>{overlay.hint}</div>
            {overlay.run && <div class={overlay.run.startsWith('They') ? 'bad' : overlay.run.startsWith('Your') || overlay.run.startsWith('Timeout') ? 'good' : 'dim'}>{overlay.run}</div>}
            {overlay.heat && <div style={{ color: HEAT_COLOR[heatLevel(heatNow)] }}>{overlay.heat}</div>}
            {overlay.timeout && <Btn kind="danger" onClick={() => ctl.current.callTimeout?.()}>Timeout: stop their run ({timeouts} left)</Btn>}
            <div class="head dim">{DESKTOP ? 'CLICK OR PRESS SPACE TO PLAY' : 'TAP TO PLAY'}{overlay.timeout && DESKTOP ? ' · T: TIMEOUT' : ''}</div>
          </div>
        )}
        {overlay?.kind === 'fight' && (
          <FightOverlay fight={overlay.fight} home={home} away={away} iAmHome={iAmHome} onDone={end => ctl.current.fight?.(end)} />
        )}
        {overlay?.kind === 'crunch' && (
          <div class="overlay dimmed" onClick={() => ctl.current.crunch?.()}>
            <div class="head dim">{overlay.sub}</div>
            <div class="bigcall">CRUNCH TIME</div>
            <div class="panel tutcard" style={{ fontSize: '19px' }}>Close game: the last two minutes are live. Every one of your possessions is yours to play.</div>
            <Btn kind="primary big" onClick={() => ctl.current.crunch?.()}>Let's go{DESKTOP ? ' (Space)' : ''}</Btn>
          </div>
        )}
        {overlay?.kind === 'defense' && (
          <div class="overlay dimmed">
            <div class="head dim">{overlay.sub}</div>
            <div class="bigcall" style={{ color: overlay.behind ? 'var(--bad)' : overlay.call === 'TIED' ? 'var(--gold)' : 'var(--good)' }}>{overlay.call}</div>
            <div class="panel tutcard" style={{ fontSize: '19px' }}>{overlay.behind ? 'Let them run their play, or foul now: they go to the line and the clock stops.' : overlay.call === 'TIED' ? 'Get a stop and the last word is yours.' : 'Get a stop and you are nearly home.'}</div>
            <div class="row" style={{ gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <Btn kind="primary" onClick={() => ctl.current.defend?.('play')}>Defend{DESKTOP ? ' (1)' : ''}</Btn>
              {overlay.behind && <Btn onClick={() => ctl.current.defend?.('foul')}>Foul{DESKTOP ? ' (2)' : ''}</Btn>}
              {timeouts > 0 && <Btn onClick={() => ctl.current.defend?.('stop')}>Timeout ({timeouts}){DESKTOP ? ' (T)' : ''}</Btn>}
            </div>
            {timeouts > 0 && <div class="dim" style={{ fontSize: '16px' }}>A timeout draws up a stop: they shoot worse this trip.</div>}
          </div>
        )}
        {overlay?.kind === 'half' && (
          <div class="overlay dimmed">
            <div class="bigcall">HALFTIME</div>
            <div class="head">{away.abbr} {score.away} · {home.abbr} {score.home}</div>
            <div class="panel col" style={{ maxWidth: '330px', gap: '6px', textAlign: 'left' }}>
              <div class="head gold">SECOND-HALF ADJUSTMENT</div>
              {(Object.keys(ADJUST) as Adjust[]).map((k, i) => (
                <Btn class="opt" onClick={() => ctl.current.adjust?.(k)}>
                  <span>{DESKTOP ? `${i + 1}. ` : ''}{ADJUST[k].label}</span><span class="fx">{ADJUST[k].effect}</span>
                </Btn>
              ))}
            </div>
          </div>
        )}
        {heatHelp && (
          <div class="overlay dimmed" onClick={() => setHeatHelp(false)}>
            <div class="panel col" style={{ maxWidth: '320px', gap: '6px' }}>
              <div class="head gold">HEAT</div>
              {HEAT_HELP.map(([lv, t]) => <div><span class="head" style={{ color: HEAT_COLOR[lv] }}>{HEAT_NAMES[lv]}</span> <span>{t}</span></div>)}
              <Btn kind="primary" onClick={() => setHeatHelp(false)}>Got it</Btn>
            </div>
          </div>
        )}
        {swing && <div class="overlay"><div class="bigcall" style={{ color: swing.color }}>{swing.text}</div></div>}
        {caption && <div class="tvcaption">{caption}</div>}
        {overlay?.kind === 'period' && <div class="overlay dimmed"><div class="bigcall">{overlay.text}</div><div class="head">{away.abbr} {score.away} · {home.abbr} {score.home}</div></div>}
        {overlay?.kind === 'final' && overlay.post.won && <Confetti />}
        {overlay?.kind === 'final' && (
          <div class="overlay dimmed">
            <div class="bigcall" style={{ color: overlay.post.won ? 'var(--good)' : 'var(--bad)' }}>{overlay.post.won ? 'VICTORY!' : 'DEFEAT'}</div>
            <div class="head">{myScore} - {oppScore}</div>
            <Btn kind="primary big" onClick={() => replace('postgame', { post: overlay.post, tips: tipsRef.current })}>Continue</Btn>
          </div>
        )}
      </div>
      <div class="floor">
        <table class="tbl">
          <thead><tr><th>ON THE FLOOR</th><th>SHOOT</th><th>HANDLE</th><th>FINISH</th></tr></thead>
          <tbody>
            {me.lineup.map(id => save.players[id]).filter(Boolean).map(pl => (
              <tr><td><span class="tag pos">{pl.pos}</span> {short(pl.name)}{badgeOf(pl) && <span class="gold" title={BADGES[badgeOf(pl)!].name}> ◆</span>} <FormTag player={pl} compact />{pl.injury?.desc.startsWith('Suspended') && <span class="tag bad"> OUT</span>}</td><td><Stars v={pl.ratings.sht} /></td><td><Stars v={pl.ratings.hnd} /></td><td><Stars v={pl.ratings.fin} /></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="ticker">
        <div class="row">
          {/* the heat: tap it to see what it does */}
          <div class="heatbar tap" onClick={() => setHeatHelp(true)} title="What heat does">
            <span class="head nowrap" style={{ color: HEAT_COLOR[heatLevel(heatNow)] }}>{HEAT_NAMES[heatLevel(heatNow)]}</span>
            <div class="segs">{Array.from({ length: 10 }, (_, i) => <span style={{ background: i < Math.round(heatNow / 10) ? (i < 4 ? HEAT_COLOR[1] : i < 8 ? HEAT_COLOR[2] : HEAT_COLOR[3]) : 'var(--edge)' }} />)}</div>
            <span class="dim">ⓘ</span>
          </div>
          {!playing && overlay?.kind !== 'final' && overlay?.kind !== 'intro' && (
            <>
              <Btn kind="small" class={fast ? 'on' : ''} onClick={() => { ctl.current.fast = !fast; setFast(!fast); }}>{fast ? 'Fast ✓' : 'Fast'}</Btn>
              {!isFinals(save, g) && <Btn kind="small" onClick={() => { ctl.current.skip = true; }}>Sim rest</Btn>}
            </>
          )}
        </div>
        <div class="lines">
          {playing ? <div class="dim">{DESKTOP ? 'WASD/arrows: move · Space: hold to shoot, tap to fake · 1-4: pass · Shift: crossover' : 'Drag: move · Hold SHOOT: shoot · Tap a man: pass'}</div> : lines.slice(-3).map(l => <div class={l.cls}>{l.text}</div>)}
        </div>
      </div>
    </div>
  );
}

/** It boils over: the scene on the court, and the coach's call. */
function FightOverlay({ fight, home, away, iAmHome, onDone }: { fight: Fight; home: Team; away: Team; iAmHome: boolean; onDone: (end: FightEnd) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useRef<FightScene | null>(null);
  const save = getSave();
  const me = iAmHome ? home : away, opp = iAmHome ? away : home;
  const p = save.players[fight.mine], q = save.players[fight.theirs];
  const level = fight.level ?? 1, ban = fightBan(level), fine = fightFine(level);
  const games = `${ban} GAME${ban > 1 ? 'S' : ''}`;
  // choose, then (if you went to hold him back) the timing game, then it plays out
  const [phase, setPhase] = useState<'choose' | 'hold' | 'out'>('choose');
  useEffect(() => {
    const side = (t: Team, first: number) => [first, ...t.lineup.filter(id => id !== first)].map(id => save.players[id]).filter(Boolean);
    const bench = (t: Team) => t.roster.filter(id => !t.lineup.includes(id) && !save.players[id]?.injury).map(id => save.players[id]).filter(Boolean);
    scene.current = new FightScene(ref.current!, {
      court: { paint: home.colors.primary, accent: home.colors.secondary, banners: home.titles.length, ...courtFor(save, home.id), rafters: { years: home.titles, retired: (home.retired ?? []).map(r => r.num) } },
      crowd: { a: home.colors.primary, b: home.colors.secondary },
      mine: side(me, fight.mine), theirs: side(opp, fight.theirs), mineBench: bench(me), theirsBench: bench(opp),
      myColors: myKit(save, iAmHome, true), theirColors: opp.colors, level,
      title: `${FIGHT_NAMES[level]}!`, sub: `${p.name.split(' ').pop()} AND ${q.name.split(' ').pop()} GO AT IT`.toUpperCase(),
    });
    if (import.meta.env.DEV) (window as unknown as { __fightScene?: FightScene }).__fightScene = scene.current;
    return () => scene.current?.destroy();
  }, []);
  const out = (end: FightEnd) => {
    setPhase('out');
    const sc = scene.current!;
    if (end === 'calm') sc.calm(() => onDone('calm'));
    else sc.eject(`BANNED ${games} EACH`, end === 'broke', () => onDone(end));
  };
  const holdHim = () => {
    setPhase('hold');
    scene.current!.hold(p.trait === 'Hothead', ok => out(ok ? 'calm' : 'broke'));
  };
  const phaseNow = useRef(phase);
  phaseNow.current = phase;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (phaseNow.current === 'choose') { if (k === '1') holdHim(); else if (k === '2') out('stand'); }
      else if (phaseNow.current === 'hold' && (k === ' ' || k === 'enter')) { e.preventDefault(); scene.current?.tap(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="overlay fight" onPointerDown={() => { if (phase === 'hold') scene.current?.tap(); }}>
      <canvas ref={ref} class="fightcanvas" />
      {phase === 'choose' && (
        <div class="panel col fightcall">
          <div class="head gold">YOUR CALL, COACH</div>
          <Btn class="opt" onClick={holdHim}><span>{DESKTOP ? '1. ' : ''}Pull him back</span><span class="fx">Hold him and nobody goes. Lose him and he is thrown out anyway</span></Btn>
          <Btn class="opt" onClick={() => out('stand')}><span>{DESKTOP ? '2. ' : ''}Stand by him</span><span class="fx">Both thrown out, banned {ban} game{ban > 1 ? 's' : ''}, fined {fine} credits. Owner -{1 + level}. Team fired up: morale +3, fans +{2 + level}</span></Btn>
        </div>
      )}
      {phase === 'hold' && (
        <div class="panel fightcall center" style={{ fontSize: '19px' }}>{DESKTOP ? 'Press Space when the marker is in the green.' : 'Tap when the marker is in the green.'}</div>
      )}
    </div>
  );
}

/** Which side is yours: your jersey and theirs, as they look on the floor tonight. */
function Sides({ mine, theirs }: { mine: { primary: string; secondary: string }; theirs: { primary: string; secondary: string } }) {
  const shirt = (c: { primary: string; secondary: string }) => <div class="jersey" style={{ width: '30px', height: '34px', background: c.primary, color: c.secondary, fontSize: '12px', paddingTop: '6px' }}><span>1</span></div>;
  return (
    <div class="sides">
      {shirt(mine)}<span class="gold">YOU</span><span class="dim">vs</span><span>THEM</span>{shirt(theirs)}
    </div>
  );
}
