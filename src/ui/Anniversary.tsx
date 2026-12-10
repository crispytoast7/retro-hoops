// The league's big birthdays: the 10th season, the 25th, then every 25th. Once, as the season opens:
// the all-time starting five, the greatest ever, the club with the most banners, and a party that pays.
import { allTime, allTimeTeam, isAnniversary, ordinal } from '../core/alltime';
import { markTip, prog } from '../core/org/progress';
import { bumpFans } from '../core/org/people';
import { pushNews } from '../core/org/economy';
import type { Save } from '../core/types';
import { touch } from '../state/store';
import { Confetti } from './fx';
import { Btn, Modal, Sprite, fullName } from './kit';

export const ANNIV_CREDITS = 5, ANNIV_FANS = 5;
const seenId = (year: number) => `anniv_${year}`;
export const anniversaryDue = (save: Save): boolean =>
  isAnniversary(save.year) && save.phase === 'regular' && !prog(save).seen.includes(seenId(save.year));

export function AnniversaryModal({ save }: { save: Save }) {
  if (!anniversaryDue(save)) return null;
  const five = allTimeTeam(save), best = allTime(save, 1)[0];
  const banners = save.teams.slice().sort((a, b) => b.titles.length - a.titles.length)[0];
  const mine = save.teams[save.userTeamId];
  const close = () => touch(s => {
    markTip(s, seenId(s.year));
    s.credits += ANNIV_CREDITS; bumpFans(s, ANNIV_FANS);
    pushNews(s, 'league', `The league opens its ${ordinal(s.year)} season. ${best ? `${best.name} is named the greatest player of all time.` : ''}`, false, true);
  });
  return (
    <Modal onClose={close}>
      <Confetti n={90} />
      <div class="anniv">
        <div class="fw-kicker">THE LEAGUE TURNS {save.year}</div>
        <div class="anniv-big">{ordinal(save.year).toUpperCase()}<span>SEASON</span></div>
        {five.length > 0 && (
          <>
            <div class="head gold">THE ALL-TIME STARTING FIVE</div>
            <div class="anniv-five">
              {five.map(g => { const p = save.players[g.id]; return (
                <div class={g.withYou ? 'yours' : ''}>{p && <Sprite player={p} team={save.teams[g.teamId]} scale={2} />}<span class="tag pos">{g.pos}</span><div class="anniv-name">{g.name.split(' ').slice(-1)[0]}</div>{g.withYou > 0 && <span class="tag yours">YOURS</span>}</div>
              ); })}
            </div>
          </>
        )}
        {(() => { const ours = five.filter(g => g.withYou > 0); return ours.length ? <div class="gold">{ours.length === 1 ? `${ours[0].name} played for your ${mine.name}` : `${ours.length} of the five played for your ${mine.name}`}</div> : null; })()}
        {best && <div>Greatest ever: <b class="gold">{best.name}</b>{best.withYou > 0 ? ' (one of yours)' : ''}</div>}
        {banners.titles.length > 0 && <div class="dim">Most banners: the {fullName(banners)} ({banners.titles.length})</div>}
        <div class="dim">Your {mine.name}: {mine.titles.length} title{mine.titles.length === 1 ? '' : 's'} in {save.year - 1} seasons</div>
        <div class="good">The party sells out: +{ANNIV_CREDITS} credits, +{ANNIV_FANS} fans</div>
        <Btn kind="primary" onClick={close}>Let's play</Btn>
      </div>
    </Modal>
  );
}
