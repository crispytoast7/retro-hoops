// "Retire his number?": one card per club great whose number could go up. Shown at the summer's Retirements
// step and, for older greats, from the team page. A yes costs the ceremony and brings on the confetti.
import { useState } from 'preact/hooks';
import { groupAwards } from '../core/awards';
import { JERSEY_COST, honorJersey, jerseyCandidate, jerseyChoices, passJersey } from '../core/org/jerseys';
import type { Player, Save } from '../core/types';
import { sfx } from '../audio/sfx';
import { act } from '../state/store';
import { Confetti } from './fx';
import { Btn, Jersey, Panel, Stars, toast } from './kit';
import { NameLink } from './OffseasonParts';

export function JerseyAsk({ save, only }: { save: Save; only?: (p: Player) => boolean }) {
  const [cheer, setCheer] = useState(0);
  const [done, setDone] = useState<Player | null>(null);
  const me = save.teams[save.userTeamId];
  const list = jerseyChoices(save).filter(p => !only || only(p));
  return (
    <>
      {cheer > 0 && <Confetti key={cheer} n={70} />}
      {done && !save.offseason && (
        <Panel team title="TO THE RAFTERS">
          <div class="ceremony">
            <Jersey num={done.num} team={me} size={56} />
            <div><div>{done.name}</div><div class="dim" style={{ fontSize: '18px' }}>His #{done.num} goes up in the rafters, and nobody here wears it again.</div></div>
          </div>
        </Panel>
      )}
      {list.map(p => {
        const c = jerseyCandidate(p, me.id, save.hallOfFame.some(h => h.playerId === p.id));
        const peak = Math.max(0, ...p.seasons.filter(s => s.teamId === me.id).map(s => s.ovr));
        const won = groupAwards(p.awards.filter(a => { const m = /\(Y(\d+)\)$/.exec(a); return !!m && p.seasons.some(s => s.year === Number(m[1]) && s.teamId === me.id); }));
        const fresh = (p.seasons.at(-1)?.year ?? 0) >= save.year - 1;
        const broke = save.credits < JERSEY_COST;
        return (
          <Panel team title="RETIRE HIS NUMBER?">
            <div class="ceremony">
              <Jersey num={p.num} team={me} size={56} />
              <div>
                <div><NameLink id={p.id} name={p.name} /> <span class="dim">{fresh ? 'is retiring.' : 'retired a while ago.'}</span></div>
                <div class="dim" style={{ fontSize: '18px' }}>{c?.seasons ?? 0} seasons with the {me.name}, at his best <Stars v={peak} />{won.length ? `, ${won.map(g => (g.count > 1 ? `${g.name} ×${g.count}` : g.name)).join(', ')} here` : ''}.</div>
                <div class={c?.deserved ? 'gold' : 'dim'} style={{ fontSize: '18px' }}>{c?.deserved ? 'The fans expect it: he is one of the club\'s greats.' : 'A good servant. Your call.'}</div>
              </div>
            </div>
            <div class="dim" style={{ fontSize: '17px', margin: '6px 0' }}>The ceremony costs {JERSEY_COST} credits. Fans +3, and the locker room loves it.</div>
            <div class="row">
              <Btn kind="primary" class="grow" disabled={broke} onClick={() => { const err = act(s => honorJersey(s, p.id)); if (err) toast(err); else { sfx.fanfare(); setCheer(cheer + 1); setDone(p); } }}>{broke ? `Need ◉ ${JERSEY_COST}` : `Retire #${p.num} (◉ ${JERSEY_COST})`}</Btn>
              <Btn onClick={() => act(s => passJersey(s, p.id))}>Not this time</Btn>
            </div>
          </Panel>
        );
      })}
    </>
  );
}
