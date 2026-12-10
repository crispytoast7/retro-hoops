// The Support Pack: what it is, what it costs, and (in the iPhone app, once it is on sale) Buy and Restore.
import { useState } from 'preact/hooks';
import { COURTS, KITS } from '../core/org/progress';
import { PACK_PRICE, buySupportPack, canBuyHere, devGrant, hasSupportPack, restoreSupportPack, showPack } from '../state/support';
import { initSupport } from '../state/support';
import { Btn, Panel, Screen, toast } from './kit';

export function SupportScreen(_p: { params: Record<string, any> }) {
  if (!showPack()) return <Screen title="Support Pack"><div class="dim">Coming soon.</div></Screen>;
  return <SupportPack />;
}

function SupportPack() {
  const [owned, setOwned] = useState(hasSupportPack());
  const [busy, setBusy] = useState(false);
  const courts = COURTS.filter(c => c.how === 'Support Pack.'), kits = KITS.filter(k => k.how === 'Support Pack.');
  const buy = async () => {
    setBusy(true);
    const r = await buySupportPack();
    setBusy(false);
    if (r === 'ok') { initSupport(); setOwned(true); toast('Thank you! The Support Pack is yours.', true); }
    else if (r === 'failed') toast('The purchase did not go through.');
  };
  const restore = async () => {
    setBusy(true);
    const r = await restoreSupportPack();
    setBusy(false);
    if (r === 'ok') { initSupport(); setOwned(true); toast('Support Pack restored.', true); }
    else if (r === 'none') toast('No Support Pack found on this Apple ID.');
  };
  return (
    <Screen title="Support Pack">
      <div class="pack-hero">
        <div class="pack-heart">♥</div>
        <div class="pack-title">SUPPORT PACK</div>
        <div class="pack-price">{owned ? 'YOURS. THANK YOU!' : `${PACK_PRICE} · ONE TIME`}</div>
      </div>
      <Panel title="WHAT YOU GET">
        <div class="list">
          <div class="item"><span class="pack-ico">2</span><div class="grow"><b>A second save slot</b><div class="dim" style={{ fontSize: '17px' }}>Run two franchises at once. Switch on the title screen.</div></div></div>
          <div class="item"><span class="pack-ico gold">♥</span><div class="grow"><b>A supporter badge</b><div class="dim" style={{ fontSize: '17px' }}>Next to your name on the world leaderboard.</div></div></div>
          <div class="item"><span class="pack-ico">★</span><div class="grow"><b>{courts.length} courts and {kits.length} kits</b>
            <div class="pack-swatches">
              {courts.map(c => <span class="pack-sw" title={c.name} style={{ background: `linear-gradient(135deg, ${c.wood} 50%, ${c.grain} 50%)` }} />)}
              {kits.map(k => { const col = k.colors({ primary: '#ff8a3c', secondary: '#f4e9d0' }); return <span class="pack-sw kit" title={k.name} style={{ background: col.primary, color: col.secondary }}>7</span>; })}
            </div>
            <div class="dim" style={{ fontSize: '17px' }}>{[...courts, ...kits].map(x => x.name).join(', ')}.</div></div></div>
        </div>
      </Panel>
      {!owned && (canBuyHere()
        ? <Btn kind="primary big" disabled={busy} onClick={buy}>Buy for {PACK_PRICE}</Btn>
        : <div class="panel dim" style={{ textAlign: 'center' }}>Coming soon in the Retro Hoops iPhone app.</div>)}
      {canBuyHere() && <Btn kind="small" disabled={busy} onClick={restore}>Restore purchase</Btn>}
      <div class="dim" style={{ fontSize: '16px', textAlign: 'center' }}>Nothing in the pack helps you win. The whole game stays free.</div>
      {import.meta.env.DEV && <Btn kind="small" onClick={() => { devGrant(!owned); setOwned(!owned); }}>Dev: {owned ? 'remove' : 'grant'} pack</Btn>}
    </Screen>
  );
}
