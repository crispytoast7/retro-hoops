// The club's look: which floor the home court has, and which kit the team wears where.
import { showPack } from '../state/support';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { COURTS, FLOOR_COST, KITS, LOGOS, PATTERNS, WOODS, courtFor, courtStyle, customCourt, kitChoice, layFloor, logoChoice, logoOwned, patternOf, patternOk, pickLogo, prog, woodOk } from '../core/org/progress';
import type { CourtStyle, KitSlot, KitStyle, PatternId } from '../core/org/progress';
import type { Player, Save } from '../core/types';
import { TOP, VIEW_H, W, drawCrowd, drawHoop, drawLogo, drawPlayer, makeCourt, raftersSpan } from '../game/render';
import { sfx } from '../audio/sfx';
import { drawText } from '../game/font';
import { touch, useSave } from '../state/store';
import { Btn, Panel, Screen, Tabs, toast } from './kit';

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

/** One floor, built for the preview: any style (yours, or one you are trying), with a logo in the middle. */
function buildCourt(save: Save, c: CourtStyle, logo: string, named: boolean): HTMLCanvasElement {
  const me = save.teams[save.userTeamId];
  const f = courtFor(save, me.id, c);
  if (!named) delete f.design.wordmark;
  if (logo === 'letters') delete f.design.logo; else f.design.logo = logo;
  return makeCourt(me.colors.primary, me.colors.secondary, me.titles.length, f.wood, { years: me.titles, retired: (me.retired ?? []).map(r => r.num) }, f.design);
}

