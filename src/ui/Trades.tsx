import { TAP } from '../state/device';
import { useMemo, useRef, useState } from 'preact/hooks';
import { MIN_SALARY, ROSTER_MAX, SALARY_CAP } from '../core/constants';
import { instantSigning } from '../core/gm/freeAgency';
import { askingPrice, askingPricePick, dealMeter, evaluateTrade, executeTrade, shopPick, shopPlayer, suggestSweetener, tradeMatch, validateTrade } from '../core/gm/trade';
import type { TradeMatch, TradeOffer, TradeSide } from '../core/gm/trade';
import { askingContract, pickValue, playerValue, teamNeeds } from '../core/gm/value';
import { pushNews, teamName } from '../core/org/economy';
import { capSpace, capStatus, maxOffer, payroll } from '../core/org/finance';
import { noteTrade } from '../core/org/progress';
import { signPlayer } from '../core/org/roster';
import { ovr } from '../core/ratings';
import { cal } from '../core/season/calendar';
import type { DraftPick, Player, Save, Team } from '../core/types';
import { POSITIONS } from '../core/types';
import { sfx } from '../audio/sfx';
import { act, useSave } from '../state/store';
import { Btn, Modal, Panel, Screen, Stars, Tabs, confirmDialog, fullName, money, recordStr, short, toast } from './kit';
import { BestFive, CeilTag, RoleTag } from './TradeCard';
import { stillGrowing } from '../core/org/economy';
import { CapTag, FreeAgentList, PickTag, PlayerLine, PosFilter, STATUS_CLASS, STRATEGY_HINT, VIA_TEXT, contractText, dealText, pickText } from './OffseasonParts';
import type { PosF } from './OffseasonParts';

const r1 = (v: number): number => Math.round(v * 10) / 10;
import { nav } from './router';

// Sell one of yours, buy someone else's, answer the calls that come in, or sign who is unattached.
type Tab = 'Sell' | 'Buy' | 'Offers' | 'Free Agents';
const TABS: readonly Tab[] = ['Sell', 'Buy', 'Offers', 'Free Agents'];
/** Older links still name the tabs by their old names. */
const OLD_TAB: Record<string, Tab> = { Shop: 'Sell', Propose: 'Buy' };

const samePick = (a: DraftPick, b: DraftPick): boolean => a.year === b.year && a.round === b.round && a.origTeamId === b.origTeamId;
const sortPicks = (ps: DraftPick[]): DraftPick[] => ps.slice().sort((a, b) => a.year - b.year || a.round - b.round || a.origTeamId - b.origTeamId);

/** How the trade rule applies to one team, with the numbers filled in. Judged on its payroll after the trade. */
function matchText(m: TradeMatch): string {
  if (m.payAfter <= SALARY_CAP) return `At or under the ${money(SALARY_CAP)} cap after the deal: fine.`;
  if (m.inn < m.out) return `Still over the cap after the deal, but its payroll goes down: fine.`;
  return `Over the cap after the deal: it takes back no more salary than it sends (${money(m.inn)} for ${money(m.out)}): fine.`;
}
/** One line per team: does its side of the money pass, and why. */
function MatchLine({ abbr, m }: { abbr: string; m: TradeMatch }) {
  return (
    <div class="cap-match">
      <span class={`tag ${m.problem ? 'bad' : 'good'}`}>{abbr} {m.problem ? 'NO' : 'OK'}</span>
      <span class={m.problem ? 'bad' : 'dim'}>{m.problem ?? matchText(m)}</span>
    </div>
  );
}
/** Payroll against the cap, as "$12.0M under" or "$8.5M over". */
const vsCap = (pay: number): string => (pay <= SALARY_CAP ? `${money(r1(SALARY_CAP - pay))} under` : `${money(r1(pay - SALARY_CAP))} over`);
/** What the cap already means for a team in any trade, before a deal is built. */
function capNote(save: Save, team: Team, mine: boolean): string | null {
  if (capStatus(save, team) === 'under the cap') return null;
  return `${mine ? 'You are' : `${team.city} are`} over the cap: ${mine ? 'you' : 'they'} cannot take back more salary than ${mine ? 'you send' : 'they send'}, unless the deal leaves ${mine ? 'you' : 'them'} at or under ${money(SALARY_CAP)}.`;
}

/** Whether trades are open, and a line explaining the deadline. */
function tradeWindow(save: Save): { open: boolean; text: string } {
  if (save.phase === 'playoffs') return { open: false, text: 'No trades during the playoffs. The market reopens in the offseason.' };
  if (save.phase === 'offseason') return { open: true, text: 'Offseason: trades are open.' };
  const deadline = cal(save).deadlineWeek;
  if (save.week > deadline) return { open: false, text: `The trade deadline (after week ${deadline}) has passed. Trades reopen in the offseason.` };
  const left = deadline - save.week + 1;
  return { open: true, text: `Trade deadline: after week ${deadline}. ${left} week${left === 1 ? '' : 's'} left to deal.` };
}

/** Survives a trip to a player page and back (screens remount on navigation). */
const memo: { tab: Tab; partnerId: number | null; give: TradeSide; get: TradeSide; shopId: number | null; targetId: number | null; pickTarget: DraftPick | null; buyWhat: 'players' | 'picks' } = {
  tab: 'Sell', partnerId: null, give: { players: [], picks: [] }, get: { players: [], picks: [] }, shopId: null, targetId: null, pickTarget: null, buyWhat: 'players',
};

