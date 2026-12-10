// The end of an era: when one of the ten greatest players ever retires, the summer opens with a tribute.
import { greatOf } from '../core/alltime';
import type { Save } from '../core/types';
import { Confetti } from './fx';
import { Jersey, Sprite, fullName } from './kit';
import { nav } from './router';

const n = (v: number) => v.toLocaleString('en-US');

export function Farewells({ save }: { save: Save }) {
  const list = (save.offseason?.farewells ?? []).map(f => ({ ...f, p: save.players[f.id] })).filter(f => f.p);
  if (!list.length) return null;
  return (
    <>
      <Confetti n={80} />
      {list.map(({ p, rank }) => {
        const g = greatOf(save, p);
        const club = save.teams[g.teamId];
        const hung = save.teams.filter(t => (t.retired ?? []).some(r => r.playerId === p.id));
        const reb = g.career.orb + g.career.drb, gp = Math.max(1, g.career.gp);
        const cups = [
          ...Array(Math.min(g.titles, 8)).fill(['♛', 'TITLE']),
          ...Array(Math.min(g.mvps, 6)).fill(['★', 'MVP']),
          ...Array(Math.min(g.fmvps, 6)).fill(['◆', 'FINALS MVP']),
        ] as [string, string][];
        return (
          <div class="farewell" onClick={() => nav('player', { id: p.id })}>
            <div class="fw-kicker">END OF AN ERA</div>
            <div class="fw-rank">#{rank}<span>ALL TIME</span></div>
            <div class="fw-hero">
              <Sprite player={p} team={club} scale={4} />
              {hung[0] && <Jersey num={hung[0].retired!.find(r => r.playerId === p.id)!.num} team={hung[0]} size={56} />}
            </div>
            <div class="fw-name">{p.name.toUpperCase()}</div>
            <div class="dim">{p.pos} · {g.seasons} seasons · {fullName(club)}</div>
            <div class="fw-stats">
              <div><b>{n(g.career.pts)}</b><span>POINTS</span></div>
              <div><b>{n(reb)}</b><span>REBOUNDS</span></div>
              <div><b>{n(g.career.ast)}</b><span>ASSISTS</span></div>
              <div><b>{(g.career.pts / gp).toFixed(1)}</b><span>PER GAME</span></div>
            </div>
            {cups.length > 0 && <div class="fw-cups">{cups.map(([c, t]) => <span class={`fw-cup ${t === 'TITLE' ? 'gold' : t === 'MVP' ? 'mvp' : 'fmvp'}`} title={t}>{c}</span>)}</div>}
            <div class="fw-line">
              {g.titles ? `${g.titles} title${g.titles > 1 ? 's' : ''}` : 'No title, all the greatness'}{g.mvps ? ` · ${g.mvps}x MVP` : ''}{g.fmvps ? ` · ${g.fmvps}x Finals MVP` : ''}{g.allLeague ? ` · ${g.allLeague}x All-League` : ''}
            </div>
            {g.withYou > 0 && <div class="gold fw-small">{g.withYou} season{g.withYou > 1 ? 's' : ''} with your {save.teams[save.userTeamId].name}.</div>}
            {hung.length > 0 && <div class="dim fw-small">His number hangs in the rafters of the {hung.map(t => t.name).join(' and the ')}.</div>}
            <div class="dim fw-small">A Hall of Famer. There will not be another one like him.</div>
          </div>
        );
      })}
    </>
  );
}

/** A summer without a farewell remembers one great from the past: one a summer, each of them once. */
export function Tribute({ save }: { save: Save }) {
  const t = save.offseason?.tribute;
  const p = t ? save.players[t.id] : null;
  if (!t || !p) return null;
  const g = greatOf(save, p);
  const club = save.teams[g.teamId];
  const hof = save.hallOfFame.find(h => h.playerId === p.id);
  const reb = g.career.orb + g.career.drb;
  return (
    <div class="farewell tribute" onClick={() => nav('player', { id: p.id })}>
      <div class="fw-kicker">LEGENDS NIGHT</div>
      <div class="fw-rank">#{t.rank}<span>ALL TIME</span></div>
      <div class="fw-hero"><Sprite player={p} team={club} scale={3} /></div>
      <div class="fw-name">{p.name.toUpperCase()}</div>
      <div class="dim">{p.pos} · {g.seasons} seasons · {fullName(club)}{hof ? ` · retired in season ${hof.yearRetired}` : ''}</div>
      <div class="fw-stats">
        <div><b>{n(g.career.pts)}</b><span>POINTS</span></div>
        <div><b>{n(reb)}</b><span>REBOUNDS</span></div>
        <div><b>{n(g.career.ast)}</b><span>ASSISTS</span></div>
        <div><b>{g.titles}</b><span>TITLES</span></div>
      </div>
      <div class="fw-line">{[g.mvps && `${g.mvps}x MVP`, g.fmvps && `${g.fmvps}x Finals MVP`, g.allLeague && `${g.allLeague}x All-League`].filter(Boolean).join(' · ') || 'One of the greats'}</div>
      {g.withYou > 0 && <div class="gold fw-small">{g.withYou} season{g.withYou > 1 ? 's' : ''} with your {save.teams[save.userTeamId].name}.</div>}
      <div class="dim fw-small">Every summer, the league remembers one of its greatest.</div>
    </div>
  );
}
