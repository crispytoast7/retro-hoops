// How to read the stars: a short guide with the real star icons, shown once the first time you look at
// your players, and any time after from the ? button on the Roster, Lineup and player screens.
import { useEffect, useState } from 'preact/hooks';
import { markTip, prog } from '../core/org/progress';
import { TAP } from '../state/device';
import { getSave, touch } from '../state/store';
import { Btn, Modal, Stars } from './kit';

const SEEN = 'h_ratings';
const LEVELS: [number, string][] = [[5, 'The best in the league'], [4, 'A star'], [3, 'A good starter'], [2, 'A bench player'], [1, 'Barely in the league']];

/** One to five stars, with what each means. */
export function StarsLegend() {
  return <div class="rg-levels">{LEVELS.map(([n, text]) => <div class="rg-row"><Stars n={n} /><span>{text}</span></div>)}</div>;
}
/** Three energy bars: fresh, getting low, nearly empty. */
export function EnergyLegend() {
  const bar = (on: number, tone: string) => <span class={`legs ${tone}`}>{[1, 2, 3, 4, 5].map(i => <i class={i <= on ? 'on' : ''} />)}</span>;
  return <div class="rg-levels">{([[5, 'ok', 'Fresh'], [3, 'mid', 'Getting tired'], [1, 'low', 'Running on empty']] as const).map(([on, tone, text]) => <div class="rg-row">{bar(on, tone)}<span>{text}</span></div>)}</div>;
}

export function RatingsGuide({ onClose }: { onClose: () => void }) {
  const close = () => { touch(s => markTip(s, SEEN)); onClose(); };
  return (
    <Modal onClose={close}>
      <h2 class="gold">Reading the stars</h2>
      <StarsLegend />
      <div class="dim">Half stars sit in between.</div>
      <div class="rg-list">
        <div><b>Skills.</b> {TAP} a player to see his stars for shooting, handles, passing, speed, finishing, defense and rebounding.</div>
        <div><b>Ceiling.</b> How good a young player could become.</div>
        <div><b>Stars by a position.</b> How well he plays there. Out of position, he plays a little worse.</div>
        <div class="row" style={{ gap: '8px', alignItems: 'center' }}><span class="legs ok"><i class="on" /><i class="on" /><i class="on" /><i /><i /></span><span><b>Energy.</b> Heavy minutes drain it, rest fills it.</span></div>
      </div>
      <Btn kind="primary" onClick={close}>Got it</Btn>
    </Modal>
  );
}

/** The ? in a screen's top bar, plus the guide the first time anyone opens one of these screens. */
export function RatingsHelp() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const s = getSave();
    if (s && !prog(s).seen.includes(SEEN)) setOpen(true);
  }, []);
  return (
    <>
      <Btn kind="small" label="How ratings work" onClick={() => setOpen(true)}>?</Btn>
      {open && <RatingsGuide onClose={() => setOpen(false)} />}
    </>
  );
}
