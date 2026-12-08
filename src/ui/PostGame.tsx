import { useEffect, useState } from 'preact/hooks';
import { Burst, CountUp } from './fx';
import { TROPHIES, coachLevel, rankName } from '../core/org/progress';
import { advance, PostGame } from '../core/season/flow';
import type { BoxLine } from '../core/types';
import { sfx } from '../audio/sfx';
import { act, useSave } from '../state/store';
import { Btn, Panel, Sprite, Tabs, short } from './kit';
import { FORM_NAME } from '../core/org/week';
import { nav, reset } from './router';

function Box({ lines, names }: { lines: BoxLine[]; names: (id: number) => string }) {
  const played = lines.filter(l => l.min > 0).sort((a, b) => Number(b.starter) - Number(a.starter) || b.min - a.min);
  return (
    <div class="scrollx">
      <table class="tbl">
        <thead><tr><th>PLAYER</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>FG</th><th>3P</th><th>FT</th></tr></thead>
        <tbody>
          {played.map(l => (
            <tr><td>{names(l.playerId)}</td><td>{l.min}</td><td>{l.pts}</td><td>{l.orb + l.drb}</td><td>{l.ast}</td><td>{l.stl}</td><td>{l.blk}</td><td>{l.tov}</td>
              <td>{l.fgm}-{l.fga}</td><td>{l.tpm}-{l.tpa}</td><td>{l.ftm}-{l.fta}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PostGameScreen({ params }: { params: Record<string, any> }) {
  const save = useSave();
  const post = params.post as PostGame;
  const tips = (params.tips as string[] | undefined) ?? [];
  const g = save.schedule.find(x => x.id === post.gameId);
  const [tab, setTab] = useState<'Mine' | 'Theirs'>('Mine');
  useEffect(() => { if (post.total > 0) setTimeout(() => sfx.coin(), 400); if (post.levelUp) setTimeout(() => sfx.fanfare(), 800); }, []);
  if (!g || !g.result) return <div class="screen"><div class="title"><Btn kind="primary" onClick={() => reset('hub')}>Back to the hub</Btn></div></div>;
  const r = g.result;
  const home = save.teams[r.homeId], away = save.teams[r.awayId];
  const iAmHome = r.homeId === save.userTeamId;
  const top = save.players[post.topPerformer];
  const topLine = [...r.box.home, ...r.box.away].find(l => l.playerId === post.topPerformer);
  const topTeam = r.box.home.some(l => l.playerId === post.topPerformer) ? home : away;
  const names = (id: number) => (save.players[id] ? short(save.players[id].name) : '—');
  const go = () => {
    if (!params.simmed) act((s, rng) => { advance(s, rng, 'afterUser'); });
    reset('hub');
  };
  const periods = r.homeQ.map((_, i) => (i < 4 ? `Q${i + 1}` : `OT${i - 3}`));
  return (
    <div class="screen">
      {post.levelUp ? <Burst text="LEVEL UP!" sub={`COACH LEVEL ${post.levelUp} · A PERK POINT TO SPEND`} />
        : (post.playerLevelUps ?? []).some(id => (save.players[id] as { pts?: number } | undefined)?.pts) ? <Burst text="LEVEL UP!" sub={`${(post.playerLevelUps ?? []).filter(id => (save.players[id] as { pts?: number } | undefined)?.pts).map(id => save.players[id].name.split(' ').pop()?.toUpperCase()).join(', ')} · A POINT TO SPEND`} /> : null}
      <div class="topbar"><h1 class={`resultpop ${post.won ? 'good' : 'bad'}`}>{post.won ? 'WIN' : 'LOSS'} · FINAL{r.ot ? ' (OT)' : ''}</h1></div>
      <div class="body">
        <Panel team>
          <table class="tbl">
            <thead><tr><th>TEAM</th>{periods.map(p => <th>{p}</th>)}<th>T</th></tr></thead>
            <tbody>
              <tr class={!iAmHome ? 'me' : ''}><td>{away.abbr}</td>{r.awayQ.map(v => <td>{v}</td>)}<td><b><CountUp value={r.awayScore} /></b></td></tr>
              <tr class={iAmHome ? 'me' : ''}><td>{home.abbr}</td>{r.homeQ.map(v => <td>{v}</td>)}<td><b><CountUp value={r.homeScore} /></b></td></tr>
            </tbody>
          </table>
        </Panel>
        {top && topLine && (
          <Panel title="TOP PERFORMER">
            <div class="row tap" onClick={() => nav('player', { id: top.id })}>
              <Sprite player={top} team={topTeam} />
              <div class="grow"><div>{top.name} <span class="dim">{topTeam.abbr}</span></div>
                <div class="gold">{topLine.pts} PTS · {topLine.orb + topLine.drb} REB · {topLine.ast} AST{topLine.stl > 1 ? ` · ${topLine.stl} STL` : ''}{topLine.blk > 1 ? ` · ${topLine.blk} BLK` : ''}</div></div>
            </div>
          </Panel>
        )}
        {tips.length > 0 && (
          <Panel title="COACH'S NOTES">
            <div class="dim" style={{ fontSize: '17px', marginBottom: '4px' }}>That was a rough one in the moments you played. Next game will be a little kinder.</div>
            <div class="list">{tips.map(t => <div class="item" style={{ minHeight: 0 }}><span class="gold" style={{ marginRight: '4px' }}>›</span><span class="grow">{t}</span></div>)}</div>
            <div style={{ height: '6px' }} />
            <Btn kind="small" onClick={() => nav('practice')}>Go to Practice</Btn>
          </Panel>
        )}
        <Panel title="CREDITS EARNED">
          <div class="list">
            {post.credits.map(c => <div class="item" style={{ minHeight: 0 }}><span class="grow">{c.label}</span><span class={c.amount < 0 ? 'bad' : 'gold'}>{c.amount < 0 ? '' : '+'}{Math.round(c.amount * 10) / 10}</span></div>)}
            <div class="item" style={{ minHeight: 0 }}><span class="grow head">PAID OUT</span><span class="head gold">◉ +{post.total}</span></div>
          </div>
        </Panel>
        {post.objective && (
          <Panel title="YOUR CHALLENGE">
            <div class="row"><span class="grow">{post.objective.text}</span><span class={`tag ${post.objective.done ? 'good' : 'bad'}`}>{post.objective.done ? 'DONE' : 'MISSED'}</span></div>
            {post.objective.done && <div class="gold" style={{ marginTop: '4px' }}>{post.objective.reward}</div>}
          </Panel>
        )}
        {((post.notes ?? []).length > 0 || (post.form ?? []).length > 0) && (
          <Panel title="WHAT IT MEANT">
            <div class="list">
              {(post.notes ?? []).map(n => <div class="item" style={{ minHeight: 0 }}><span class={n.good ? 'good' : 'bad'}>{n.text}</span></div>)}
              {(post.form ?? []).map(f => save.players[f.playerId] && (
                <div class="item tap" style={{ minHeight: 0 }} onClick={() => nav('player', { id: f.playerId })}>
                  <span class="grow">{short(save.players[f.playerId].name)} {f.up ? (f.form > 1 ? 'is red hot' : f.form > 0 ? 'is in form' : f.form === 0 ? 'is back to his usual self' : 'is coming around') : f.form < -1 ? 'is in a slump' : f.form < 0 ? 'is off form' : f.form === 0 ? 'is back to his usual self' : 'is a little less sharp'}</span>
                  {f.form !== 0 && <span class={`tag form ${f.form > 0 ? 'hot' : 'cold'}`}>{f.form > 0 ? '▲'.repeat(f.form) : '▼'.repeat(-f.form)} {FORM_NAME[f.form]}</span>}
                </div>
              ))}
            </div>
          </Panel>
        )}
        <Panel title="COACH XP">
          <div class="list">
            <div class="item" style={{ minHeight: 0 }}><span class="grow">{post.levelUp ? <span class="gold head">LEVEL UP! NOW LEVEL {post.levelUp}</span> : `Level ${coachLevel(save)} · ${rankName(coachLevel(save))}`}</span><span class="gold">+{Math.round(post.xp)} XP</span></div>
            {post.levelUp && <div class="item" style={{ minHeight: 0 }}><span class="grow">A new perk point is waiting on the Coach screen.</span></div>}
            {(post.playerLevelUps ?? []).filter(id => save.players[id] && (save.players[id] as { pts?: number }).pts).map(id => <div class="item tap" style={{ minHeight: 0 }} onClick={() => nav('player', { id })}><span class="grow gold">Level up: {save.players[id].name}</span><span class="tag gold">SPEND</span></div>)}
            {(post.playerCashed ?? []).map(id => save.players[id] && <div class="item" style={{ minHeight: 0 }}><span class="grow">{save.players[id].name} leveled up at his ceiling</span><span class="gold">◉ +1</span></div>)}
            {post.trophies.map(id => { const t = TROPHIES.find(x => x.id === id)!; return <div class="item" style={{ minHeight: 0 }}><span class="grow gold">♛ Trophy: {t.name}</span><span class="gold">◉ +{t.credits}</span></div>; })}
          </div>
        </Panel>
        <Panel title="BOX SCORE">
          <Tabs tabs={['Mine', 'Theirs'] as const} labels={{ Mine: (iAmHome ? home : away).abbr, Theirs: (iAmHome ? away : home).abbr }} value={tab} onChange={setTab} />
          <div style={{ height: '6px' }} />
          <Box lines={(tab === 'Mine') === iAmHome ? r.box.home : r.box.away} names={names} />
        </Panel>
      </div>
      <div class="footer"><Btn kind="primary big" class="grow" onClick={go}>Continue</Btn></div>
    </div>
  );
}
