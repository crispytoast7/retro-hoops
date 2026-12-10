import { TAP } from '../state/device';
import { Credits } from './fx';
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import { choresList, doChores } from '../core/org/chores';
import { FACILITY_COST, FACILITY_INFO, repairCost, repairFacility, upgradeFacility } from '../core/org/economy';
import type { FacilityKey, Save } from '../core/types';
import { FACILITY_KEYS } from '../core/types';
import { touch, useSave } from '../state/store';
import { Btn, Screen, toast } from './kit';
import { ClubView } from './ClubView';
import { Tour, myRooms } from './Tour';
import { DECORS, decorOf, decorOwned, pickDecor } from '../core/org/progress';

const SEEN_KEY = 'retro-hoops-facility-levels';

/** Levels last time this screen was open, per team, to celebrate upgrades that finished since. */
function freshUpgrades(teamId: number, levels: Record<FacilityKey, number>): FacilityKey[] {
  let up: FacilityKey[] = [];
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, Record<string, number>>;
    const before = all[teamId];
    if (before) up = FACILITY_KEYS.filter(k => levels[k] > (before[k] ?? levels[k]));
    all[teamId] = levels;
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch { /* storage unavailable: no celebration, no harm */ }
  return up;
}

export function FacilitiesScreen(_p: { params: Record<string, any> }) {
  const save = useSave();
  const me = save.teams[save.userTeamId];
  const panels = useRef<Partial<Record<FacilityKey, HTMLDivElement | null>>>({});
  const [lit] = useState<FacilityKey | null>(null);
  const [fresh] = useState<FacilityKey[]>(() => freshUpgrades(me.id, Object.fromEntries(FACILITY_KEYS.map(k => [k, me.facilities[k].level])) as Record<FacilityKey, number>));
  useEffect(() => { if (fresh.length) sfx.fanfare(); }, []);

  const run = (fn: () => string | null, ok: string, coin = false) => {
    let err: string | null = null;
    touch(() => { err = fn(); });
    if (err) toast(err); else { toast(ok, true); if (coin) sfx.coin(); }
  };
  const [tour, setTour] = useState<FacilityKey | null>(null);
  const pick = (k: FacilityKey) => { setTour(k); sfx.click(); };
  const repair = choresList(save).find(c => c.id === 'repair');
  const maintainAll = () => {
    let done: string[] = [];
    touch(s => { done = doChores(s, 'repair'); });
    if (done.length) { sfx.coin(); toast(done.length === 1 ? `${done[0]}.` : `${done.length} facilities maintained.`, true); }
    else toast(`Needs ${repair?.cost ?? 0} credits.`);
  };

  return (
    <Screen title="Facilities" section="club" right={<Credits value={save.credits} team={save.teams[save.userTeamId].colors.primary} />}>
      <div class="clubview-wrap">
        <ClubView save={save} onPick={pick} />
        <div class="dim clubview-hint">{TAP} a building to go inside. Every upgrade shows up here.</div>
      </div>
      {repair && (
        <div class="panel fac-maint">
          <div class="head gold">MAINTENANCE DUE</div>
          <div class="dim" style={{ fontSize: '17px' }}>{repair.text}. Run-down buildings work a level lower.</div>
          <Btn kind="primary" class="block" disabled={save.credits < 1} onClick={maintainAll}>Maintain all · ◉ {repair.cost}</Btn>
        </div>
      )}
      {FACILITY_KEYS.map(k => <div ref={el => { panels.current[k] = el; }}><FacCard save={save} k={k} lit={lit === k} fresh={fresh.includes(k)} run={run} /></div>)}
      {tour && <Tour rooms={myRooms(save)} start={tour} onClose={() => setTour(null)}>{k => <><FacCard save={save} k={k} run={run} /><DecorPicker save={save} k={k} /></>}</Tour>}
    </Screen>
  );
}

type Run = (fn: () => string | null, ok: string, coin?: boolean) => void;

/** One building: what it does now, what the next level brings, and the buttons to get there. */
function FacCard({ save, k, run, lit, fresh }: { save: Save; k: FacilityKey; run: Run; lit?: boolean; fresh?: boolean }) {
  const me = save.teams[save.userTeamId];
  const f = me.facilities[k];
  const info = FACILITY_INFO[k];
  const next = f.level + 1;
  const rc = repairCost(f);
  const cost = FACILITY_COST[next];
  return (
          <div class={`panel team fac ${lit ? 'lit' : ''}`}>
            <div class="row between">
              <h3 style={{ margin: 0 }}>{info.name.toUpperCase()}</h3>
              <div class="fac-pips">
                {[1, 2, 3, 4, 5].map(i => <span class={i <= f.level ? 'on' : f.pending === i ? 'soon' : ''} />)}
              </div>
            </div>
            {fresh && <div class="fac-fresh">UPGRADED! NOW LEVEL {f.level}</div>}
            <div class="fac-now"><span class="gold">Now:</span> {info.perks[f.level - 1]}</div>
            {f.level < 5 && !f.pending && <div class="dim fac-next">Level {next}: {info.perks[next - 1]}</div>}
            {f.pending && <div class="gold fac-next">Building level {f.pending}: ready next week</div>}
            {f.condition < 80 && (
              <div class={`fac-cond ${f.condition < 50 ? 'bad' : f.condition < 75 ? 'gold' : 'dim'}`}>
                Condition {Math.round(f.condition)}%{f.condition < 50 ? ': run down, working a level lower' : ''}
              </div>
            )}
            <div class="row" style={{ marginTop: '8px' }}>
              {!f.pending && f.level < 5 && (
                <Btn class="grow" kind={save.credits >= cost ? 'primary' : ''} disabled={save.credits < cost} onClick={() => run(() => upgradeFacility(save, k), `${info.name} upgrade under way.`, true)}>
                  {save.credits >= cost ? `Upgrade to level ${next} · ◉ ${cost}` : `Level ${next} needs ◉ ${cost}`}
                </Btn>
              )}
              {f.level >= 5 && !f.pending && <div class="grow dim">Top level.</div>}
              {/* a building in good shape needs nothing: the button shows once it is wearing down */}
              {rc > 0 && f.condition < 80 && (
                <Btn class={f.pending || f.level >= 5 ? 'grow' : ''} disabled={save.credits < rc} onClick={() => run(() => repairFacility(save, k), `${info.name} maintained.`)}>
                  Maintain ◉ {rc}
                </Btn>
              )}
            </div>
          </div>
  );
}

/** How the room is painted. A new style is bought once, then free for every building. */
function DecorPicker({ save, k }: { save: Save; k: FacilityKey }) {
  const cur = decorOf(save, k);
  const choose = (id: string) => {
    if (id === cur) return;
    const d = DECORS.find(x => x.id === id)!;
    const owned = decorOwned(save, id);
    let err: string | null = null;
    touch(s => { err = pickDecor(s, k, id); });
    if (err) { toast(err); return; }
    if (!owned) { sfx.coin(); toast(`${d.name} bought. Use it on any building.`, true); } else sfx.select();
  };
  return (
    <div class="panel">
      <div class="head">STYLE</div>
      <div class="decor-row">
        {DECORS.map(d => {
          const owned = decorOwned(save, d.id);
          return (
            <button class={`decor-chip ${cur === d.id ? 'sel' : ''}`} onClick={() => choose(d.id)}>
              <span class={`decor-sw sw-${d.id}`} />
              <span class="decor-name">{d.name}</span>
              <span class="decor-cost">{owned ? (cur === d.id ? 'IN USE' : 'OWNED') : `◉ ${d.cost}`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
