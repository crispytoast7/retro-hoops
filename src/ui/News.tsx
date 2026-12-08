// The news as a weekly paper: each week an edition of your city's paper, your game on the front with the
// score, then short sections (All-Star weekend, player of the week, injuries, deals, around the league,
// the front office). Older editions are a tap back; the plain list is still there for searching.
import { useEffect, useState } from 'preact/hooks';
import type { Save } from '../core/types';
import { touch, useSave } from '../state/store';
import { Btn, Panel, Screen } from './kit';
import { nav } from './router';
import { namedPlayer, newsLink } from './newslink';

type News = Save['news'][number];
const PAPERS = ['Courier', 'Gazette', 'Herald', 'Tribune', 'Chronicle', 'Post'];
const paperName = (city: string): string => `The ${city} ${PAPERS[[...city].reduce((h, c) => h + c.charCodeAt(0), 0) % PAPERS.length]}`;

const isPotw = (n: News) => n.text.startsWith('Player of the Week:');
const isAllStar = (n: News) => /all-star|contest/i.test(n.text);
const isRankings = (n: News) => n.text.startsWith('Power rankings');
const isAssistant = (n: News) => n.text.startsWith('Your assistant');

interface Edition { year: number; week: number; items: News[] }
/** Stories written as a week closes (player of the week, the rankings, the assistant's chores) carry the
 *  new week's number; they are about the week just played, so they go in that week's paper. */
const closing = (n: News) => isPotw(n) || isRankings(n) || isAssistant(n);
function editions(save: Save): Edition[] {
  const out: Edition[] = [];
  for (const n of save.news) {
    const week = closing(n) && n.week > 1 ? n.week - 1 : n.week;
    const e = out.find(x => x.year === n.year && x.week === week);
    if (e) e.items.push(n); else out.push({ year: n.year, week, items: [n] });
  }
  return out.sort((a, b) => b.year - a.year || b.week - a.week);
}

function Story({ save, n, readAt, muted, league }: { save: Save; n: News; readAt: number; muted?: boolean; league?: boolean }) {
  const l = n.list ? null : newsLink(save, n);
  const text = isAssistant(n) ? n.text.replace(/^Your assistant:\s*/, 'Your assistant: ') : n.text;
  return (
    <div class={`np-story ${l ? 'tap' : ''} ${muted ? 'np-muted' : ''}`} onClick={l ? () => nav(l.to, l.params) : undefined}>
      {!league && !muted && (n.n ?? 0) > readAt && <span class="np-new">NEW</span>}
      <span class="grow">{text}{n.list && <> <span class="np-link" onClick={() => nav('rankings', { list: n.list })}>See the list ›</span></>}</span>
    </div>
  );
}

function Paper({ save, e, readAt }: { save: Save; e: Edition; readAt: number }) {
  const me = save.teams[save.userTeamId];
  const leadNews = e.items.find(n => n.kind === 'game' && n.mine);
  // this week's games, with scores, while the season is the current one
  const games = e.year === save.year ? save.schedule.filter(g => g.played && g.week === e.week && (g.homeId === me.id || g.awayId === me.id)) : [];
  const rankings = e.items.find(isRankings);
  const potw = e.items.find(isPotw);
  const star = potw ? namedPlayer(save, potw.text) : null;
  const starMine = !!star && star.teamId === me.id;
  // the player of the week has his own spot (marked when he is yours)
  const used = new Set([leadNews, rankings, potw].filter(Boolean) as News[]);
  const rest = e.items.filter(n => !used.has(n));
  // what is about your club: your stories, your team named, or one of your players
  const aboutYou = (n: News) => n.mine || n.text.includes(me.name) || namedPlayer(save, n.text)?.teamId === me.id;
  const yours = rest.filter(aboutYou).sort((a, b) => (isAssistant(a) ? 1 : 0) - (isAssistant(b) ? 1 : 0));
  const league = rest.filter(n => !aboutYou(n));
  const sections: [string, News[]][] = [
    ['ALL-STAR WEEKEND', league.filter(isAllStar)],
    ['INJURY REPORT', league.filter(n => n.kind === 'injury' && !isAllStar(n))],
    ['DEALS', league.filter(n => ['trade', 'signing', 'draft', 'staff'].includes(n.kind) && !isAllStar(n))],
    ['AROUND THE LEAGUE', league.filter(n => !isAllStar(n) && !['injury', 'trade', 'signing', 'draft', 'staff'].includes(n.kind))],
  ];
  const tag = e.items.some(isAllStar) ? 'All-Star edition' : e.items.some(n => /deadline/i.test(n.text)) ? 'Deadline edition' : e.items.some(n => n.kind === 'draft') ? 'Draft edition' : '';
  return (
    <div class="paper">
      <div class="np-mast">
        <div class="np-name">{paperName(me.city).toUpperCase()}</div>
        <div class="np-date"><span>Season {e.year}</span><span>Week {e.week}</span><span>{tag}</span></div>
      </div>
      {leadNews && <div class="np-lead tap" onClick={() => { const l = newsLink(save, leadNews); if (l) nav(l.to, l.params); }}>{leadNews.text.replace(/[.!]$/, '').toUpperCase()}</div>}
      {games.map(g => {
        const home = g.homeId === me.id, mine = home ? g.homeScore! : g.awayScore!, theirs = home ? g.awayScore! : g.homeScore!;
        const opp = save.teams[home ? g.awayId : g.homeId];
        return <div class="np-score"><span>{me.abbr} {mine}</span><span>·</span><span>{opp.abbr} {theirs}</span><span class={mine > theirs ? 'good' : 'bad'}>{mine > theirs ? 'W' : 'L'}</span></div>;
      })}
      {rankings && <div class="np-muted np-sub">{rankings.text}</div>}
      {(yours.length > 0 || starMine) && (
        <div class="np-yours" style={{ borderColor: me.colors.primary }}>
          <div class="np-sec"><span>YOUR CLUB</span><span>{me.abbr}</span></div>
          {yours.map(n => <Story save={save} n={n} readAt={readAt} muted={isAssistant(n)} />)}
        </div>
      )}
      {potw && (
        <>
          <div class="np-sec"><span>PLAYER OF THE WEEK{starMine ? ' · YOURS' : ''}</span><span>◆</span></div>
          <div class={`np-spot ${star ? 'tap' : ''}`} onClick={star ? () => nav('player', { id: star.id }) : undefined}>
            {star && star.teamId != null && <span class="np-num" style={{ background: save.teams[star.teamId].colors.primary, color: save.teams[star.teamId].colors.secondary }}>{star.num}</span>}
            <div class="grow">{potw.text.replace(/^Player of the Week:\s*/, '')}</div>
          </div>
        </>
      )}
      <div class="np-league">
        {sections.filter(([, ns]) => ns.length).map(([title, ns]) => (
          <>
            <div class="np-sec"><span>{title}</span></div>
            {ns.map(n => <Story save={save} n={n} readAt={readAt} league />)}
          </>
        ))}
      </div>
      {!leadNews && !games.length && !potw && sections.every(([, ns]) => !ns.length) && <div class="np-muted">A quiet week.</div>}
    </div>
  );
}

