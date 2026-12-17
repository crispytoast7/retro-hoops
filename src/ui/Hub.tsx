import { chaseText, recordChases } from '../core/org/records';
import { chasesTonight } from '../core/org/marks';
import { isRivalGame } from '../core/org/week';
import { HEAT_CLASS, h2hText, heatLevel, peekRivalry, rivalStakes } from '../core/org/rivalry';
import { allStarPending, allStarState, finishAllStar } from '../core/org/allstar';
import { badgeOf } from '../core/badges';
import { pcText } from '../state/device';
import { useEffect, useState } from 'preact/hooks';
import { SALARY_CAP } from '../core/constants';
import { capStatus, payroll } from '../core/org/finance';
import { EventOutcome, currentEvent, effectLine, eventText, resolveEvent, teamMorale } from '../core/org/people';
import { Feature, careerGames, checklist, isUnlocked, unlockHint, unlockShort, perkPoints, rankName, tutorialNeeded, xpBar, prog } from '../core/org/progress';
import { cal, isFinals, ROUND_NAMES, seriesNeed } from '../core/season/calendar';
import { advance, playoffsUnsettled, settlePlayoffs } from '../core/season/flow';
import { gamesInWeek, userGame, userGamesInWeek } from '../core/season/schedule';
import { playoffMoment } from '../core/season/bracket';
import { readyToLevel } from '../core/org/xp';
import { assistantHandles, choresList, doChores } from '../core/org/chores';
import { pendingMoment, stakesFor } from '../core/org/moments';
import { freshRanking } from '../core/org/rankings';
import { BigMomentHost } from './BigMoment';
import { ClubView } from './ClubView';
import { PixelIcon } from './icons';
import type { IconName } from './icons';
import { Credits } from './fx';
import { isUnread, unreadNews } from '../core/org/economy';
import { newsLink } from './newslink';
import { JerseyAsk } from './JerseyAsk';
import { jerseyChoices } from '../core/org/jerseys';
import { PlayerWho } from './BigMoment';
import { doPlan, skipPlan, edgeFor, ensureWeek, quietWeek, honorNow, intel, pressure, needsWeek, plansOpen, signSponsor, sponsorOf, sponsorOffers, sponsorOpen, sponsorProgress, weekState } from '../core/org/week';
import { ovr } from '../core/ratings';
import { teamRatings } from '../core/sim/engine';
import type { Effect, Save } from '../core/types';
import { sfx } from '../audio/sfx';
import { act, touch, useSave } from '../state/store';
import { BadgeTag, Btn, confirmDialog, Meter, Modal, Panel, Stars, fullName, money, recordStr, short, teamStarCount, toast, sectionEntry } from './kit';
import { nav, replace, reset } from './router';
import { holdTips } from './Tips';
import { AnniversaryModal, anniversaryDue } from './Anniversary';

const TILES: [string, string, IconName][] = [
  ['roster', 'Roster', 'roster'], ['lineup', 'Lineup', 'lineup'], ['practice', 'Practice', 'practice'],
  ['club', 'Club', 'club'], ['trades', 'Trades', 'trades'], ['scouting', 'Scouting', 'scouting'], ['league', 'League', 'league'],
];
/** The hub's two areas. Club holds facilities, staff and the coach; League holds standings, schedule, stats, news and history. */
const EFFECT_LABEL: Record<Effect['k'], string> = {
  morale: 'Player morale', teamMorale: 'Team morale', fans: 'Fans', owner: 'Owner', credits: 'Credits', rep: 'Reputation',
  injury: 'Out (weeks)', suspend: 'Suspended (weeks)', rest: 'Sits (weeks)', tradeDemand: 'Wants a trade: will not re-sign',
};