export function TradesScreen(p: { params: Record<string, any> }) {
  const save = useSave();
  // a deep link (from a player page) names who to shop
  const asked: Tab | undefined = OLD_TAB[p.params.tab] ?? (TABS.includes(p.params.tab) ? p.params.tab : undefined);
  if (typeof p.params.playerId === 'number' && asked === 'Sell' && memo.shopId !== p.params.playerId) memo.shopId = p.params.playerId;
  // a deep link to someone else's player opens on what it would take to get him
  if (typeof p.params.playerId === 'number' && asked === 'Buy' && memo.targetId !== p.params.playerId) { memo.targetId = p.params.playerId; memo.partnerId = null; }
  const [tab, setTabState] = useState<Tab>(asked ?? memo.tab);
  const setTab = (t: Tab) => { memo.tab = t; setTabState(t); };
  const shop = (id: number) => { memo.shopId = id >= 0 ? id : null; setTab('Sell'); };
  return (
    <Screen title="Trades" right={save.tradeOffer ? <span class="tag gold">OFFER IN</span> : undefined}>
      <div class="ox-chips"><Tabs tabs={TABS} value={tab} onChange={setTab} labels={{ Offers: save.tradeOffer ? 'Offers (1)' : 'Offers' }} /></div>
      {tab === 'Sell' && <ShopTab save={save} />}
      {tab === 'Buy' && <ProposeTab save={save} />}
      {tab === 'Offers' && <OffersTab save={save} onShop={shop} />}
      {tab === 'Free Agents' && <FreeAgentsTab save={save} />}
    </Screen>
  );
}

// ---- offer cards ---------------------------------------------------------------------
/** "1st-round pick, Season 3", and whose it was if it is not the giving team's own. */
function pickWords(save: Save, holder: Team, pk: DraftPick): string {
  const from = pk.origTeamId !== holder.id && save.teams[pk.origTeamId] ? ` (from the ${save.teams[pk.origTeamId].name})` : '';
  return `${pk.round === 1 ? '1st' : '2nd'}-round pick, Season ${pk.year}${from}`;
}
const playersWord = (save: Save, ids: readonly number[]): string => ids.map(id => save.players[id]?.name ?? '?').join(' and ');

/** One trade offer, laid out the same everywhere: who, what you get, what it does to your payroll. */
/** Is this a good deal for you? What you get against what you give, on the game's own value scale. */
function dealFeel(save: Save, offer: TradeOffer): { word: string; tag: string; cls: string; line: string } | null {
  const side = (s: TradeSide) => s.players.reduce((a, id) => a + Math.max(0, save.players[id] ? playerValue(save, save.players[id]) : 0), 0) + s.picks.reduce((a, pk) => a + pickValue(save, pk), 0);
  const get = side(offer.aGives), give = side(offer.bGives);
  if (get + give < 2) return null;
  const r = get / Math.max(1, give);
  if (r >= 1.25) return { word: 'STEAL', tag: 'good', cls: 'good', line: 'You get more than you give.' };
  if (r >= 0.85) return { word: 'FAIR', tag: '', cls: 'dim', line: 'About even.' };
  if (r >= 0.6) return { word: 'PRICEY', tag: 'gold', cls: 'gold', line: 'You give more than you get.' };
  return { word: 'OVERPAY', tag: 'bad', cls: 'bad', line: 'You give a lot more than you get.' };
}

function OfferCard({ save, offer, title, onAccept, onDecline }: { save: Save; offer: TradeOffer; title?: string; onAccept: () => void; onDecline?: () => void }) {
  const me = save.teams[save.userTeamId];
  const from = save.teams[offer.aId];
  const reason = validateTrade(save, offer);
  const m = tradeMatch(save, offer, me.id);
  const diff = r1(m.payAfter - m.payBefore);
  const gets = offer.aGives;
  return (
    <div class="panel offer-card" style={{ '--oc': from.colors.primary, '--oc2': from.colors.secondary } as any}>
      <div class="offer-head">
        <span class="swatch" style={{ background: from.colors.primary, boxShadow: `4px 0 0 ${from.colors.secondary}`, marginRight: '4px' }} />
        <div class="grow">
          <div class="head">{title ?? `THE ${from.name.toUpperCase()} OFFER`}</div>
          <div class="row dim ox-sub"><span>{recordStr(from)}</span><span class="tag">{STRATEGY_HINT[from.strategy]}</span></div>
        </div>
      </div>
      <div class="offer-label">YOU GET</div>
      <div class="list">
        {gets.players.map(id => save.players[id]).filter(Boolean).map(pl => (
          <PlayerLine save={save} player={pl} sub={<><span>{contractText(pl)}</span><RoleTag save={save} p={pl} /></>} />
        ))}
        {gets.picks.map(pk => <div class="item" style={{ minHeight: '36px' }}><span class="tag gold">PICK</span><span class="grow">{pickWords(save, from, pk)}</span><PickTag save={save} pk={pk} /></div>)}
        {!gets.players.length && !gets.picks.length && <div class="item dim" style={{ minHeight: '36px' }}>Nothing back: they simply take the contract off your hands.</div>}
      </div>
      <div class="offer-label">YOU GIVE</div>
      <div class="list">
        {offer.bGives.players.map(id => save.players[id]).filter(Boolean).map(pl => (
          <PlayerLine save={save} player={pl} sub={<><span>{contractText(pl)}</span><RoleTag save={save} p={pl} /></>} />
        ))}
        {offer.bGives.picks.map(pk => <div class="item" style={{ minHeight: '36px' }}><span class="tag gold">PICK</span><span class="grow">{pickWords(save, me, pk)}</span><PickTag save={save} pk={pk} /></div>)}
        {!offer.bGives.players.length && !offer.bGives.picks.length && <div class="item dim" style={{ minHeight: '36px' }}>Nothing</div>}
      </div>
      <BestFive save={save} sides={{ give: offer.bGives, get: offer.aGives }} />
      {(() => { const f = dealFeel(save, offer); return f ? <div class={f.cls} style={{ fontSize: '18px' }}><span class={`tag ${f.tag}`}>{f.word}</span> {f.line}</div> : null; })()}
      <div class="offer-money">
        Your payroll {money(m.payBefore)} → <b class={STATUS_CLASS[m.status]}>{money(m.payAfter)}</b>
        {diff < 0 ? <span class="good"> · saves {money(-diff)}</span> : diff > 0 ? <span class="gold"> · adds {money(diff)}</span> : null}
        <span class="dim"> · {vsCap(m.payAfter)} the cap</span>
      </div>
      {reason && <div class="bad">{reason}</div>}
      <div class="row" style={{ marginTop: '8px' }}>
        {onDecline && <Btn class="grow" kind="danger" onClick={onDecline}>Decline</Btn>}
        <Btn class="grow" kind="primary" disabled={!!reason} onClick={onAccept}>Accept</Btn>
      </div>
    </div>
  );
}