export function NewsScreen(_p: { params: Record<string, any> }) {
  const save = useSave();
  const [view, setView] = useState<'paper' | 'mine' | 'all'>('paper');
  const [at, setAt] = useState(0);
  // what was new when the page opened stays marked while you read; the page counts as read once opened
  const [readAt] = useState(() => save.newsRead ?? 0);
  useEffect(() => { touch(s => { s.newsRead = s.newsSerial ?? 0; }); }, []);
  const eds = editions(save);
  const e = eds[Math.min(at, eds.length - 1)];

  const items = save.news.filter(n => view === 'all' || n.mine).slice(0, 80);
  return (
    <Screen title="News" section="league">
      <div class="row">
        <Btn class={`grow ${view === 'paper' ? 'primary' : ''}`} onClick={() => setView('paper')}>Paper</Btn>
        <Btn class={`grow ${view === 'mine' ? 'primary' : ''}`} onClick={() => setView('mine')}>My team</Btn>
        <Btn class={`grow ${view === 'all' ? 'primary' : ''}`} onClick={() => setView('all')}>All</Btn>
      </div>
      {view === 'paper' && (e ? (
        <>
          <Paper key={`${e.year}-${e.week}`} save={save} e={e} readAt={readAt} />
          <div class="row between">
            <Btn kind="small" disabled={at >= eds.length - 1} onClick={() => setAt(at + 1)}>‹ Older</Btn>
            <span class="dim" style={{ fontSize: '17px' }}>{at === 0 ? 'Latest' : `${at} week${at === 1 ? '' : 's'} earlier`}</span>
            <Btn kind="small" disabled={at === 0} onClick={() => setAt(at - 1)}>Newer ›</Btn>
          </div>
        </>
      ) : <Panel><div class="dim">Nothing to report yet.</div></Panel>)}
      {view !== 'paper' && (
        <Panel>
          <div class="list">
            {items.length === 0 && <div class="dim">Nothing to report yet.</div>}
            {items.map(n => { const l = n.list ? null : newsLink(save, n); return (
              <div class={`item ${l ? 'tap' : ''}`} style={{ alignItems: 'flex-start' }} onClick={l ? () => nav(l.to, l.params) : undefined}>
                <span class="dim" style={{ fontSize: '16px', minWidth: '44px' }}>S{n.year} W{n.week}</span>
                <div class="grow">
                  <div class={n.mine || n.list ? '' : 'dim'}>{(n.n ?? 0) > readAt && <span class="tag gold" style={{ marginRight: '4px' }}>NEW</span>}{n.text}</div>
                  {n.list && <Btn kind="small" class="goat-open" onClick={() => nav('rankings', { list: n.list })}>See the list</Btn>}
                </div>
                {l && <span class="dim">›</span>}
              </div>
            ); })}
          </div>
        </Panel>
      )}
    </Screen>
  );
}
