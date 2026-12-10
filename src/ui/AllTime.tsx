// All-time rankings: the greatest players in the league's history, and the career leaders.
import { useMemo } from 'preact/hooks';
import { allTime, careerLeaders } from '../core/alltime';
import type { Great, LeaderStat } from '../core/alltime';
import type { Save } from '../core/types';
import { Panel, Sprite } from './kit';
import { nav } from './router';

const LEADERS: [LeaderStat, string][] = [['pts', 'POINTS'], ['reb', 'REBOUNDS'], ['ast', 'ASSISTS'], ['titles', 'TITLES'], ['mvps', 'MVPS']];
const n = (v: number) => v.toLocaleString('en-US');

/** "3x MVP · 2 titles · 21,400 pts" */
export function greatLine(g: Great): string {
  const bits: string[] = [];
  if (g.mvps) bits.push(`${g.mvps > 1 ? `${g.mvps}x ` : ''}MVP`);
  if (g.titles) bits.push(`${g.titles} title${g.titles > 1 ? 's' : ''}`);
  bits.push(`${n(g.career.pts)} pts`);
  return bits.join(' · ');
}

export function AllTimePanels({ save }: { save: Save }) {
  const greats = useMemo(() => allTime(save, 25), [save.year, save.week]);
  const leaders = useMemo(() => LEADERS.map(([k, label]) => ({ label, k, rows: careerLeaders(save, k, 5) })), [save.year, save.week]);
  // anyone who ever played for you
  const mine = (g: Great) => g.withYou > 0;
  if (!greats.length) return <Panel title="GREATEST EVER"><div class="dim">The all-time list starts after two seasons.</div></Panel>;
  return (
    <>
      <Panel title="GREATEST EVER">
        <div class="list greats">
          {greats.map((g, i) => {
            const p = save.players[g.id];
            return (
              <div class={`item tap ${i < 3 ? `medal m${i + 1}` : ''} ${mine(g) ? 'mine' : ''}`} style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }} onClick={() => nav('player', { id: g.id })}>
                <span class="grank">{i + 1}</span>
                {p && <Sprite player={p} team={save.teams[g.teamId]} scale={i < 3 ? 2 : 1} />}
                <div class="grow" style={{ minWidth: 0 }}>
                  <div class="row" style={{ gap: '6px' }}><b class="nowrap">{g.name}</b><span class="tag pos">{g.pos}</span>{g.active && <span class="tag good">ACTIVE</span>}{mine(g) && <span class="tag yours">YOURS</span>}</div>
                  <div class="dim gline">{greatLine(g)} · {save.teams[g.teamId]?.abbr}</div>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
      <Panel title="CAREER LEADERS">
        {leaders.map(({ label, k, rows }) => rows.length > 0 && (
          <div class="leaders">
            <div class="head dim">{label}</div>
            {rows.map(({ g, v }, i) => (
              <div class={`lrow tap ${mine(g) ? 'mine' : ''}`} onClick={() => nav('player', { id: g.id })}>
                <span class="dim">{i + 1}.</span><span class="grow nowrap">{g.name}{g.active ? ' *' : ''}</span><b class={i === 0 ? 'gold' : ''}>{k === 'pts' || k === 'reb' || k === 'ast' ? n(v) : v}</b>
              </div>
            ))}
          </div>
        ))}
        <div class="dim" style={{ fontSize: '16px', marginTop: '6px' }}>* still playing</div>
      </Panel>
    </>
  );
}