function EventModal({ save }: { save: Save }) {
  const [out, setOut] = useState<EventOutcome | null>(null);
  const t = currentEvent(save);
  if (!t && !out) return null;
  if (out) {
    return (
      <Modal>
        <h2>RESULT</h2>
        <div>{out.result}</div>
        <div class="row wrap">
          {out.effects.map(e => <span class={`tag ${e.k === 'tradeDemand' || e.k === 'injury' || e.k === 'suspend' || e.k === 'rest' || e.v < 0 ? 'bad' : 'good'}`}>{EFFECT_LABEL[e.k]}{e.k === 'tradeDemand' ? '' : ` ${e.v > 0 && e.k !== 'injury' && e.k !== 'suspend' && e.k !== 'rest' ? '+' : ''}${e.v}`}</span>)}
        </div>
        <Btn kind="primary" onClick={() => { holdTips(false); setOut(null); touch(); }}>OK</Btn>
      </Modal>
    );
  }
  const subject = save.pendingEvent?.playerId != null ? save.players[save.pendingEvent.playerId] : null;
  return (
    <Modal>
      <h3>THIS WEEK</h3>
      <h2>{t!.title}</h2>
      {subject && <PlayerWho save={save} p={subject} />}
      <div>{eventText(save, t!.text)}</div>
      <div class="col">
        {t!.choices.map((c, i) => (
          <Btn class="opt" onClick={() => { holdTips(true); const o = act((s, rng) => resolveEvent(s, i, rng)); sfx.select(); if (o) setOut(o); else holdTips(false); }}>
            <span>{eventText(save, c.label)}</span>
            <span class="fx">{effectLine(c.effects)}</span>
          </Btn>
        ))}
      </div>
    </Modal>
  );
}

/** The playoff moment already on its way to the screen, so a re-render does not open it twice. */
let shownMoment = '';
const CHORE_SCREEN = { repair: 'facilities', level: 'roster', lineup: 'lineup', scout: 'scouting' } as const;
const PLAN_GROUP = { train: 'TRAIN', prep: 'PREPARE', club: 'CLUB' } as const;
function SponsorOffer({ save }: { save: Save }) {
  if (!sponsorOpen(save)) return null;
  return (
    <Panel title="SPONSOR DEAL · PICK ONE FOR THE SEASON">
      <div class="col" style={{ gap: '6px' }}>
        {sponsorOffers(save).map((o, i) => (
          <Btn class="opt plan" silent onClick={() => { touch(s => signSponsor(s, i)); sfx.coin(); toast(`Signed with ${o.name}.`, true); }}>
            <span class={`tag ${o.tier === 'Bold' ? 'bad' : o.tier === 'Solid' ? 'gold' : 'good'}`}>{o.tier.toUpperCase()}</span>
            <span>{o.name}</span>
            <span class="fx">{o.text}: <span class="gold">+{o.credits} credits</span></span>
          </Btn>
        ))}
      </div>
      <div class="dim" style={{ fontSize: '17px', marginTop: '6px' }}>Hit the target before the season ends and they pay. Miss it and you get nothing.</div>
    </Panel>
  );
}

/** A thin meter for the status strip. */
function MiniMeter({ label, value, color }: { label: string; value: number; color?: string }) {
  const v = Math.max(0, Math.min(100, value));
  const c = color ?? (v >= 60 ? 'var(--good)' : v >= 35 ? 'var(--gold)' : 'var(--bad)');
  return <div class="mini"><div>{label} <b>{label.startsWith('LV') ? '' : Math.round(v)}</b></div><div class="minibar"><i style={{ width: `${v}%`, background: c }} /></div></div>;
}

/** What each meter on the hub means, and what moves it. Short: one line each. */
const METER_HELP = {
  owner: {
    title: 'OWNER APPROVAL', what: 'If it hits zero you are fired (never in your first season at a club).',
    up: ['Wins, and playoff wins most of all', 'Meeting the owner\'s season goals', 'Lunch with the owner, community days', 'Keeping promises you make him'],
    down: ['Losses, worse on a losing streak', 'Big payroll on a losing team', 'Broken guarantees and promises', 'Scandals you laugh off'],
  },
  fans: {
    title: 'FAN SUPPORT', what: 'More fans means more credits from the gate and the team store.',
    up: ['Wins, close wins and rivalry wins', 'Saluting the fans after a win', 'Open practices, ticket promotions', 'All-Stars, contest wins, a Trophy Room'],
    down: ['Losses and losing streaks', 'Losing to your rival', 'Broken guarantees'],
  },
  morale: {
    title: 'TEAM MORALE', what: 'Unhappy players ask for trades and will not re-sign.',
    up: ['Wins', 'Praising players, team dinners, light weeks', 'A captain softens losses', 'Starting the players who deserve it'],
    down: ['Losses', 'Two-a-days and extra practice', 'Good players stuck on the bench', 'Feuds, fines and broken promises'],
  },
} as const;

