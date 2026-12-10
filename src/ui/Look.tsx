// The club's look: which floor the home court has, and which kit the team wears where.
import { showPack } from '../state/support';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { COURTS, KITS, courtFor, courtStyle, kitChoice, prog } from '../core/org/progress';
import type { CourtStyle, KitSlot, KitStyle } from '../core/org/progress';
import type { Player, Save } from '../core/types';
import { TOP, VIEW_H, W, drawCrowd, drawHoop, drawPlayer, makeCourt, raftersSpan } from '../game/render';
import { sfx } from '../audio/sfx';
import { touch, useSave } from '../state/store';
import { Panel, Screen, Tabs, toast } from './kit';

const SLOTS: [KitSlot, string][] = [['home', 'HOME GAMES'], ['away', 'ROAD GAMES'], ['rival', 'RIVALRY GAMES']];

/** One court per style, built once: the big preview and the little floor samples both draw from it. */
function useCourts(save: Save, named: boolean): Map<string, HTMLCanvasElement> {
  const me = save.teams[save.userTeamId];
  return useMemo(() => {
    const m = new Map<string, HTMLCanvasElement>();
    const rafters = { years: me.titles, retired: (me.retired ?? []).map(r => r.num) };
    for (const c of COURTS) {
      const f = courtFor(save, me.id, c);
      if (!named) delete f.design.wordmark;
      m.set(c.id, makeCourt(me.colors.primary, me.colors.secondary, me.titles.length, f.wood, rafters, f.design));
    }
    return m;
  }, [named, me.id]);
}

function Preview({ save, court, kit }: { save: Save; court: HTMLCanvasElement; kit: { primary: string; secondary: string } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const me = save.teams[save.userTeamId];
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(court, 0, 0);
    g.translate(0, TOP);
    const span = raftersSpan(me.titles.length, (me.retired ?? []).length);
    drawCrowd(g, 0.3, 70, me.colors.primary, me.colors.secondary, span.left, span.right);
    drawHoop(g, 0, 0, 0, 0);
    const five = me.lineup.map(id => save.players[id]).filter((p): p is Player => !!p);
    const spots = [[120, 118], [62, 92], [180, 96], [92, 164], [152, 156]];
    five.forEach((p, i) => drawPlayer(g, { x: spots[i][0], y: spots[i][1], player: p, jersey: kit.primary, trim: kit.secondary, run: -1, face: 0, lift: 0, up: i % 2 === 0 }));
  }, [court, kit.primary, kit.secondary]);
  return <canvas ref={ref} width={W} height={VIEW_H} class="lookcanvas" />;
}

/** A slice of the floor at the corner of the paint and the arc, so the list shows what each one looks like. */
function FloorSample({ court }: { court: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(court, 142, 78 + TOP, 90, 50, 0, 0, 90, 50);
  }, [court]);
  return <canvas ref={ref} width={90} height={50} class="floorsample" />;
}

function KitChip({ k, team, on, locked, onPick }: { k: KitStyle | null; team: { primary: string; secondary: string }; on: boolean; locked: boolean; onPick: () => void }) {
  const c = k ? k.colors(team) : null;
  return (
    <div class={`kitchip tap ${on ? 'sel' : ''}`} style={{ opacity: locked ? 0.5 : 1 }} onClick={onPick}>
      {c ? <div class="jersey" style={{ width: '34px', height: '39px', background: c.primary, color: c.secondary, fontSize: '13px' }}><span>{locked ? '?' : '7'}</span></div>
        : <div class="kitsame">=</div>}
      <div class="kitname">{k ? k.name : 'As usual'}</div>
    </div>
  );
}

export function LookScreen(_p: { params: Record<string, any> }) {
  const save = useSave();
  const me = save.teams[save.userTeamId];
  const [tab, setTab] = useState<'Court' | 'Kits'>('Court');
  const named = prog(save).floorName !== false;
  const courts = useCourts(save, named);
  const current = courtStyle(save);
  const choice = kitChoice(save);
  // what the preview shows: the floor and kit last looked at (locked ones too, so you can see what you are working toward)
  const [look, setLook] = useState<{ court: CourtStyle; kit: string; slot: KitSlot }>({ court: current, kit: choice.home, slot: 'home' });
  const kitOf = (id: string | null) => KITS.find(k => k.id === id) ?? null;
  const shownKit = (kitOf(look.kit) ?? KITS[0]).colors(me.colors);

  const pickCourt = (c: CourtStyle) => {
    setLook(l => ({ ...l, court: c }));
    if (!c.ok(save)) { toast(`Locked. ${c.how}`); return; }
    touch(s => { prog(s).court = c.id; }); sfx.select();
  };
  const pickKit = (slot: KitSlot, k: KitStyle | null) => {
    const usual = slot === 'rival' ? choice.home : choice[slot];
    setLook(l => ({ ...l, kit: k?.id ?? usual, slot }));
    if (k && !k.ok(save)) { toast(`Locked. ${k.how}`); return; }
    touch(s => { const p = prog(s); p.kits = { ...kitChoice(s), [slot]: k ? k.id : null } as typeof p.kits; }); sfx.select();
  };

  return (
    <Screen title="Look" section="club">
      <Panel team>
        <Preview save={save} court={courts.get(look.court.id)!} kit={shownKit} />
        <div class="row between" style={{ marginTop: '4px' }}>
          <span>{look.court.name}{look.court.ok(save) ? '' : ' (locked)'}</span>
          <span class="dim">{(kitOf(look.kit) ?? KITS[0]).name} kit</span>
        </div>
      </Panel>
      <Tabs tabs={['Court', 'Kits'] as const} value={tab} onChange={setTab} />
      {tab === 'Court' && (
        <>
          <Panel title="HOME FLOOR">
            <div class="list">
              {COURTS.filter(c => c.how !== 'Support Pack.' || showPack()).map(c => {
                const ok = c.ok(save), on = current.id === c.id;
                return (
                  <div class={`item tap ${look.court.id === c.id ? 'sel' : ''}`} style={{ opacity: ok ? 1 : 0.6 }} onClick={() => pickCourt(c)}>
                    <FloorSample court={courts.get(c.id)!} />
                    <div class="grow"><div>{c.name}</div>{!ok && <div class="dim" style={{ fontSize: '16px' }}>{c.how}</div>}</div>
                    {on ? <span class="tag good">IN USE</span> : ok ? <span class="tag">USE</span> : <span class="tag">LOCKED</span>}
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="CLUB NAME ON THE FLOOR">
            <Tabs tabs={['On', 'Off'] as const} value={named ? 'On' : 'Off'} onChange={v => touch(s => { prog(s).floorName = v === 'On'; })} />
          </Panel>
        </>
      )}
      {tab === 'Kits' && SLOTS.map(([slot, title]) => {
        // the kit actually worn: a choice that has since locked falls back to home (or to the usual one for the rival)
        const sel = kitOf(choice[slot])?.ok(save) ? choice[slot] : slot === 'rival' ? null : 'home';
        return (
          <Panel title={title}>
            <div class="kitrow">
              {slot === 'rival' && <KitChip k={null} team={me.colors} on={sel === null} locked={false} onPick={() => pickKit(slot, null)} />}
              {KITS.filter(k => k.how !== 'Support Pack.' || showPack()).map(k => <KitChip k={k} team={me.colors} on={sel === k.id} locked={!k.ok(save)} onPick={() => pickKit(slot, k)} />)}
            </div>
          </Panel>
        );
      })}
    </Screen>
  );
}
