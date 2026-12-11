import { RatingsHelp } from './RatingsHelp';
import { useState } from 'preact/hooks';
import { groupAwards } from '../core/awards';
import { BADGES, announceBadges, badgeOf, badgeProgress } from '../core/badges';
import { ROSTER_MIN } from '../core/constants';
import { sizeOf } from '../core/body';
import { marketSalary } from '../core/gm/value';
import { autoSpend } from '../core/org/chores';
import { isUnlocked } from '../core/org/progress';
import { POINT_GAIN, atCeiling, isStar, levelOfPlayer, pointsOf, readyToLevel, spendPoint, xpNeed, xpOfPlayer } from '../core/org/xp';
import { releaseDeadCap, releasePlayer } from '../core/org/roster';
import { FORM_NAME, FORM_RATING, formOf } from '../core/org/week';
import { careerStats, emptyStats, ovr } from '../core/ratings';
import { RATING_KEYS, RATING_NAMES } from '../core/types';
import type { StatLine, Trait } from '../core/types';
import { sfx } from '../audio/sfx';
import { act, getSave, touch, useSave } from '../state/store';
import { Trainer } from './Trainer';
import { ceilingView, scoutCeiling } from '../core/org/economy';
import { Btn, Meter, Panel, Screen, Sprite, Stars, avg, confirmDialog, fullName, money, pct, short, toast } from './kit';
import { ProspectRow } from './OffseasonParts';
import { back, nav, replace } from './router';

const TRAIT_DESC: Record<Trait, string> = {
  Leader: 'Steadies the room. A great captain.',
  Diva: 'Wants the spotlight, sulks on the bench, asks for more money.',
  'Hard Worker': 'Develops faster and responds well to a challenge.',
  Clutch: 'Shoots better late in close games.',
  Hothead: 'Takes losses badly. Handle with care.',
  Loyal: 'Gives his own team a discount and rarely asks out.',
  Mercenary: 'Follows the money.',
  'Quiet Pro': 'Does the job without complaint, starter or not.',
  Showman: 'Fans love him.',
  Lazy: 'Develops slowly. Skips the odd practice.',
};
const RATING_DESC: Record<string, string> = {
  sht: 'Steadier, slower crosshair. Range.', hnd: 'Dribble speed, crossovers, fewer steals.', pas: 'Faster passes, fewer interceptions.',
  spd: 'Movement on drives.', fin: 'Layups and dunks in traffic.', def: 'Steals, blocks, simulated defense.', reb: 'Boards at both ends.',
};

function StatRow({ label, s }: { label: string; s: StatLine }) {
  return (
    <tr>
      <td>{label}</td><td>{s.gp}</td><td>{avg(s.min, s.gp)}</td><td>{avg(s.pts, s.gp)}</td><td>{avg(s.orb + s.drb, s.gp)}</td><td>{avg(s.ast, s.gp)}</td>
      <td>{avg(s.stl, s.gp)}</td><td>{avg(s.blk, s.gp)}</td><td>{pct(s.fgm, s.fga)}</td><td>{pct(s.tpm, s.tpa)}</td><td>{pct(s.ftm, s.fta)}</td>
    </tr>
  );
}