export function HubScreen(_p: { params: Record<string, any> }) {
  const save = useSave();
  const me = save.teams[save.userTeamId];
  useEffect(() => {
    if (save.fired) replace('fired');
  }, [save.fired]);
  // stop for playoff news: it begins, you advance, you are out, you are champions
  useEffect(() => {
    const m = playoffMoment(save);
    if (!m || save.fired || m.id === shownMoment) return;
    shownMoment = m.id;
    nav(m.kind === 'champion' ? 'champion' : 'bracket', { moment: m });
  });
  // a new coach who has not finished the controls tutorial goes back to it (he may have closed the game half way)
  useEffect(() => { if (tutorialNeeded(save)) replace('practice'); }, []);
  // a playoff game that was played but never counted toward its series (a bug in older versions left the
  // Championship stuck this way) is counted now, which brings up the next game of the series
  useEffect(() => { if (playoffsUnsettled(save)) act((st, rng) => settlePlayoffs(st, rng)); });
  // deal this week's plans the first time the hub shows a new week
  useEffect(() => { if (needsWeek(save)) touch(s => { ensureWeek(s); }); });
  const g = save.phase !== 'offseason' ? userGame(save) : undefined;
  const opp = g ? save.teams[g.homeId === me.id ? g.awayId : g.homeId] : null;
  const rate = (id: number) => { const t = save.teams[id]; return teamRatings(t.roster.map(p => save.players[p]), t.lineup).ovr; };
  const injuredStarters = me.lineup.filter(id => save.players[id]?.injury).length;
  const expiring = me.roster.filter(id => save.players[id].contract.years <= 1).length;
  const rundown = Object.values(me.facilities).filter(f => f.condition < 50).length;
  const c = cal(save);
  const xp = xpBar(save);
  const levelers = readyToLevel(save);
  const steps = checklist(save);
  // what your assistant will do by himself stays off your list
  const chores = choresList(save).filter(c => !assistantHandles(save, c));
  const choreCost = chores.reduce((s, c) => s + c.cost, 0);
  // the things only you can decide
  const people = [
    save.tradeOffer && isUnlocked(save, 'trades') ? <div class="item tap" onClick={() => nav('trades', { tab: 'Offers' })}><span class="dot" /><span class="grow">Trade offer from the {save.teams[save.tradeOffer.aId].name}</span><span class="dim">›</span></div> : null,
    ...save.tradeDemands.filter(id => me.roster.includes(id)).map(id => <div class="item tap" onClick={() => nav('player', { id })}><span class="dot" /><span class="grow">{save.players[id].name} wants a trade</span><span class="tag bad">UNHAPPY</span></div>),
    me.roster.length < 8 ? <div class="item tap" onClick={() => nav('trades', { tab: 'Free Agents' })}><span class="dot" /><span class="grow">Roster is short: sign free agents</span><span class="tag bad">SIGN</span></div> : null,
  ].filter(Boolean);
  const todo = steps.filter(x => !x.done);
  const REG_WEEKS = c.regWeeks, TRADE_DEADLINE_WEEK = c.deadlineWeek;
  const sim = (mode: 'simGame' | 'simWeek') => {
    const before = save.credits;
    const posts = act((s, rng) => advance(s, rng, mode));
    if (posts.length === 1) nav('postgame', { post: posts[0], simmed: true });
    else if (posts.length > 1) { const w = posts.filter(p => p.won).length; toast(`Simulated ${posts.length} games: ${w}-${posts.length - w}. Credits +${save.credits - before}.`, true); }
  };
  const simWeek = () => sim('simWeek');
  const round = save.phase === 'playoffs' ? ROUND_NAMES[save.week - REG_WEEKS] : '';
  const weekGames = save.phase === 'regular' ? userGamesInWeek(save) : [];
  const gameNo = g ? weekGames.findIndex(x => x.id === g.id) + 1 : 0;
  const series = save.phase === 'playoffs' && g ? save.playoffs?.series.find(s => s.winnerId === undefined && (s.highId === me.id || s.lowId === me.id)) : undefined;
  const myW = series ? (series.highId === me.id ? series.highW : series.lowW) : 0, oppW = series ? (series.highId === me.id ? series.lowW : series.highW) : 0;
  const need = series ? seriesNeed(save, series.round) : c.seriesWins;
  // the Championship is played, every game of it
  const finals = !!g && isFinals(save, g);
  const seriesText = !series || need === 1 ? '' : myW === oppW ? `Series tied ${myW}-${oppW}` : myW > oppW ? `You lead ${myW}-${oppW}` : `You trail ${myW}-${oppW}`;
  const info = g ? intel(save, g) : null;
  const edge = edgeFor(save);
  const lean = g ? pressure(save) : 0;
  const planWaiting = plansOpen(save) && !needsWeek(save) && weekState(save).hand.length > 0 && !weekState(save).picked;
  // the weekly move is asked for on the way to the game, so nobody forgets it
  const [ask, setAsk] = useState<null | 'play' | 'sim' | 'week' | 'pick'>(null);
  const run = (what: 'play' | 'sim' | 'week' | 'pick') => { if (what === 'pick') return; if (what === 'play' && g) nav('game', { gameId: g.id }); else if (what === 'sim') sim('simGame'); else simWeek(); };
  // a game you walked out of (a reload, the app closed, Back mid-game) is finished without you, now
  useEffect(() => {
    if (!save.liveGame) return;
    // only the game he actually started, and only if it is still the next one to play
    if (g?.id !== save.liveGame.gameId || g.played) { touch(s => { delete s.liveGame; }); return; }
    const posts = act((s, rng) => advance(s, rng, 'simGame'));
    if (posts.length) { toast('You left your last game: it was finished without you.'); nav('postgame', { post: posts[posts.length - 1], simmed: true }); }
  }, []);
  const go = async (what: 'play' | 'sim' | 'week') => {
    if (what !== 'play' && finals) return;
    // a milestone in reach tonight is worth playing: say so before simming it away
    const ch = what !== 'play' ? chasesTonight(save)[0] : null;
    if (ch && !(await confirmDialog(`${ch.text} tonight. Sim, and it happens without you?`, 'Sim anyway'))) return;
    // the rivalry game is the one the fans care about: ask before handing it to the assistant
    else if (!ch && what !== 'play' && g && isRivalGame(save, g)) {
      const opp = save.teams[g.homeId === save.userTeamId ? g.awayId : g.homeId];
      if (!(await confirmDialog(`This is your rivalry game against the ${opp.name}. Sim it anyway?`, 'Sim anyway'))) return;
    }
    if (planWaiting) setAsk(what); else run(what);
  };
  const sponsor = sponsorOf(save);
  const [explain, setExplain] = useState<null | keyof typeof METER_HELP>(null);
  const fresh = save.phase !== 'offseason' ? freshRanking(save, prog(save).seen) : null;
  const openGames = save.phase !== 'offseason' && gamesInWeek(save, save.week).some(x => !x.played);
  const [showGoals, setShowGoals] = useState(false);
  const [showSponsor, setShowSponsor] = useState(false);
  const [showJerseys, setShowJerseys] = useState(false);
  const greats = save.phase === 'offseason' ? [] : jerseyChoices(save);

  // one line about tonight's game: the thing that matters most, not all of them
  const stakes = g ? stakesFor(save, g.id) : null, chase = recordChases(save, 3)[0];
  const intelLine = !info ? null
    : stakes ? <div class="gold">ON THE LINE · {stakes.label}</div>
    : info.rival ? (() => { const rv = peekRivalry(save), lv = heatLevel(rv.heat), st = rivalStakes(save); return <div><span class="tag gold">RIVALRY</span> <span class={HEAT_CLASS[lv]}>{lv}</span> <span class="dim">· win: +2 credits, fans +{st.win}</span></div>; })()
    : edge ? <div class="good">EDGE · {edge.label}</div>
    : chase ? <div class="tap" onClick={() => nav('player', { id: chase.playerId })}><span class="tag gold">RECORD WATCH</span> <span class="dim">{chaseText(chase)}</span></div>
    : lean >= 1.5 ? <div class="bad">Everyone brings their best against you now.</div>
    : lean <= -1 ? <div class="good">They are taking you lightly tonight.</div>
    : info.star ? <div class="tap" onClick={() => nav('player', { id: info.star!.id })}><span class="dim">Their star:</span> {short(info.star.name)} <Stars v={ovr(info.star)} /></div>
    : info.race ? <div class="dim">{info.race}</div> : null;

  // everything waiting on you, one line each, in the order it matters
  const row = (text: string, onClick: () => void, tag?: [string, string]) => (
    <div class="item tap" onClick={onClick}><span class="dot" /><span class="grow">{text}</span>{tag ? <span class={`tag ${tag[1]}`}>{tag[0]}</span> : <span class="dim">›</span>}</div>
  );
  const next = save.coach.seasons === 0 ? todo[0] : undefined;
  const inbox = save.phase === 'offseason' ? [] : [
    planWaiting ? row('Make your move for the week', () => setAsk('pick')) : null,
    sponsorOpen(save) ? row('Pick a sponsor for the season', () => setShowSponsor(true)) : null,
    ...people,
    greats.length ? row(greats.length === 1 ? `Retire ${greats[0].name}'s number?` : `${greats.length} club greats could have their numbers retired`, () => setShowJerseys(true)) : null,
    fresh ? row('New rankings are out: watch the countdown', () => nav('rankings', { list: fresh.item.list, reveal: true, seenKey: fresh.key })) : null,
    ...chores.map(c => (
      <div class="item todo-row"><span class="dot" /><span class="grow tap" onClick={() => nav(CHORE_SCREEN[c.id])}>{c.text}</span>
        <Btn kind="small" disabled={c.cost > save.credits} onClick={() => { const done = act(s => doChores(s, c.id)); sfx.coin(); toast(done.join('. ') || 'Done.', true); }}>{c.cost ? `Do it ◉${c.cost}` : 'Do it'}</Btn></div>
    )),
    next ? row(next.text, () => { if (next.go) nav(next.go); }, ['NEXT', 'gold']) : null,
  ].filter(Boolean);
  const goalsMet = save.owner.goals.filter(gl => gl.done).length + (sponsor?.paid ? 1 : 0);

  return (
    <div class="screen">
      <div class="topbar">
        <span class="swatch" style={{ background: me.colors.primary, boxShadow: `4px 0 0 ${me.colors.secondary}`, marginRight: '4px' }} />
        <div class="grow">
          <h1 class="nowrap" style={{ fontSize: fullName(me).length > 15 ? (fullName(me).length > 19 ? "11px" : "14px") : undefined }}>{fullName(me)}</h1>
          <div class="dim" style={{ fontSize: '17px' }}>{recordStr(me)} · Season {save.year}{save.phase === 'regular' ? ` · Week ${save.week}/${REG_WEEKS}` : save.phase === 'playoffs' ? ' · Playoffs' : ' · Offseason'}</div>
        </div>
        <Credits value={save.credits} team={me.colors.primary} />
        <Btn kind="small" onClick={() => nav('settings')}>⚙</Btn>
      </div>
      <div class="body">

        {allStarPending(save) && (() => {
          const as = allStarState(save)!;
          const sh = save.players[as.shooterId], dk = save.players[as.dunkerId];
          const mine = as.stars.map(id => save.players[id]).filter(pl => pl && pl.teamId === me.id);
          return (
            <div class="panel as-panel">
              <div class="head gold">★ ALL-STAR WEEKEND</div>
              {mine.length > 0 && <div class="gold">{mine.map(pl => short(pl.name)).join(', ')}: All-Star{mine.length === 1 ? '' : 's'}!</div>}
              <div>{short(sh.name)} is in the three-point contest. {short(dk.name)} is in the dunk contest.</div>
              <div style={{ height: '8px' }} />
              <div class="row">
                <Btn kind="primary" class="grow" onClick={() => nav('allstar')}>Play the contests</Btn>
                <Btn onClick={() => { act(st => finishAllStar(st)); toast('The contests went on without you. Results are in the news.', true); }}>Skip</Btn>
              </div>
            </div>
          );
        })()}

        {save.phase === 'offseason' ? (
          <Panel team title="OFFSEASON">
            <div>The season is over. Awards, contracts, the draft and free agency await.</div>
            <div style={{ height: '8px' }} />
            <Btn kind="primary big block" onClick={() => nav('offseason')}>Go to Offseason</Btn>
          </Panel>
        ) : g && opp ? (
          <Panel team title={save.phase === 'playoffs' ? `${round.toUpperCase()}${need > 1 ? ` · GAME ${myW + oppW + 1}` : ''}` : `WEEK ${save.week}${weekGames.length > 1 ? ` · GAME ${gameNo} OF ${weekGames.length}` : ''} · ${g.homeId === me.id ? 'HOME' : 'AWAY'}`}>
            <div class="row between">
              <div class="col" style={{ gap: '2px' }}><div class="head">{me.abbr}</div><Stars n={teamStarCount(rate(me.id))} /><div class="dim">{recordStr(me)}</div></div>
              <div class="head dim">{g.homeId === me.id ? 'VS' : 'AT'}</div>
              <div class="col right" style={{ gap: '2px', alignItems: 'flex-end' }}><div class="head">{opp.abbr}</div><Stars n={teamStarCount(rate(opp.id))} /><div class="dim">{recordStr(opp)}</div></div>
            </div>
            {intelLine && <div class="intel">{intelLine}</div>}
            <div style={{ height: '10px' }} />
            <div class="row">
              <Btn kind="primary big" class="grow pulse" disabled={me.lineup.length < 5} onClick={() => go('play')}>Play</Btn>
              {careerGames(save) > 0 && !finals && <Btn class="simb" onClick={() => go('sim')}>Sim<small>HALF PAY</small></Btn>}
            </div>
            {seriesText && <div class="gold center" style={{ marginTop: '8px' }}>{seriesText} · best of {need * 2 - 1}</div>}
            {save.phase === 'playoffs' && <><div style={{ height: '8px' }} /><Btn kind="small block" onClick={() => nav('bracket')}>View the bracket</Btn></>}
            {finals && <div class="dim center" style={{ marginTop: '8px' }}>No simming the Championship: you play it.</div>}
            {(weekGames.length > 1 || need > 1) && !finals && <><div style={{ height: '8px' }} /><Btn kind="small block" onClick={() => go('week')}>{save.phase === 'playoffs' ? (need > 1 ? 'Sim the rest of the series' : 'Sim the rest of the round') : 'Sim the rest of the week'} · half pay</Btn></>}
          </Panel>
        ) : (
          <Panel team title={save.phase === 'playoffs' ? 'PLAYOFFS' : gamesInWeek(save, save.week).some(x => x.played && (x.homeId === me.id || x.awayId === me.id)) ? `WEEK ${save.week}` : 'BYE'}>
            <div>{save.phase === 'playoffs' ? (save.playoffs?.series.some(x => x.round === save.week - REG_WEEKS && (x.highId === me.id || x.lowId === me.id)) ? 'Your series is decided. The rest of the round plays out.' : 'Your season is over. The playoffs go on without you.') : openGames ? 'Your games this week are done.' : 'No game this week.'}</div>
            <div style={{ height: '8px' }} />
            <Btn kind="primary block" onClick={simWeek}>{save.phase === 'playoffs' ? `Sim ${round}` : 'Finish Week'}</Btn>
            {save.phase === 'playoffs' && <><div style={{ height: '8px' }} /><Btn kind="small block" onClick={() => nav('bracket')}>View the bracket</Btn></>}
          </Panel>
        )}

        {inbox.length > 0 && (
          <Panel title={`WAITING FOR YOU · ${inbox.length}`}>
            <div class="list inbox">{inbox}</div>
            {chores.length > 1 && <><div style={{ height: '6px' }} /><Btn kind="small block" onClick={() => { const done = act(s => doChores(s)); sfx.coin(); toast(done.length ? `${done.length} jobs done` : 'Done.', true); }}>Do all the jobs {choreCost ? `(◉ up to ${choreCost})` : ''}</Btn></>}
          </Panel>
        )}

        <div class="grid4">
          {TILES.map(([name, label, ico]) => {
            const sec = name === 'club' || name === 'league' ? name : null;
            const entry = sec ? sectionEntry(save, sec) : null, first = entry?.to ?? null;
            const open = name === 'practice' || (sec ? !!first : isUnlocked(save, name as Feature));
            // a section waits on whichever of its parts opens first; on its own, an area waits on itself
            const f = (sec === 'club' ? 'staff' : sec === 'league' ? 'standings' : name) as Feature;
            const count = name === 'trades' && save.tradeOffer ? 1 : entry?.count ?? 0;
            if (!open) return (
              <Btn class="tile locked" onClick={() => toast(unlockHint(save, f, label))} silent>
                <span class="ico"><PixelIcon name={ico} team={me.colors.primary} /></span><span>{label}</span><span class="dim" style={{ fontSize: '7px' }}>{unlockShort(save, f)}</span>
              </Btn>
            );
            return (
              <Btn class="tile" onClick={() => (name === 'trades' && save.tradeOffer ? nav('trades', { tab: 'Offers' }) : nav(first ?? name))}>
                <span class="ico"><PixelIcon name={ico} team={me.colors.primary} /></span><span>{label}</span>
                {count > 0 && <span class="badge tilebadge">{count > 9 ? '9+' : count}</span>}
              </Btn>
            );
          })}
        </div>

        <div class="panel strip">
          <div class="tap" onClick={() => setExplain('owner')}><MiniMeter label="OWNER" value={save.owner.approval} /></div>
          <div class="tap" onClick={() => setExplain('fans')}><MiniMeter label="FANS" value={save.fans} /></div>
          <div class="tap" onClick={() => setExplain('morale')}><MiniMeter label="MORALE" value={teamMorale(save, me)} /></div>
          <div class="tap" onClick={() => isUnlocked(save, 'coach') ? nav('coach') : toast(unlockHint(save, 'coach', 'Your coach profile'))}><MiniMeter label={`LV ${xp.level}`} value={xp.pct} color="var(--accent)" /></div>
          <div class="tap goals" onClick={() => setShowGoals(true)}>
            <span class="dim">{sponsor ? 'Season goals' : "Owner's goals"}:</span> {goalsMet}/{save.owner.goals.length + (sponsor ? 1 : 0)} met <span class="dim">›</span>
          </div>
        </div>

        <Panel title="HEADLINES">
          <div class="list">
            {/* only what involves this club, and the stories big enough to matter to everyone */}
            {honorNow(save) && <div class="item" style={{ minHeight: 0 }}><span class="gold grow">★ Player of the week: {honorNow(save)}</span></div>}
            {save.news.filter(n => (n.mine || n.list || n.big) && !n.text.startsWith('Your assistant')).slice(0, honorNow(save) ? 1 : 2).map(n => (
              <div class="item tap" style={{ minHeight: 0 }} onClick={() => { const l = newsLink(save, n); if (l) nav(l.to, l.params); else nav('news'); }}>
                <span class={`grow ${n.mine ? '' : 'dim'}`}>{n.text}</span>{isUnread(save, n) && <span class="tag gold">NEW</span>}<span class="dim">›</span>
              </div>
            ))}
          </div>
          <Btn kind="small" onClick={() => nav('news')}>All news{unreadNews(save) ? ` (${unreadNews(save)} new)` : ''}</Btn>
        </Panel>

        <Btn kind="small" onClick={() => reset('title')}>Title screen</Btn>
      </div>
      {explain && (
        <Modal onClose={() => setExplain(null)}>
          <h3>{METER_HELP[explain].title}</h3>
          <div>{METER_HELP[explain].what}</div>
          <div class="head good" style={{ marginTop: '8px' }}>RAISES IT</div>
          <ul class="mh-list">{METER_HELP[explain].up.map(t => <li>{t}</li>)}</ul>
          <div class="head bad">TANKS IT</div>
          <ul class="mh-list">{METER_HELP[explain].down.map(t => <li>{t}</li>)}</ul>
          <Btn kind="primary" onClick={() => setExplain(null)}>Got it</Btn>
        </Modal>
      )}
      {showGoals && (
        <Modal onClose={() => setShowGoals(false)}>
          <h3>{sponsor ? 'SEASON GOALS' : "OWNER'S GOALS"}</h3>
          <div class="list">
            {save.owner.goals.map(gl => {
              // progress as the season goes, where there is something to count
              const live = !gl.done && !gl.failed && save.phase !== 'offseason';
              const wins = gl.kind === 'wins' && live ? `${me.record.w}/${gl.target}` : null;
              const young = gl.kind === 'develop' && live ? me.lineup.some(id => save.players[id]?.age <= 23) : null;
              return <div class="item"><span class="grow">{gl.text}</span>
                {gl.done ? <span class="tag good">MET</span> : gl.failed ? <span class="tag bad">MISSED</span>
                  : wins ? <span class={`tag ${me.record.w >= (gl.target ?? 0) ? 'good' : ''}`}>{wins}{me.record.w >= (gl.target ?? 0) ? ' ✓' : ''}</span>
                  : young !== null ? <span class={`tag ${young ? 'good' : ''}`}>{young ? 'ON TRACK' : 'NOT YET'}</span> : null}</div>;
            })}
            {sponsor && (() => { const [v, t] = sponsorProgress(save, sponsor); return (
              <div class="item"><div class="grow"><div>{sponsor.name}: {sponsor.text.toLowerCase()}</div><div class="dim" style={{ fontSize: '17px' }}>Sponsor deal · {sponsor.paid ? 'paid' : `${v}/${t}`}</div></div><span class={`tag ${sponsor.paid ? 'good' : 'gold'}`}>{sponsor.paid ? 'PAID' : `◉ +${sponsor.credits}`}</span></div>
            ); })()}
          </div>
          <div class="dim" style={{ fontSize: '17px' }}>
            Payroll {money(payroll(save, me))} vs {money(SALARY_CAP)} cap ({capStatus(save, me)}) · {expiring} contract{expiring === 1 ? '' : 's'} in final year
            {save.phase === 'regular' && save.week <= TRADE_DEADLINE_WEEK ? ` · Trade deadline after week ${TRADE_DEADLINE_WEEK}` : ''}
          </div>
          <Btn kind="primary" onClick={() => setShowGoals(false)}>Close</Btn>
        </Modal>
      )}
      {showSponsor && sponsorOpen(save) && (
        <Modal onClose={() => setShowSponsor(false)}>
          <SponsorOffer save={save} />
          <Btn onClick={() => setShowSponsor(false)}>Later</Btn>
        </Modal>
      )}
      {showJerseys && (
        <Modal onClose={() => setShowJerseys(false)}>
          <JerseyAsk save={save} />
          <Btn onClick={() => setShowJerseys(false)}>Close</Btn>
        </Modal>
      )}
      {anniversaryDue(save) ? <AnniversaryModal save={save} /> : pendingMoment(save) ? null : <EventModal save={save} />}
      {!anniversaryDue(save) && <BigMomentHost save={save} />}
      {ask && planWaiting && (
        <Modal onClose={() => setAsk(null)}>
          <h3>{ask === 'pick' ? 'THIS WEEK' : 'BEFORE THE GAME'}</h3>
          <h2>YOUR MOVE THIS WEEK</h2>
          <div class="dim" style={{ fontSize: '17px' }}>Pick one. The other two are gone after this week.</div>
          <div class="col" style={{ gap: '6px' }}>
            {weekState(save).hand.map(p => (
              <Btn class="opt plan" silent onClick={() => { const r = act((s, rng) => doPlan(s, p.id, rng)); if (r) { sfx.select(); toast(r, true); } const what = ask; setAsk(null); run(what); }}>
                <span class={`tag ${p.group === 'train' ? 'good' : p.group === 'prep' ? 'gold' : ''}`}>{PLAN_GROUP[p.group]}</span>
                <span>{p.title}</span>
                <span class="fx">{p.effect}</span>
              </Btn>
            ))}
          </div>
          <Btn onClick={() => { touch(s => skipPlan(s)); const what = ask; setAsk(null); run(what); }}>{ask === 'pick' ? 'Skip it this week' : 'Skip this week'}</Btn>
        </Modal>
      )}
    </div>
  );
}