/** Ask, then do it. True if the trade went through. */
async function takeOffer(save: Save, offer: TradeOffer): Promise<boolean> {
  const from = save.teams[offer.aId];
  const gets = [playersWord(save, offer.aGives.players), ...offer.aGives.picks.map(pk => pickWords(save, from, pk).replace(/^1st/, 'a 1st').replace(/^2nd/, 'a 2nd'))].filter(Boolean);
  const what = gets.length ? gets.join(' and ') : 'nothing (they take the contract)';
  const give = [playersWord(save, offer.bGives.players), ...offer.bGives.picks.map(pk => pickWords(save, save.teams[offer.bId], pk).replace(/^1st/, 'a 1st').replace(/^2nd/, 'a 2nd'))].filter(Boolean).join(' and ');
  if (!(await confirmDialog(`Trade ${give} to the ${from.city} ${from.name} for ${what}?`, 'Trade'))) return false;
  const err = validateTrade(save, offer);
  if (err) { toast(err); return false; }
  act(s => {
    executeTrade(s, offer); noteTrade(s);
    if (s.tradeOffer && validateTrade(s, s.tradeOffer)) s.tradeOffer = null;
  });
  sfx.coin();
  toast(`Done! Welcome ${gets.length ? gets[0] : 'the cap space'}.`, true);
  return true;
}