/** A logo on a little disc in the club's color. */
function LogoChip({ id, name, team, abbr, on, note, locked, onPick }: { id: string; name: string; team: { primary: string; secondary: string }; abbr: string; on: boolean; note: string; locked: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, 26, 22);
    g.fillStyle = team.primary;
    for (let y = 0; y < 22; y++) { const half = Math.floor(Math.sqrt(Math.max(0, 11 * 11 - (y - 11) * (y - 11))) * 1.18); g.fillRect(13 - half, y, half * 2, 1); }
    if (id === 'letters') drawText(g, abbr, 13, 8, team.secondary, { align: 'center', outline: '#0e0c18' });
    else drawLogo(g, id, 13, 19, team.secondary, team.primary);
  }, [id, team.primary, team.secondary]);
  return (
    <div class={`kitchip tap ${on ? 'sel' : ''}`} style={{ opacity: locked ? 0.5 : 1 }} onClick={onPick}>
      <canvas ref={ref} width={26} height={22} class="logochip" />
      <div class="kitname">{name}</div>
      <div class="kitnote">{note}</div>
    </div>
  );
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
  // what the preview shows: the floor, logo and kit last looked at (locked ones too, so you can see what you are working toward)
  const [look, setLook] = useState<{ court: CourtStyle; kit: string; slot: KitSlot; logo: string }>({ court: current, kit: choice.home, slot: 'home', logo: logoChoice(save) });
  const p = prog(save);
  const [mix, setMix] = useState<{ wood: string; pattern: PatternId }>(p.floor ?? { wood: WOODS.find(w => w.id === current.id) ? current.id : 'classic', pattern: patternOf(current) });
  const shownCourt = useMemo(() => buildCourt(save, look.court, look.logo, named), [look.court, look.logo, named]);
  const tryMix = (m: { wood: string; pattern: PatternId }) => { setMix(m); setLook(l => ({ ...l, court: customCourt(m.wood, m.pattern) })); sfx.click(); };
  const mixOn = p.court === 'custom' && p.floor?.wood === mix.wood && p.floor.pattern === mix.pattern;
  const mixDirty = !p.floor || p.floor.wood !== mix.wood || p.floor.pattern !== mix.pattern;
  const mixOk = woodOk(save, mix.wood) && patternOk(save, mix.pattern);
  const pat = PATTERNS.find(x => x.id === mix.pattern)!;
  const lay = () => {
    let err: string | null = null;
    touch(s => { err = layFloor(s, mix.wood, mix.pattern); });
    if (err) { toast(err); return; }
    sfx.coin(); toast('The new floor is down.', true);
  };
  const tryLogo = (id: string) => {
    const l = LOGOS.find(x => x.id === id)!;
    setLook(v => ({ ...v, logo: id }));
    if (!logoOwned(save, id) && !l.ok(save)) { toast(`Locked. ${l.how ?? ''}`); return; }
    if (!logoOwned(save, id) && save.credits < l.cost) { toast(`Needs ${l.cost} credits. Showing it for now.`); return; }
    const bought = !logoOwned(save, id);
    let err: string | null = null;
    touch(s => { err = pickLogo(s, id); });
    if (err) { toast(err); return; }
    if (bought) { sfx.coin(); toast(`${l.name} bought and painted on.`, true); } else sfx.select();
  };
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
        <Preview save={save} court={shownCourt} kit={shownKit} />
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
              {p.floor && (() => {
                const mine = customCourt(p.floor.wood, p.floor.pattern), on = current.id === 'custom';
                return (
                  <div class={`item tap ${look.court.id === 'custom' && !mixDirty ? 'sel' : ''}`} onClick={() => { setLook(l => ({ ...l, court: mine })); setMix(p.floor!); if (!on) { touch(s => { prog(s).court = 'custom'; }); sfx.select(); } }}>
                    <FloorSample court={buildCourt(save, mine, look.logo, named)} />
                    <div class="grow"><div>Your floor</div><div class="dim" style={{ fontSize: '16px' }}>{mine.name}</div></div>
                    {on ? <span class="tag good">IN USE</span> : <span class="tag">USE</span>}
                  </div>
                );
              })()}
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
          <Panel title="YOUR OWN FLOOR">
            <div class="dim" style={{ fontSize: '16px' }}>Any wood you have earned, with any pattern you have earned.</div>
            {pat.wood && (
              <>
                <div class="head dim" style={{ marginTop: '6px' }}>WOOD</div>
                <div class="woodrow">
                  {WOODS.filter(w => !['royal', 'ice', 'sunset'].includes(w.id) || showPack()).map(w => {
                    const c = COURTS.find(x => x.id === w.id)!, ok = woodOk(save, w.id);
                    return <button class={`woodchip ${mix.wood === w.id ? 'sel' : ''}`} style={{ opacity: ok ? 1 : 0.45 }} title={ok ? w.name : `Locked. ${c.how}`} onClick={() => { tryMix({ ...mix, wood: w.id }); if (!ok) toast(`${w.name} is locked. ${c.how}`); }}>
                      <span style={{ background: `repeating-linear-gradient(90deg, ${c.wood} 0 6px, ${c.wood2} 6px 11px, ${c.grain} 11px 12px)` }} />{w.name}
                    </button>;
                  })}
                </div>
              </>
            )}
            <div class="head dim" style={{ marginTop: '6px' }}>PATTERN</div>
            <div class="woodrow">
              {PATTERNS.map(x => {
                const ok = patternOk(save, x.id);
                return <button class={`woodchip ${mix.pattern === x.id ? 'sel' : ''}`} style={{ opacity: ok ? 1 : 0.45 }} onClick={() => { tryMix({ ...mix, pattern: x.id }); if (!ok) toast(`${x.name} is locked. Earn a floor that has it.`); }}>{x.name}</button>;
              })}
            </div>
            <Btn kind={mixOk && !mixOn && save.credits >= FLOOR_COST ? 'primary' : ''} class="block" disabled={!mixOk || mixOn || save.credits < FLOOR_COST} onClick={lay}>
              {mixOn ? 'This is your floor' : !mixOk ? 'Locked' : `Lay this floor · ◉ ${FLOOR_COST}`}
            </Btn>
          </Panel>
          <Panel title="CENTER COURT">
            <div class="kitrow">
              {LOGOS.map(l => {
                const owned = logoOwned(save, l.id), on = logoChoice(save) === l.id;
                return <LogoChip id={l.id} name={l.name} team={me.colors} abbr={me.abbr} on={on} locked={!owned && !l.ok(save)} note={on ? 'IN USE' : owned ? 'OWNED' : l.ok(save) ? `◉ ${l.cost}` : 'LOCKED'} onPick={() => tryLogo(l.id)} />;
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
