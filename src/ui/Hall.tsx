// The Hall of Coaches: every career finished on this device, best first.
import { loadHall } from '../state/hall';
import { Panel, Screen } from './kit';
import { reset } from './router';

export function HallScreen(_p: { params: Record<string, any> }) {
  const hall = loadHall();
  return (
    <Screen title="Hall of Coaches" onBack={() => reset('title')}>
      <Panel><div class="dim">Every career you have finished on this device: retired, or replaced by a new game.</div></Panel>
      {hall.length === 0 && <Panel><div class="dim">Nobody here yet. Finish a career and it goes up on the wall.</div></Panel>}
      {hall.map(h => (
        <Panel>
          <div class="row between"><span class="head">COACH {h.name.toUpperCase()}</span><span class="tag gold">{h.tier.toUpperCase()}</span></div>
          <div style={{ marginTop: '6px' }}>{h.seasons} season{h.seasons === 1 ? '' : 's'} · {h.w}-{h.l}{h.titles ? <span class="gold"> · {h.titles} title{h.titles === 1 ? '' : 's'}</span> : ''}{h.fired ? ` · fired ${h.fired === 1 ? 'once' : `${h.fired} times`}` : ''}</div>
          <div class="dim">{h.clubs.join(', ')}</div>
        </Panel>
      ))}
    </Screen>
  );
}