export function PlayerScreen({ params }: { params: Record<string, any> }) {
  const save = useSave();
  const p = save.players[params.id];
  if (!p) return <Screen title="Player"><div class="dim">This player has left the league.</div></Screen>;
  const team = p.teamId !== null ? save.teams[p.teamId] : null;
  const mine = p.teamId === save.userTeamId;
  const prospect = p.scouted === false;
  const dead = releaseDeadCap(p);
  const career = careerStats(p);
  const pts = pointsOf(p), capped = atCeiling(p);
  // other players of yours with level-up points waiting: one tap takes you to the next
  const waiting = mine ? readyToLevel(save).filter(x => x.id !== p.id) : [];
  const spending = mine && pts > 0 && !capped;
  const badge = badgeOf(p), gift = badgeProgress(p);
  // a level-up may be the one that earns his badge: say so on the spot
  const badgeCheck = () => { if (act(s => announceBadges(s)).some(x => x.id === p.id)) { sfx.fanfare(); toast(`Badge earned: ${BADGES[getSave().players[p.id].badge!].name}!`, true); } };
  const release = async () => {
    if (save.teams[save.userTeamId].roster.length <= ROSTER_MIN) return toast(`You need at least ${ROSTER_MIN} players.`);
    if (!(await confirmDialog(`Release ${p.name}? ${dead > 0 ? `${money(dead)} stays on your cap as dead money until next offseason.` : ''}`, 'Release'))) return;
    act(s => { releasePlayer(s, p.id, { deadCap: true }); });
    toast(`${p.name} released.`, true);
    back();
  };
  return (
    <Screen title={p.name} team={team ?? undefined} right={<RatingsHelp />}>
      <Panel team>
        <div class="row" style={{ alignItems: 'flex-start', gap: '12px' }}>
          <Sprite player={p} team={team} scale={3} />
          <div class="col grow" style={{ gap: '4px' }}>
            <div class="row wrap"><span class="tag pos">{p.pos}</span><span>#{p.num}</span><span class="dim">Age {p.age}</span></div>
            <div class="dim">{sizeOf(p)}</div>
            <div class="row">{prospect ? <span class="dim">Unscouted prospect</span> : <Stars v={ovr(p)} big />}{!prospect && isStar(p) && <span class="tag gold">STAR</span>}</div>
            {!prospect && !p.retired && (() => {
              const cv = ceilingView(save, p);
              return cv.known
                ? <div class="row dim" style={{ gap: '6px' }}>Ceiling <Stars v={cv.hi} /></div>
                : <div class="row dim" style={{ gap: '6px', flexWrap: 'wrap' }}>Ceiling <Stars v={cv.lo} /> to <Stars v={cv.hi} />
                    <Btn kind="small" onClick={() => { const err = act(s => scoutCeiling(s, p.id)); if (err) toast(err); else { sfx.select(); toast('Scouted: his ceiling is in.', true); } }}>Scout ({save.scoutPoints > 0 ? '1 report' : '◉1'})</Btn>
                  </div>;
            })()}
            <div class="dim nowrap">{team ? fullName(team) : p.retired ? 'Retired' : prospect || save.draftClass.includes(p.id) ? 'Draft prospect' : 'Free agent'}</div>
            {mine && formOf(p) !== 0 && <div class={formOf(p) > 0 ? 'accent' : ''} style={formOf(p) < 0 ? { color: '#7fc4ff' } : undefined}>{formOf(p) > 0 ? '▲'.repeat(formOf(p)) : '▼'.repeat(-formOf(p))} {FORM_NAME[formOf(p)]}: playing {Math.abs(formOf(p)) * FORM_RATING} points {formOf(p) > 0 ? 'above' : 'below'} his ratings</div>}
            {p.injury && <div class="bad">{p.injury.desc === 'suspended' ? 'Suspended' : p.injury.desc === 'resting' ? 'Resting' : `Injured: ${p.injury.desc}`}, {p.injury.weeks} wk</div>}
            {save.tradeDemands.includes(p.id) && <div class="bad">Has asked for a trade</div>}
          </div>
        </div>
      </Panel>

      {!prospect && badge && (
        <div class="panel bdgcard"><div class="head gold">◆ {BADGES[badge].name.toUpperCase()} BADGE</div><div>{BADGES[badge].desc}</div></div>
      )}
      {!prospect && !badge && gift && !p.retired && (
        <div class="panel bdgcard">
          <div class="head gold">◆ A GIFT: {gift.badge.name.toUpperCase()}</div>
          <div>He earns this badge at {gift.need} {RATING_NAMES[gift.badge.key]}. He is at {gift.now}.</div>
          <div class="dim" style={{ fontSize: '17px' }}>{gift.badge.desc}</div>
        </div>
      )}
      {!spending && waiting.length > 0 && (
        <div class="panel levelbar">
          <div class="grow">{waiting.length} player{waiting.length === 1 ? '' : 's'} with a level-up to spend.</div>
          <Btn kind="small primary" onClick={() => replace('player', { id: waiting[0].id })}>{short(waiting[0].name)} ›</Btn>
        </div>
      )}
      {/* a prospect's page shows what the scouts know, and the Scout button, rather than nothing */}
      {(prospect || save.draftClass.includes(p.id) || save.offseason?.prospects.includes(p.id)) && (
        <Panel title="SCOUTING REPORT"><div class="list"><ProspectRow save={save} player={p} /></div></Panel>
      )}
      {!prospect && (
        <Panel title={spending ? 'LEVEL UP' : 'RATINGS'}>
          {spending && (
            <div class="row" style={{ gap: '6px', marginBottom: '6px' }}>
              <Btn kind="small primary" onClick={() => { const ks = act(s => autoSpend(s, p.id)); sfx.coin(); badgeCheck(); toast(ks.length ? `${RATING_NAMES[ks[0]]}${ks.length > 1 ? ` and ${ks.length - 1} more` : ''} up` : 'Nothing to spend.', true); }}>Auto-spend</Btn>
              {waiting.length > 0 && <Btn kind="small" onClick={() => replace('player', { id: waiting[0].id })}>Next: {short(waiting[0].name)} ›</Btn>}
            </div>
          )}
          {spending ? <Trainer save={save} player={p} mode="points" onDone={badgeCheck} /> : <div class="list">
            {RATING_KEYS.map(k => (
              <div class="item">
                <div class="grow"><div>{RATING_NAMES[k]}</div><div class="dim" style={{ fontSize: '16px' }}>{RATING_DESC[k]}</div></div>
                <Stars v={p.ratings[k]} />
              </div>
            ))}
          </div>}
          {mine && (
            <div style={{ marginTop: '8px' }}>
              <Meter label={`LEVEL ${levelOfPlayer(p)}`} value={(xpOfPlayer(p) / xpNeed(levelOfPlayer(p))) * 100} color="var(--gold)" text={`${xpOfPlayer(p)}/${xpNeed(levelOfPlayer(p))} XP`} />
              {!spending && <div class="dim" style={{ fontSize: '18px', marginTop: '6px' }}>
                {capped ? 'He has reached his ceiling. Further level-ups pay you a credit each.' : 'He earns XP by playing. Each level-up lets you raise one rating.'}
              </div>}
            </div>
          )}
        </Panel>
      )}

      <Panel title="PROFILE">
        <div class="list">
          <div class="item"><div class="grow"><div>{p.trait}</div><div class="dim" style={{ fontSize: '16px' }}>{TRAIT_DESC[p.trait]}</div></div></div>
          {team && <div class="item"><Meter label="MORALE" value={p.morale} /></div>}
          <div class="item" style={{ gap: '8px' }}><span class="grow">Contract</span><span class="right">{p.teamId !== null ? `${money(p.contract.salary)} · ${p.contract.years} yr${p.contract.years === 1 ? '' : 's'} left` : prospect ? 'Rookie deal when drafted' : `Asks about ${money(marketSalary(p))}`}</span></div>
          {p.origin && <div class="item" style={{ gap: '8px' }}><span class="grow nowrap">From</span><span class="right">{p.origin}</span></div>}
          {p.draft && <div class="item" style={{ gap: '8px' }}><span class="grow nowrap">Drafted</span><span class="right">S{p.draft.year} · round {p.draft.round}, #{p.draft.pick} · {save.teams[p.draft.teamId].abbr}</span></div>}
          {p.awards.length > 0 && <AwardCase awards={p.awards} />}
        </div>
      </Panel>

      {mine && (
        <div class="row">
          <Btn class="grow" kind={save.captainId === p.id ? 'good' : ''} onClick={() => { touch(s => { s.captainId = s.captainId === p.id ? null : p.id; }); toast(save.captainId === p.id ? `${p.name} is your captain. Morale holds up better after losses.` : 'Captaincy removed.', true); }}>
            {save.captainId === p.id ? 'Captain ✓' : 'Make Captain'}
          </Btn>
          <Btn kind="danger" onClick={release}>Release</Btn>
        </div>
      )}
      {mine && isUnlocked(save, 'trades') && (
        <Btn class="block" onClick={() => nav('trades', { tab: 'Sell', playerId: p.id })}>See what he would fetch in a trade</Btn>
      )}
      {!mine && p.teamId !== null && !p.retired && isUnlocked(save, 'trades') && (
        <Btn class="block" onClick={() => nav('trades', { tab: 'Buy', playerId: p.id })}>What would it take to get him?</Btn>
      )}

      {(p.season.gp > 0 || p.seasons.length > 0) && (
        <Panel title="STATS (PER GAME)">
          <div class="scrollx">
            <table class="tbl">
              <thead><tr><th>SEASON</th><th>GP</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>FG</th><th>3P</th><th>FT</th></tr></thead>
              <tbody>
                {p.season.gp > 0 && <StatRow label={`Y${save.year} ${team?.abbr ?? ''}`} s={p.season} />}
                {p.seasons.slice().reverse().map(s => <StatRow label={`Y${s.year} ${save.teams[s.teamId]?.abbr ?? ''}`} s={s.stats} />)}
                <tr class="me"><StatRowCells s={career.gp ? career : emptyStats()} /></tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </Screen>
  );
}
function StatRowCells({ s }: { s: StatLine }) {
  return (
    <>
      <td>Career</td><td>{s.gp}</td><td>{avg(s.min, s.gp)}</td><td>{avg(s.pts, s.gp)}</td><td>{avg(s.orb + s.drb, s.gp)}</td><td>{avg(s.ast, s.gp)}</td>
      <td>{avg(s.stl, s.gp)}</td><td>{avg(s.blk, s.gp)}</td><td>{pct(s.fgm, s.fga)}</td><td>{pct(s.tpm, s.tpa)}</td><td>{pct(s.ftm, s.fta)}</td>
    </>
  );
}

/** Awards as a few trophies with counts; tap for the seasons. */
function AwardCase({ awards }: { awards: string[] }) {
  const [open, setOpen] = useState(false);
  const groups = groupAwards(awards), SHOW = 4;
  const shown = open ? groups : groups.slice(0, SHOW);
  return (
    <div class="item tap" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }} onClick={() => setOpen(!open)}>
      <div class="row between"><span>Awards</span><span class="dim" style={{ fontSize: '17px' }}>{awards.length} in all {open ? '−' : '+'}</span></div>
      <div class="row" style={{ flexWrap: 'wrap', gap: '4px' }}>
        {shown.map(g => <span class="tag gold">{g.name}{g.count > 1 ? ` ×${g.count}` : ''}</span>)}
        {!open && groups.length > SHOW && <span class="tag">+{groups.length - SHOW} more</span>}
      </div>
      {open && <div class="dim" style={{ fontSize: '17px' }}>{groups.map(g => `${g.name}: season${g.years.length === 1 ? '' : 's'} ${g.years.join(', ')}`).join(' · ')}</div>}
    </div>
  );
}
