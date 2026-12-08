// A big moment: the game stops and hands you a decision with real stakes.
import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import { MomentResult, pendingMoment, resolveMoment } from '../core/org/moments';
import { ovr } from '../core/ratings';
import type { Save } from '../core/types';
import { act, touch } from '../state/store';
import { Btn, Sprite, Stars } from './kit';
import { RoleTag, TradeCard } from './TradeCard';
import { contractText } from './OffseasonParts';
import type { Player } from '../core/types';

/** Who a moment is about, so nobody has to guess: his picture, position, stars, role, scoring and contract.
 *  Tap the name for his page (the moment waits). */
export function PlayerWho({ save, p }: { save: Save; p: Player }) {
  const t = p.teamId !== null ? save.teams[p.teamId] : null;
  const mine = p.teamId === save.userTeamId;
  const ppg = p.season.gp ? Math.round((p.season.pts / p.season.gp) * 10) / 10 : null;
  return (
    <div class="row moment-who">
      <Sprite player={p} team={t} scale={3} />
      <div class="grow">
        <div class="tap" style={{ textDecoration: 'underline dotted' }} onClick={() => nav('player', { id: p.id })}>{p.name}</div>
        <div class="row dim" style={{ gap: '6px', flexWrap: 'wrap' }}><span class="tag pos">{p.pos}</span><Stars v={ovr(p)} /><span>Age {p.age}</span>{mine && <RoleTag save={save} p={p} />}</div>
        <div class="dim" style={{ fontSize: '16px' }}>{mine ? 'Yours' : t ? `${t.city} ${t.name}` : 'Free agent'}{ppg !== null ? ` · ${ppg} ppg` : ''} · {contractText(p)}</div>
      </div>
    </div>
  );
}
import { nav } from './router';
import { holdTips } from './Tips';

export function BigMomentHost({ save }: { save: Save }) {
  const m = pendingMoment(save);
  const [res, setRes] = useState<MomentResult | null>(null);
  useEffect(() => { if (m) { holdTips(true); sfx.whistle(); } }, [m?.title]);
  if (!m && !res) return null;
  const me = save.teams[save.userTeamId];
  const p = m?.playerId !== undefined ? save.players[m.playerId] : undefined;
  if (res) {
    return (
      <div class="moment-bg">
        <div class="moment" style={{ '--c1': me.colors.primary, '--c2': me.colors.secondary } as any}>
          <div class={`moment-result ${res.good ? 'good' : 'bad'}`}>{res.text}</div>
          <Btn kind="primary big" onClick={() => { holdTips(false); const go = res.goTo; setRes(null); touch(); if (go) nav(go.route, go.params); }}>{res.goTo ? 'Go there' : 'OK'}</Btn>
          {res.goTo && <Btn onClick={() => { holdTips(false); setRes(null); touch(); }}>Later</Btn>}
        </div>
      </div>
    );
  }
  return (
    <div class="moment-bg">
      <div class="moment" style={{ '--c1': me.colors.primary, '--c2': me.colors.secondary } as any}>
        <div class="moment-band"><span>★ BIG MOMENT ★</span><span>{m!.tag}</span></div>
        <h2 class="moment-title">{m!.title}</h2>
        {p && <PlayerWho save={save} p={p} />}
        <div class="moment-text">{m!.text}</div>
        <div class="col" style={{ gap: '6px' }}>
          {m!.kind === 'deadline' && m!.data?.offers?.map((o, i) => (
            <div class="panel col" style={{ gap: '6px' }}>
              <div class="head gold">FROM THE {save.teams[o.aId].name.toUpperCase()}</div>
              <TradeCard save={save} sides={{ give: o.bGives, get: o.aGives }} />
              <Btn kind="primary" silent onClick={() => { const r = act(s => resolveMoment(s, i)); if (r) { if (r.good) sfx.fanfare(); else sfx.select(); setRes(r); } }}>Take this deal</Btn>
            </div>
          ))}
          {m!.choices.map((c, i) => m!.kind === 'deadline' && i < (m!.data?.offers?.length ?? 0) ? null : (
            <Btn class="opt" disabled={!!c.disabled} silent onClick={() => { const r = act((s, rng) => resolveMoment(s, i, rng)); if (r) { if (r.good) sfx.fanfare(); else sfx.select(); setRes(r); } }}>
              <span>{c.label}</span><span class="fx">{c.disabled ?? c.effect}</span>
            </Btn>
          ))}
        </div>
      </div>
    </div>
  );
}