// ---- shop ------------------------------------------------------------------------------
function ShopTab({ save }: { save: Save }) {
  const me = save.teams[save.userTeamId];
  const [sel, setSelState] = useState<number | null>(memo.shopId !== null && me.roster.includes(memo.shopId) ? memo.shopId : null);
  const setSel = (id: number | null) => { memo.shopId = id; setSelState(id); };
  const win = tradeWindow(save);
  const p = sel !== null ? save.players[sel] : null;
  // or one of your draft picks
  const [pick, setPick] = useState<DraftPick | null>(null);
  const pickOwned = pick && me.picks.some(x => samePick(x, pick)) ? pick : null;
  // depends on the roster and the week; recomputed when either changes
  const offers = useMemo(() => (p ? shopPlayer(save, p.id) : pickOwned ? shopPick(save, pickOwned) : []), [sel, pickOwned && `${pickOwned.year}:${pickOwned.round}:${pickOwned.origTeamId}`, save.week, me.roster.join(','), me.picks.length]);
  if (!win.open) return <div class="panel ox-warn"><span class="bad">{win.text}</span></div>;
  if (!p && pickOwned) {
    return (
      <>
        <div class="panel row">
          <div class="grow">
            <div class="head dim">ON THE MARKET</div>
            <div class="row" style={{ gap: '6px' }}><span class="tag gold">PICK</span><span class="grow">{pickText(save, pickOwned)}</span><PickTag save={save} pk={pickOwned} /></div>
          </div>
          <Btn onClick={() => setPick(null)}>Change</Btn>
        </div>
        {offers.length === 0 ? <Panel title="NO TAKERS"><div>Nobody is offering anything you would want for this pick right now.</div></Panel> : (
          <>
            <div class="dim" style={{ fontSize: '18px' }}>{offers.length === 1 ? 'One team called.' : `${offers.length} teams called.`} Best for you first.</div>
            {offers.map(o => <OfferCard save={save} offer={o} onAccept={() => { void takeOffer(save, o).then(ok => { if (ok) setPick(null); }); }} />)}
          </>
        )}
      </>
    );
  }
  if (!p) {
    const players = me.roster.map(id => save.players[id]).filter(Boolean).sort((a, b) => ovr(b) - ovr(a));
    return (
      <>
        <div class="panel"><span>{win.text}</span></div>
        <Panel title="WHO DO YOU WANT TO SHOP?">
          <div class="dim" style={{ fontSize: '18px', marginBottom: '4px' }}>{TAP} a player. Up to three teams will tell you what they would give for him.</div>
          <div class="list">
            {players.map(pl => (
              <PlayerLine save={save} player={pl} onClick={() => setSel(pl.id)}
                note={save.tradeDemands.includes(pl.id) ? <span class="tag bad" style={{ marginLeft: '4px' }}>WANTS OUT</span> : null}
                sub={<span>{contractText(pl)}</span>} right={<span class="tag gold">SHOP</span>} />
            ))}
          </div>
        </Panel>
        {me.picks.length > 0 && (
          <Panel title="YOUR DRAFT PICKS">
            <div class="dim" style={{ fontSize: '17px', marginBottom: '4px' }}>The tag says how each one looks: a projected spot this season, early, mid or late after that.</div>
            <div class="list">
              {sortPicks(me.picks).map(pk => (
                <div class="item tap" onClick={() => setPick(pk)}>
                  <span class="tag">PICK</span><span class="grow">{pickText(save, pk)}</span><PickTag save={save} pk={pk} /><span class="tag gold">SHOP</span>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </>
    );
  }
  return (
    <>
      <div class="panel row">
        <div class="grow">
          <div class="head dim">ON THE MARKET</div>
          <PlayerLine save={save} player={p} sub={<span>{contractText(p)}</span>} />
        </div>
        <Btn onClick={() => setSel(null)}>Change</Btn>
      </div>
      {offers.length === 0 ? (
        <Panel title="NO TAKERS">
          <div>Nobody is biting on {p.name} right now. {p.contract.salary > 15 ? 'His contract scares teams off.' : 'Try again next week, or build your own deal on the Buy tab.'}</div>
        </Panel>
      ) : (
        <>
          <div class="dim" style={{ fontSize: '18px' }}>{offers.length === 1 ? 'One team called.' : `${offers.length} teams called.`} Best for you first. Take one, or keep him.</div>
          {offers.map(o => <OfferCard save={save} offer={o} onAccept={() => { void takeOffer(save, o).then(ok => { if (ok) setSel(null); }); }} />)}
        </>
      )}
    </>
  );
}

// ---- propose -------------------------------------------------------------------------
const emptySide = (): TradeSide => ({ players: [], picks: [] });

function ProposeTab({ save }: { save: Save }) {
  const me = save.teams[save.userTeamId];
  const [partnerId, setPartnerState] = useState<number | null>(memo.partnerId !== me.id ? memo.partnerId : null);
  const [give, setGiveState] = useState<TradeSide>(memo.give);
  const [get, setGetState] = useState<TradeSide>(memo.get);
  const setPartnerId = (v: number | null) => { memo.partnerId = v; setPartnerState(v); };
  const setGive = (v: TradeSide) => { memo.give = v; setGiveState(v); };
  const setGet = (v: TradeSide) => { memo.get = v; setGetState(v); };
  const [reply, setReply] = useState<{ message: string; note?: string } | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const win = tradeWindow(save);
  const them = partnerId !== null ? save.teams[partnerId] : null;
  // the player you came for, and what his club would take for him
  const [targetId, setTargetState] = useState<number | null>(memo.targetId);
  const setTarget = (id: number | null) => { memo.targetId = id; setTargetState(id); };
  const target = targetId !== null && save.players[targetId]?.teamId != null && save.players[targetId].teamId !== me.id ? save.players[targetId] : null;
  const asks = useMemo(() => (target && !them ? askingPrice(save, target.id) : { offers: [], blocker: null }), [targetId, partnerId, save.week, me.roster.join(',')]);
  // or the pick you came for
  const [pickTarget, setPickState] = useState<DraftPick | null>(memo.pickTarget);
  const setPickTarget = (pk: DraftPick | null) => { memo.pickTarget = pk; setPickState(pk); };
  const pickOwner = pickTarget ? save.teams.find(t => t.id !== me.id && t.picks.some(x => samePick(x, pickTarget))) ?? null : null;
  const pickAsks = useMemo(() => (pickTarget && pickOwner && !them ? askingPricePick(save, pickTarget) : { offers: [], blocker: null }), [pickTarget && `${pickTarget.year}:${pickTarget.round}:${pickTarget.origTeamId}`, partnerId, save.week, me.roster.join(','), me.picks.length]);
  const [buyWhat, setBuyState] = useState<'players' | 'picks'>(memo.buyWhat);
  const setBuyWhat = (v: 'players' | 'picks') => { memo.buyWhat = v; setBuyState(v); };

  // Drop anything that has moved since it was picked (a trade went through, a player retired).
  const clean = (team: Team | null, side: TradeSide): TradeSide => team
    ? { players: side.players.filter(id => team.roster.includes(id)), picks: side.picks.filter(pk => team.picks.some(x => samePick(x, pk))) }
    : emptySide();
  const g = clean(me, give), r = clean(them, get);
  const offer: TradeOffer | null = them ? { aId: me.id, bId: them.id, aGives: g, bGives: r } : null;

  const choose = (id: number | null) => { setPartnerId(id); setGive(emptySide()); setGet(emptySide()); setReply(null); };
  /** Open the deal builder with his club and him already on their side. */
  const buildFor = (pl: Player) => { setTarget(null); setPartnerId(pl.teamId); setGive(emptySide()); setGet({ players: [pl.id], picks: [] }); setReply(null); };
  const togglePlayer = (side: 'give' | 'get', id: number) => {
    const set = side === 'give' ? setGive : setGet;
    const cur = side === 'give' ? g : r;
    set({ ...cur, players: cur.players.includes(id) ? cur.players.filter(x => x !== id) : [...cur.players, id] });
    setReply(null);
  };
  const togglePick = (side: 'give' | 'get', pk: DraftPick) => {
    const set = side === 'give' ? setGive : setGet;
    const cur = side === 'give' ? g : r;
    set({ ...cur, picks: cur.picks.some(x => samePick(x, pk)) ? cur.picks.filter(x => !samePick(x, pk)) : [...cur.picks, pk] });
    setReply(null);
  };

  const showReply = (rep: { message: string; note?: string }) => {
    setReply(rep);
    setTimeout(() => topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
  };

  const propose = async () => {
    if (!offer || !them) return;
    const ev = evaluateTrade(save, offer, them.id);
    if (!ev.accept) { showReply({ message: ev.message }); return; }
    const ok = await confirmDialog(`${them.city}: "${ev.message}" Make the trade?`, 'Trade');
    if (!ok) return;
    const err = validateTrade(save, offer);
    if (err) { toast(err); return; }
    act(s => { executeTrade(s, offer); noteTrade(s); });
    toast(`Trade done with ${them.city}!`, true);
    setGive(emptySide()); setGet(emptySide()); setReply(null);
  };

  const sweeten = () => {
    if (!offer || !them || !reply) return;
    const s = suggestSweetener(save, offer, them.id);
    if (!s) { showReply({ message: reply.message, note: `No single extra piece gets this done. Try a different package.` }); return; }
    let label = '';
    if (s.playerId !== undefined) {
      const id = s.playerId;
      setGive({ ...g, players: [...g.players, id] });
      label = save.players[id]?.name ?? 'a player';
    } else if (s.pick) {
      const pk = s.pick;
      setGive({ ...g, picks: [...g.picks, pk] });
      label = pickText(save, pk);
    }
    showReply({ message: reply.message, note: `Add ${label} and they should say yes. It is on your side of the deal now: propose again.` });
  };

  const footer = them && offer ? (() => {
    const reason = validateTrade(save, offer);
    const mine = tradeMatch(save, offer, me.id), theirs = tradeMatch(save, offer, them.id);
    const empty = !g.players.length && !g.picks.length && !r.players.length && !r.picks.length;
    // a money problem is already spelled out on that team's line
    const other = reason && reason !== mine.problem && reason !== theirs.problem ? reason : null;
    return (
      <div class="col grow" style={{ gap: '6px' }}>
        <div class="ox-sum">
          <span class="h" /><span class="h">PAYROLL NOW</span><span class="h">AFTER</span><span class="h">VS {money(SALARY_CAP)} CAP</span>
          <span class="head">{me.abbr}</span><span>{money(mine.payBefore)}</span><span class={STATUS_CLASS[mine.status]}>{money(mine.payAfter)}</span><span class={STATUS_CLASS[mine.status]}>{vsCap(mine.payAfter)}</span>
          <span class="head">{them.abbr}</span><span>{money(theirs.payBefore)}</span><span class={STATUS_CLASS[theirs.status]}>{money(theirs.payAfter)}</span><span class={STATUS_CLASS[theirs.status]}>{vsCap(theirs.payAfter)}</span>
        </div>
        {!empty && <MatchLine abbr={me.abbr} m={mine} />}
        {!empty && <MatchLine abbr={them.abbr} m={theirs} />}
        {!empty && other && <div class="bad" style={{ fontSize: '18px' }}>{other}</div>}
        {!empty && !reason && <DealMeter level={dealMeter(evaluateTrade(save, offer, them.id))} abbr={them.abbr} />}
        <Btn kind="primary" class="block" disabled={empty || !!reason} onClick={() => { void propose(); }}>{!empty && reason ? 'Not allowed' : 'Propose Trade'}</Btn>
      </div>
    );
  })() : null;

  return (
    <>
      <div ref={topRef} />
      <div class={`panel ${win.open ? '' : 'ox-warn'}`}><span class={win.open ? '' : 'bad'}>{win.text}</span></div>
      {!them && target ? (
        <TargetView save={save} target={target} asks={asks} onChange={() => setTarget(null)} onBuild={() => buildFor(target)}
          onTake={o => { void takeOffer(save, o).then(ok => { if (ok) setTarget(null); }); }} />
      ) : !them && pickTarget && pickOwner ? (
        <PickTargetView save={save} pick={pickTarget} owner={pickOwner} asks={pickAsks} onChange={() => setPickTarget(null)}
          onBuild={() => { const pk = pickTarget; setPickTarget(null); setPartnerId(pickOwner.id); setGive(emptySide()); setGet({ players: [], picks: [pk] }); setReply(null); }}
          onTake={o => { void takeOffer(save, o).then(ok => { if (ok) setPickTarget(null); }); }} />
      ) : !them ? (
        <>
          <div class="row">
            <Btn class={`grow ${buyWhat === 'players' ? 'primary' : ''}`} onClick={() => setBuyWhat('players')}>Players</Btn>
            <Btn class={`grow ${buyWhat === 'picks' ? 'primary' : ''}`} onClick={() => setBuyWhat('picks')}>Draft picks</Btn>
          </div>
          {buyWhat === 'players' ? <PlayerFinder save={save} onPick={setTarget} /> : <PickFinder save={save} onPick={setPickTarget} />}
          <ClubList save={save} onPick={id => choose(id)} />
        </>
      ) : (
        <PartnerBar save={save} team={them} onChange={() => choose(null)} />
      )}

      {them && (capNote(save, me, true) || capNote(save, them, false)) && (
        <div class="panel cap-note col" style={{ gap: '4px' }}>
          {[capNote(save, me, true), capNote(save, them, false)].filter(Boolean).map(t => <span class="dim">{t}</span>)}
        </div>
      )}

      {them && reply && (
        <Panel title={`${them.abbr} GM SAYS`} class="ox-reply">
          <div class="ox-quote">"{reply.message}"</div>
          {reply.note && <div class="gold" style={{ marginTop: '6px' }}>{reply.note}</div>}
          {!reply.note && <Btn class="block" onClick={sweeten}>What would it take?</Btn>}
        </Panel>
      )}

      {them && (
        <div class="ox-cols">
          <Panel title="YOU GIVE" class="ox-list">
            <AssetList save={save} team={me} side={g} onPlayer={id => togglePlayer('give', id)} onPick={pk => togglePick('give', pk)} />
          </Panel>
          <Panel title={`YOU GET (${them.abbr})`} class="ox-list">
            <AssetList save={save} team={them} side={r} onPlayer={id => togglePlayer('get', id)} onPick={pk => togglePick('get', pk)} />
          </Panel>
        </div>
      )}
      {them && (g.players.length > 0 || r.players.length > 0) && <Panel><BestFive save={save} sides={{ give: g, get: r }} /></Panel>}
      {them && <div class="dim" style={{ fontSize: '17px' }}>{TAP} players and picks to add them to the deal. {TAP} a name to see the player.</div>}
      {footer && <div class="ox-sticky">{footer}</div>}
    </>
  );
}

/** How close the deal on the table is to a yes, before you send it. */
function DealMeter({ level, abbr }: { level: 0 | 1 | 2 | 3; abbr: string }) {
  const words = ['Way off', 'Some way off', 'Close: add a little', 'They would say yes'][level];
  const col = ['var(--bad)', 'var(--gold)', 'var(--gold)', 'var(--good)'][level];
  return (
    <div class="row" style={{ gap: '8px' }}>
      <span class="head dim nowrap">{abbr} GM</span>
      <div class="dealmeter">{[0, 1, 2, 3].map(i => <span style={{ background: i <= level ? col : 'var(--edge)' }} />)}</div>
      <span class="nowrap" style={{ color: col }}>{words}</span>
    </div>
  );
}

/** Anyone on another club worth asking about: the best first, by position if you like. */
function PlayerFinder({ save, onPick }: { save: Save; onPick: (id: number) => void }) {
  const [pos, setPos] = useState<PosF>('ALL');
  const list = save.teams.filter(t => t.id !== save.userTeamId).flatMap(t => t.roster).map(id => save.players[id])
    .filter(pl => pl && pl.contract.years > 0 && (pos === 'ALL' || pl.pos === pos))
    .sort((a, b) => ovr(b) - ovr(a)).slice(0, 25);
  return (
    <Panel title="WHO DO YOU WANT?">
      <div class="dim" style={{ fontSize: '17px', marginBottom: '4px' }}>{TAP} a player to hear what his club would take for him.</div>
      <PosFilter value={pos} onChange={setPos} />
      <div class="list">
        {list.map(pl => (
          <PlayerLine save={save} player={pl} onClick={() => onPick(pl.id)}
            sub={<><span class="tag">{save.teams[pl.teamId!].abbr}</span><span>{contractText(pl)}</span></>} right={<span class="tag gold">ASK</span>} />
        ))}
      </div>
    </Panel>
  );
}

/** Every other club, with who it has and what it is after, to build a deal with from scratch. */
function ClubList({ save, onPick }: { save: Save; onPick: (id: number) => void }) {
  return (
    <Panel title="OR DEAL WITH A CLUB">
      <div class="list">
        {save.teams.filter(t => t.id !== save.userTeamId).map(t => {
          const best = t.roster.map(id => save.players[id]).filter(Boolean).sort((a, b) => ovr(b) - ovr(a))[0];
          const needs = teamNeeds(save, t);
          const want = POSITIONS.filter(p => needs[p] >= 0.6).sort((a, b) => needs[b] - needs[a]).slice(0, 2);
          return (
            <div class="item tap" onClick={() => onPick(t.id)}>
              <span class="swatch" style={{ background: t.colors.primary, boxShadow: `4px 0 0 ${t.colors.secondary}`, marginRight: '4px' }} />
              <div class="grow">
                <div class="nowrap">{fullName(t)} <span class="dim">{recordStr(t)}</span></div>
                <div class="dim" style={{ fontSize: '16px' }}>{best ? `Best: ${short(best.name)}` : ''}{want.length ? ` · Needs ${want.join(', ')}` : ''}</div>
              </div>
              <span class="tag">{STRATEGY_HINT[t.strategy]}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/** The player you asked about, and the deals his club would say yes to. */
function TargetView({ save, target, asks: ask, onChange, onBuild, onTake }: { save: Save; target: Player; asks: { offers: TradeOffer[]; blocker: string | null }; onChange: () => void; onBuild: () => void; onTake: (o: TradeOffer) => void }) {
  const asks = ask.offers;
  const owner = save.teams[target.teamId!];
  return (
    <>
      <div class="panel row">
        <div class="grow">
          <div class="head dim">YOU WANT</div>
          <PlayerLine save={save} player={target} sub={<><span class="tag">{owner.abbr}</span><span>{contractText(target)}</span></>} />
        </div>
        <Btn onClick={onChange}>Change</Btn>
      </div>
      {asks.length ? (
        <>
          <div class="dim" style={{ fontSize: '18px' }}>The {owner.name} would take {asks.length === 1 ? 'this' : 'either of these'}. Cheapest for you first.</div>
          {asks.map(o => <OfferCard save={save} offer={o} title={`THE ${owner.name.toUpperCase()} WOULD TAKE`} onAccept={() => onTake(o)} />)}
        </>
      ) : (
        <Panel title="NOT FOR SALE AT THAT PRICE">
          <div>{ask.blocker ?? `Nothing on your roster gets ${target.name} out of ${owner.city} on its own.`}</div>
        </Panel>
      )}
      <Btn class="block" onClick={onBuild}>Build your own deal for him</Btn>
    </>
  );
}

/** Every other club's picks, the ones that look best first: tap one to hear what its club would take. */
function PickFinder({ save, onPick }: { save: Save; onPick: (pk: DraftPick) => void }) {
  const [round, setRound] = useState<0 | 1 | 2>(1);
  const list = save.teams.filter(t => t.id !== save.userTeamId).flatMap(t => t.picks.map(pk => ({ pk, owner: t })))
    .filter(x => !round || x.pk.round === round)
    .map(x => ({ ...x, v: pickValue(save, x.pk) })).sort((a, b) => b.v - a.v).slice(0, 25);
  return (
    <Panel title="WHICH PICK DO YOU WANT?">
      <div class="dim" style={{ fontSize: '17px', marginBottom: '4px' }}>The best-looking picks first. {TAP} one to hear what its club would take.</div>
      <div class="row" style={{ marginBottom: '6px' }}>
        {([[1, '1st round'], [2, '2nd round'], [0, 'All']] as const).map(([v, l]) => <Btn kind="small" class={`grow ${round === v ? 'primary' : ''}`} onClick={() => setRound(v)}>{l}</Btn>)}
      </div>
      <div class="list">
        {list.map(({ pk, owner }) => (
          <div class="item tap" onClick={() => onPick(pk)}>
            <span class="tag">{owner.abbr}</span>
            <span class="grow">{pickText(save, pk)}</span>
            <PickTag save={save} pk={pk} />
            <span class="tag gold">ASK</span>
          </div>
        ))}
        {!list.length && <div class="item dim">No picks to ask about.</div>}
      </div>
    </Panel>
  );
}

/** The pick you asked about, and the deals its club would say yes to. */
function PickTargetView({ save, pick, owner, asks: ask, onChange, onBuild, onTake }: { save: Save; pick: DraftPick; owner: Team; asks: { offers: TradeOffer[]; blocker: string | null }; onChange: () => void; onBuild: () => void; onTake: (o: TradeOffer) => void }) {
  const asks = ask.offers;
  return (
    <>
      <div class="panel row">
        <div class="grow">
          <div class="head dim">YOU WANT</div>
          <div class="row" style={{ gap: '6px', marginTop: '4px' }}><span class="tag">{owner.abbr}</span><span class="grow">{pickText(save, pick)}</span><PickTag save={save} pk={pick} /></div>
        </div>
        <Btn onClick={onChange}>Change</Btn>
      </div>
      {asks.length ? (
        <>
          <div class="dim" style={{ fontSize: '18px' }}>The {owner.name} would take {asks.length === 1 ? 'this' : 'either of these'}. Cheapest for you first.</div>
          {asks.map(o => <OfferCard save={save} offer={o} title={`THE ${owner.name.toUpperCase()} WOULD TAKE`} onAccept={() => onTake(o)} />)}
        </>
      ) : (
        <Panel title="NOT FOR SALE AT THAT PRICE">
          <div>{ask.blocker ?? `Nothing you have gets that pick out of ${owner.city}.`}</div>
        </Panel>
      )}
      <Btn class="block" onClick={onBuild}>Build your own deal for it</Btn>
    </>
  );
}

function PartnerBar({ save, team, onChange }: { save: Save; team: Team; onChange: () => void }) {
  const needs = teamNeeds(save, team);
  const big = POSITIONS.filter(p => needs[p] >= 0.6).sort((a, b) => needs[b] - needs[a]).slice(0, 2);
  return (
    <div class="panel row">
      <span class="swatch" style={{ background: team.colors.primary, boxShadow: `4px 0 0 ${team.colors.secondary}`, marginRight: '4px' }} />
      <div class="grow">
        <div class="nowrap">{fullName(team)}</div>
        <div class="row dim ox-sub"><span>{recordStr(team)}</span><span class="tag">{STRATEGY_HINT[team.strategy]}</span><span>{big.length ? `Needs ${big.join(', ')}` : 'No big needs'}</span></div>
        <div class="row dim ox-sub"><span>Payroll {money(payroll(save, team))}</span><CapTag status={capStatus(save, team)} /></div>
      </div>
      <Btn onClick={onChange}>Change</Btn>
    </div>
  );
}

function AssetList({ save, team, side, onPlayer, onPick }: { save: Save; team: Team; side: TradeSide; onPlayer: (id: number) => void; onPick: (pk: DraftPick) => void }) {
  const players = team.roster.map(id => save.players[id]).filter(Boolean).sort((a, b) => ovr(b) - ovr(a));
  const picks = sortPicks(team.picks);
  return (
    <div class="list">
      {players.map(pl => {
        const on = side.players.includes(pl.id);
        return (
          <PlayerLine save={save} player={pl} sel={on} onClick={() => onPlayer(pl.id)}
            note={save.tradeDemands.includes(pl.id) ? <span class="tag bad" style={{ marginLeft: '4px' }}>WANTS OUT</span> : null}
            sub={<><span>{contractText(pl)}</span><RoleTag save={save} p={pl} />{stillGrowing(pl) && <CeilTag save={save} p={pl} />}</>}
            right={<span class={`tag ${on ? 'good' : ''}`}>{on ? 'IN ✓' : 'ADD'}</span>} />
        );
      })}
      <div class="head dim" style={{ padding: '8px 0 2px' }}>DRAFT PICKS</div>
      {picks.map(pk => {
        const on = side.picks.some(x => samePick(x, pk));
        return (
          <div class={`item tap ${on ? 'sel' : ''}`} onClick={() => onPick(pk)}>
            <span class="tag">PICK</span>
            <span class="grow">{pickText(save, pk)}</span>
            <PickTag save={save} pk={pk} />
            <span class={`tag ${on ? 'good' : ''}`}>{on ? 'IN ✓' : 'ADD'}</span>
          </div>
        );
      })}
      {!picks.length && <div class="item dim">No draft picks.</div>}
    </div>
  );
}

// ---- offers --------------------------------------------------------------------------
function SideList({ save, side, empty }: { save: Save; side: TradeSide; empty: string }) {
  if (!side.players.length && !side.picks.length) return <div class="item dim">{empty}</div>;
  return (
    <div class="list">
      {side.players.map(id => save.players[id]).filter(Boolean).map(pl => <PlayerLine save={save} player={pl} sub={<span>{contractText(pl)}</span>} />)}
      {side.picks.map(pk => <div class="item"><span class="tag">PICK</span><span class="grow">{pickText(save, pk)}</span><PickTag save={save} pk={pk} /></div>)}
    </div>
  );
}

function OffersTab({ save, onShop }: { save: Save; onShop: (id: number) => void }) {
  const me = save.teams[save.userTeamId];
  const o = save.tradeOffer;
  const demands = save.tradeDemands.filter(id => me.roster.includes(id)).map(id => save.players[id]).filter(Boolean);
  const decline = () => { act(s => { s.tradeOffer = null; }); toast('Offer declined.', true); };
  return (
    <>
      {o ? (
        <OfferCard save={save} offer={o} title={`OFFER FROM THE ${save.teams[o.aId].name.toUpperCase()}`}
          onAccept={() => { void takeOffer(save, o).then(ok => { if (ok) act(s => { s.tradeOffer = null; }); }); }} onDecline={decline} />
      ) : (
        <Panel title="NO OFFERS RIGHT NOW">
          <div class="dim">Teams call most weeks before the deadline. Want a deal now? Shop a player and see what comes back.</div>
          <div style={{ height: '6px' }} />
          <Btn class="block" onClick={() => onShop(-1)}>Shop a player</Btn>
        </Panel>
      )}
      <Panel title="TRADE REQUESTS">
        {demands.length ? (
          <>
            <div class="dim" style={{ fontSize: '18px' }}>These players have asked out. They will not re-sign with you, so it may be time to see what they fetch.</div>
            <div class="list">{demands.map(pl => <PlayerLine save={save} player={pl} sub={<span>{contractText(pl)}</span>} right={<Btn kind="small" onClick={() => onShop(pl.id)}>Shop</Btn>} />)}</div>
          </>
        ) : <div class="dim">Nobody on your roster has asked for a trade.</div>}
      </Panel>
    </>
  );
}

// ---- free agents ---------------------------------------------------------------------
function FreeAgentsTab({ save }: { save: Save }) {
  const [sel, setSel] = useState<Player | null>(null);
  const me = save.teams[save.userTeamId];
  const step = save.phase === 'offseason' ? save.offseason?.step : null;
  const best = maxOffer(save, me);
  return (
    <>
      {step === 'freeAgency' ? (
        <Panel team title="FREE AGENCY IS ON">
          <div>Free agents are taking offers from every team. Make yours on the Offseason screen: each day players pick the offer they like best.</div>
          <div style={{ height: '8px' }} />
          <Btn kind="primary" class="block" onClick={() => nav('offseason')}>Go to Free Agency</Btn>
        </Panel>
      ) : (
        <div class="panel col" style={{ gap: '4px' }}>
          <div class="row between">
            <span class="row" style={{ gap: '6px' }}>Payroll <b>{money(payroll(save, me))}</b> <CapTag status={capStatus(save, me)} /></span>
            <span>Roster <b class={me.roster.length >= ROSTER_MAX ? 'bad' : ''}>{me.roster.length}/{ROSTER_MAX}</b></span>
          </div>
          <div class="dim cap-note">
            {best.via === 'space' ? `You can sign anyone asking up to ${money(best.salary)}: that is your cap space.`
              : `No cap space: minimum deals only (${money(MIN_SALARY)}). Players on the fringe will take one.`}
          </div>
        </div>
      )}
      <FreeAgentList save={save} onPick={setSel}
        right={pl => <span class="head">{money(askingContract(save, pl, me.id).salary)}</span>} />
      {sel && <SignModal save={save} player={sel} onClose={() => setSel(null)} />}
    </>
  );
}

function SignModal({ save, player: p, onClose }: { save: Save; player: Player; onClose: () => void }) {
  const me = save.teams[save.userTeamId];
  const ask = askingContract(save, p, me.id);
  const space = capSpace(save, me);
  const step = save.phase === 'offseason' ? save.offseason?.step : null;
  const preFa = step === 'awards' || step === 'retirements' || step === 'contracts' || step === 'draft';
  // the same rules as summer free agency: it has to fit under the cap, or be a minimum deal
  const deal = instantSigning(save, p, me.id);
  const reason = !save.freeAgents.includes(p.id) ? `${p.name} is no longer a free agent.`
    : step === 'freeAgency' ? 'Free agency is running: make offers on the Offseason screen.'
    : preFa ? 'Free agency opens after the draft. Make offers then on the Offseason screen.'
    : ask.refuses ? `${p.name} will not sign with you.`
    : !deal.ok ? deal.reason
    : null;
  const sign = () => {
    if (!deal.ok) return;
    act(s => {
      signPlayer(s, p.id, me.id, { salary: deal.salary, years: deal.years });
      pushNews(s, 'signing', `${p.name} signs with the ${teamName(me)} (${deal.years} yr${deal.years === 1 ? '' : 's'}, $${deal.salary}M).`, true);
    });
    toast(`${p.name} signed!`, true);
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <h3>FREE AGENT</h3>
      <div class="row"><span class="tag pos">{p.pos}</span><h2 class="grow">{p.name}</h2></div>
      <div class="row dim ox-sub"><Stars v={ovr(p)} big /><span>Age {p.age}</span><span>{p.trait}</span></div>
      <div class="list">
        <div class="item"><span class="grow">He asks</span><span class={`head ${deal.ok && deal.settled ? 'dim' : 'gold'}`}>{dealText(ask.salary, ask.years)}</span></div>
        {deal.ok && deal.settled && <div class="item"><span class="grow">He will take</span><span class="head gold">{dealText(deal.salary, deal.years)}</span></div>}
        {deal.ok && <div class="item"><span class="grow">The deal</span><span class="good">{VIA_TEXT[deal.via]}</span></div>}
        <div class="item"><span class="grow">Your payroll</span><span class="row" style={{ gap: '6px' }}>{money(payroll(save, me))} <CapTag status={capStatus(save, me)} /></span></div>
        {space > 0 && <div class="item"><span class="grow">Your cap space</span><span class={space >= ask.salary ? 'good' : ''}>{money(space)}</span></div>}
        <div class="item"><span class="grow">Your roster</span><span class={me.roster.length >= ROSTER_MAX ? 'bad' : ''}>{me.roster.length}/{ROSTER_MAX}</span></div>
      </div>
      {!reason && deal.ok && deal.settled && <div class="dim cap-note">You do not have the cap space for what he asks, and nobody else has called: he will sign a one-year minimum deal.</div>}
      {reason && <div class="bad">{reason}</div>}
      <div class="row">
        <Btn class="grow" onClick={() => nav('player', { id: p.id })}>Profile</Btn>
        {step === 'freeAgency'
          ? <Btn class="grow" kind="primary" onClick={() => { onClose(); nav('offseason'); }}>Offseason</Btn>
          : <Btn class="grow" kind="primary" disabled={!!reason} onClick={sign}>Sign</Btn>}
      </div>
      <Btn kind="small" onClick={onClose}>Close</Btn>
    </Modal>
  );
}
