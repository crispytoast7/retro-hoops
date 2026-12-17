// Coach progression: feature unlocks, levels, perks, trophies, unlockable courts and kits.
import { clamp, ovr } from '../ratings';
import type { FacilityKey, GameResult, Save } from '../types';
import { FACILITY_KEYS } from '../types';
import { cal } from '../season/calendar';
import { HARD_LIMIT, SALARY_CAP } from '../constants';

// ---- storage -------------------------------------------------------------------------
export interface Progress {
  xp: number;
  /** Perk id -> rank. */
  perks: Record<string, number>;
  trophies: string[];
  /** Trophies earned but not yet shown. */
  fresh: string[];
  /** Career counters for hand-played highlights and deals. */
  counters: Record<string, number>;
  /** Explainers already read. */
  seen: string[];
  court: string;
  /** The club's name on the home floor (on unless turned off). */
  floorName?: boolean;
  /** Which kit to wear at home, on the road, and against the rival (null: whatever the venue says). */
  kits?: { home: string; away: string; rival: string | null };
  /** The floor you put together yourself (used when `court` is 'custom'): a wood and a pattern you have earned. */
  floor?: { wood: string; pattern: PatternId };
  /** Floors you have paid to lay (as "wood:pattern"): free to go back to. */
  laid?: string[];
  /** What sits in the center circle ('letters' unless you bought something else), and the logos bought. */
  logo?: string; logos?: string[];
  /** How each building is painted inside, and the styles bought. */
  decor?: { owned: string[]; rooms: Partial<Record<FacilityKey, string>> };
}
/** The progress block, created on first use (older saves do not have it). */
export function prog(save: Save): Progress {
  const s = save as Save & { progress?: Progress };
  if (!s.progress) s.progress = { xp: 0, perks: {}, trophies: [], fresh: [], counters: {}, seen: [], court: 'classic' };
  return s.progress;
}

// ---- feature unlocks -----------------------------------------------------------------
export type Feature =
  | 'roster' | 'lineup' | 'schedule' | 'standings' | 'stats' | 'news' | 'coach'
  | 'facilities' | 'staff' | 'finances' | 'trades' | 'scouting' | 'history' | 'look';
/** Career games after which each area opens anyway (a backstop: most open sooner, the first time they are any use). */
export const UNLOCK_AT: Record<Feature, number> = {
  roster: 0, lineup: 0, schedule: 0, standings: 0,
  stats: 1, news: 1, staff: 3, finances: 4, trades: 4, coach: 5, look: 5, facilities: 5, scouting: 999, history: 999,
};
/** The moment an area becomes useful: perks once there is a point to spend, buildings once you can pay for one,
 *  scouting once your draft range is taking shape, history once there is a season to look back on. */
const USEFUL: Partial<Record<Feature, (s: Save) => boolean>> = {
  coach: s => coachLevel(s) >= 2,
  look: s => coachLevel(s) >= 2,
  facilities: s => careerGames(s) >= 2 && s.credits >= 8,
  scouting: s => s.phase !== 'regular' || s.week > cal(s).deadlineWeek,
};
export const careerGames = (save: Save): number => save.coach.w + save.coach.l + save.coach.playoffW + save.coach.playoffL;
export const isUnlocked = (save: Save, f: Feature): boolean =>
  save.coach.seasons > 0 || save.phase === 'offseason' || careerGames(save) >= UNLOCK_AT[f] || (careerGames(save) >= 1 && !!USEFUL[f]?.(save));
export const gamesToUnlock = (save: Save, f: Feature): number => Math.max(0, UNLOCK_AT[f] - careerGames(save));
/** What a locked area is waiting for, in a sentence. */
export function unlockHint(save: Save, f: Feature, label: string): string {
  switch (f) {
    case 'coach': case 'look': { const n = gamesToUnlock(save, f); return `${label} opens at coach level 2, or after ${n} more game${n === 1 ? '' : 's'}.`; }
    case 'facilities': return `${label} opens when you have credits to spend.`;
    case 'scouting': return `${label} opens after the trade deadline, when you can see where you will pick.`;
    case 'history': return `${label} opens when your first season is over.`;
    default: { const n = gamesToUnlock(save, f); return `${label} opens after ${n} more game${n === 1 ? '' : 's'}.`; }
  }
}
/** The same, in a word or two for a locked tile. */
export function unlockShort(save: Save, f: Feature): string {
  switch (f) {
    case 'coach': case 'look': return 'LEVEL 2';
    case 'facilities': return 'SOON';
    case 'scouting': return 'DEADLINE';
    case 'history': return 'SEASON END';
    default: { const n = gamesToUnlock(save, f); return `${n} GAME${n === 1 ? '' : 'S'}`; }
  }
}

// ---- explainers ----------------------------------------------------------------------
/** `pages`: show one line at a time with a Next button, so nothing is a wall of text. */
export interface Tip { id: string; title: string; text: string[]; go?: string; goLabel?: string; pages?: boolean; /** A picture to show above the words. */ view?: 'stars' | 'energy' | 'cap' }
// An area opens quietly unless there is something to do in it right now; then one short card says what.
const FEATURE_TIPS: Record<Feature, Tip | null> = {
  roster: null, lineup: null, schedule: null, standings: null, stats: null, news: null, finances: null, look: null,
  coach: { id: 'u_coach', title: 'Your coach profile', text: ['Every coach level gives a perk point. Perks change how you play and run the club.'], go: 'coach', goLabel: 'Open Coach' },
  facilities: { id: 'u_facilities', title: 'Facilities', text: ['You have credits to spend. Upgrade a building: the Training Center or the Arena is a good start.'], go: 'facilities', goLabel: 'Open Facilities' },
  staff: { id: 'u_staff', title: 'Staff', text: ['Hire coordinators. Offense steadies your shot; defense helps the half you do not play.'], go: 'staff', goLabel: 'Open Staff' },
  trades: { id: 'u_trades', title: 'Trades', text: [`Other clubs will make offers now. Trades close after the deadline week.`], go: 'trades', goLabel: 'Open Trades' },
  scouting: { id: 'u_scouting', title: 'Scouting', text: ['You can see where you will pick now. Scout the prospects who should be there.'], go: 'scouting', goLabel: 'Open Scouting' },
  history: null,
};
const STEP_TIPS: Record<string, Tip> = {
  awards: { id: 'o_awards', title: 'The offseason', text: ['Six steps: awards, retirements, contracts, the draft, free agency and training camp.'] },
};
/**
 * The basics every coach should know, taught once each when they start to matter: the stars right after the
 * welcome, energy after a couple of games, the salary cap once Finances and Trades open. A coach who started
 * before these existed (or skipped past them) gets each one the next time he opens the game.
 */
export const LESSONS: { tip: Tip; when: (save: Save) => boolean }[] = [
  { when: () => true, tip: { id: 'h_ratings', title: 'Reading the stars', view: 'stars', pages: true, text: [
    'Stars show how good a player is: five is the best in the league.',
    'Tap a player to see his stars for each skill, like shooting and defense.',
    'Ceiling is how good a young player could become.',
    'On the Lineup screen, the stars by a position show how well he plays there.',
  ] } },
  { when: s => careerGames(s) >= 2 || s.coach.seasons > 0, tip: { id: 'h_energy', title: 'Energy', view: 'energy', pages: true, go: 'lineup', goLabel: 'Open Lineup', text: [
    'The bar under each starter on the Lineup screen is his energy.',
    'Heavy minutes drain it. A week of rest fills it back up.',
    'Low energy means more missed shots and more injuries.',
    'Choose how much your bench plays on the Lineup screen.',
  ] } },
  { when: s => isUnlocked(s, 'finances') || isUnlocked(s, 'trades'), tip: { id: 'h_cap', title: 'The salary cap', view: 'cap', pages: true, go: 'finances', goLabel: 'Open Finances', text: [
    `Every club has a salary cap: $${SALARY_CAP}M a year for the whole roster.`,
    'Under the cap, you can sign any free agent who fits in the space left.',
    `Over the cap, you can still re-sign your own players, up to a hard limit of $${HARD_LIMIT}M.`,
    "Over the cap, other clubs' free agents only sign for the minimum.",
    'Over the cap, a trade has to send out about as much salary as it takes back.',
  ] } },
];
/** After the first game, once: simming exists, and what it costs. */
const SIM_TIP: Tip = { id: 'u_sim', title: 'Short on time?', text: ['You can Sim a game instead of playing it, but a simmed game pays half the credits and half the XP.'] };
/**
 * What's new, for coaches who were already playing when it arrived. A new coach never sees these (they meet
 * each thing as it comes up); everyone else gets the ones they have not seen, once, a line at a time.
 * Add a line here whenever a new feature or explainer ships.
 */
export const WHATS_NEW: { id: string; text: string }[] = [
  { id: 'n_fights', text: 'Rivalry fights got real: hold your man back in time, or he is thrown out and banned up to three games.' },
  { id: 'n_finals', text: 'The Championship cannot be simmed: every game of it is yours to play.' },
  { id: 'n_marks', text: 'A yellow arrow shows who has the ball, and YOU marks your team on the score bar and before each play.' },
  { id: 'n_sleeper', text: 'Sleepers hide in the second round. Scout prospects to find them: other clubs cannot see them.' },
  { id: 'n_rooms', text: 'Facilities: open a building to walk inside. Each room changes as you upgrade, and you can paint it.' },
  { id: 'n_floor2', text: 'Club > Look: build your floor from any wood and pattern you have earned, and pick a center logo.' },
  { id: 'n_tour', text: 'World leaderboard: open a coach to tour their buildings.' },
  { id: 'n_sim', text: 'Simming a game pays half the credits and half the XP. Play the ones that matter.' },
  { id: 'n_heat', text: 'The heat meter: score and stop them to heat up. ON FIRE makes your shooters deadly.' },
  { id: 'n_crunch', text: 'Close games go live in the last two minutes: you call every trip, at both ends.' },
  { id: 'n_street2', text: 'Some summers, at training camp: an invite to a Streetball charity game on the Blacktop.' },
  { id: 'n_look', text: 'Club > Look: pick your floor and your kits. More unlock as you win.' },
  { id: 'n_trades', text: 'Trades are easier: Sell, Buy, Offers and Free Agents, with a meter for every deal.' },
  { id: 'n_draft', text: 'A draft lottery for the worst clubs, and some prospects turn out to be steals or busts.' },
  { id: 'n_jersey', text: 'When one of your long-time players retires, you choose whether to retire his number.' },
  { id: 'n_trade2', text: 'Trades: clubs over the cap can swap close salaries, and Buy > Draft picks asks for any pick.' },
  { id: 'n_hub2', text: 'A calmer team page: everything waiting on you is in one short list.' },
  { id: 'n_paper', text: 'The news is a weekly paper now: League > News, with older editions a tap back.' },
  { id: 'n_legacy', text: 'Your coach has a legacy now: milestones and a rank, under History > Coach.' },
  { id: 'n_jobs', text: 'Now and then, after a good season, another club calls. You can always stay.' },
  { id: 'n_events', text: 'Locker-room choices now show what they do, and the risky ones can really cost you.' },
  { id: 'n_me', text: 'Your name now carries over to every new game. Change it any time in Settings.' },
  { id: 'n_greats', text: 'All-time rankings: the greatest players ever and the career leaders, under History, Records.' },
  { id: 'n_era', text: 'An all-time great retiring gets a farewell, and the league throws a party for its big birthdays.' },
  { id: 'n_chase', text: 'Milestone chase: play the night a player reaches a big career number. Ring night follows a title.' },
  { id: 'n_invite', text: 'Summer invites: most summers, someone asks your club to come and play. Say yes at camp.' },
  { id: 'n_jobs2', text: 'Job offers come with perks: better buildings and pay, or a bonus and a pick. Weak-club titles count more.' },
  { id: 'n_coy', text: 'Coach of the Year: won by doing more with less. Beat expectations and build well to win it.' },
  { id: 'n_walkout', text: 'Leaving a game partway now counts: it is finished without you, and a loss if you were behind.' },
  { id: 'n_board', text: 'The world leaderboard: see how your best career ranks against every coach. Find it on the title screen.' },
  { id: 'n_moves', text: 'Players move like players now: passes, catches, layups, steals, blocks, and a fist pump after a bucket.' },
];
const WHATS_NEW_TIP = 'whatsnew';
const WELCOME: Tip = {
  id: 'welcome', title: 'Welcome, Coach',
  text: ['You play the big moments of every game. Press PLAY for your first one.'],
};
/** A brand-new coach has to finish the controls tutorial before anything else. */
export const tutorialNeeded = (save: Save): boolean =>
  save.coach.seasons === 0 && careerGames(save) === 0 && !save.fired && save.schedule.length > 0 && !prog(save).seen.includes('practice_done');
/** The next explainer the player should see, or null. Purely derived from the save. */
export function nextTip(save: Save): Tip | null {
  const seen = prog(save).seen;
  if (tutorialNeeded(save)) return null; // the tutorial comes first
  if (!seen.includes('welcome')) return WELCOME;
  const fresh = WHATS_NEW.filter(n => !seen.includes(n.id));
  if (fresh.length) return { id: WHATS_NEW_TIP, title: "What's new", text: fresh.map(n => n.text), pages: true };
  for (const l of LESSONS) if (!seen.includes(l.tip.id) && l.when(save)) return l.tip;
  if (save.phase === 'offseason' && save.offseason) {
    const t = STEP_TIPS[save.offseason.step];
    if (t && !seen.includes(t.id)) return t;
    return null;
  }
  if (careerGames(save) >= 1 && save.phase !== 'offseason' && !seen.includes(SIM_TIP.id)) return SIM_TIP;
  for (const f of Object.keys(FEATURE_TIPS) as Feature[]) {
    const t = FEATURE_TIPS[f];
    if (t && !seen.includes(t.id) && isUnlocked(save, f)) {
      // a coach who is past his first season has seen it all
      if (save.coach.seasons > 0) { seen.push(t.id); continue; }
      return t;
    }
  }
  return null;
}
export function markTip(save: Save, id: string): void {
  const s = prog(save).seen;
  // a new coach meets everything as it comes, so the what's-new list is already old news; and once
  // read, it is read (the sim line in it covers the sim card too)
  const also = id === 'welcome' || id === WHATS_NEW_TIP ? [...WHATS_NEW.map(n => n.id), ...(id === WHATS_NEW_TIP ? [SIM_TIP.id] : [])] : [];
  for (const x of [id, ...also]) if (x !== WHATS_NEW_TIP && !s.includes(x)) s.push(x);
}

// ---- adaptive difficulty ---------------------------------------------------------------
/** Share of key moments the game steers you toward scoring in. */
const DDA_TARGET = 0.5;
/** How hard the court plays right now: 1 is the baseline, higher is harder. Adapts every game. */
export const challenge = (save: Save): number => (prog(save) as Progress & { dda?: number }).dda ?? 1;
/** After a hand-played game: scoring in most of your moments makes the next game harder, and the reverse. */
export function adaptChallenge(save: Save, scored: number, moments: number): void {
  if (moments < 4) return;
  const p = prog(save) as Progress & { dda?: number };
  const gap = scored / moments - DDA_TARGET;
  // it eases off quickly for someone who is struggling, and tightens a little faster for someone cruising
  const step = gap * 0.9 * (gap < -0.15 ? 1.3 : gap > 0.2 ? 1.25 : 1);
  p.dda = clamp((p.dda ?? 1) + step, CHALLENGE_MIN, 2.6);
}
/** The gentlest and the starting setting: a new coach begins below the baseline and it finds his level. */
export const CHALLENGE_MIN = 0.65, CHALLENGE_START = 0.85;
export function startChallenge(save: Save): void { (prog(save) as Progress & { dda?: number }).dda = CHALLENGE_START; }

// ---- coach's tips after a rough game ------------------------------------------------------
export interface MomentStats { moments: number; scored: number; turnovers: number; wayOff: number; shotClock: number; fakes: number; passes: number }
/** Up to two concrete pointers for someone who struggled in the moments he played. Empty when he did fine. */
export function coachTips(st: MomentStats, difficulty: string, challengeNow: number, desktop = false): string[] {
  if (st.moments < 4 || st.scored / st.moments >= 0.4) return [];
  // the same advice, in the words of the device he is playing on
  const w = desktop
    ? { shoot: 'Hold SPACE', pass: 'press the number of an open teammate (green)', cross: 'press SHIFT while moving sideways', passTo: 'Press the number of a teammate shown in green', fake: 'tap SPACE', drive: 'Run at the basket' }
    : { shoot: 'Hold SHOOT', pass: 'tap an open teammate (the green label)', cross: 'flick sideways', passTo: 'Tap a teammate with a green label', fake: 'tap SHOOT', drive: 'Drag toward the basket' };
  const tips: [number, string][] = [];
  if (st.wayOff >= 2) tips.push([st.wayOff * 2, `Your shots are leaving early. ${w.shoot}, watch the crosshair swing, and let go only when it is over the rim.`]);
  if (st.turnovers >= 2) tips.push([st.turnovers * 2.2, `You are losing the ball. Do not dribble into a defender: ${w.pass} before he reaches you, or ${w.cross} to get past.`]);
  if (st.shotClock >= 1) tips.push([st.shotClock * 3, 'The shot clock is beating you. Nothing open after a few seconds? Pass, and shoot from there.']);
  if (st.passes === 0) tips.push([2, `You never passed. ${w.passTo}: he gets a moment before his defender arrives.`]);
  if (st.fakes === 0 && st.wayOff + st.turnovers >= 2) tips.push([1.5, `Try a pump fake: ${w.fake} with a defender on you. If he jumps, you are open.`]);
  tips.push([1, `Closer is easier. ${w.drive} and keep going: near the rim he scores by himself.`]);
  const out = tips.sort((a, b) => b[0] - a[0]).slice(0, 2).map(t => t[1]);
  if (difficulty !== 'easy' && challengeNow <= CHALLENGE_MIN + 0.05) out.push('Still tough? Settings has a Rookie difficulty with a steadier crosshair and slower defenders.');
  return out;
}

// ---- first-season checklist --------------------------------------------------------------
export interface Step { id: string; text: string; why: string; go: string; done: boolean }
const bump = (save: Save, key: string): void => { const c = prog(save).counters; c[key] = (c[key] ?? 0) + 1; };
/** Record that the player has done something the checklist cares about. */
export const note = (save: Save, key: 'facility' | 'hire' | 'train' | 'scout' | 'sign'): void => bump(save, key);
/** What a new coach should do next, in order. Empty once everything is done or after the first season. */
export function checklist(save: Save): Step[] {
  if (save.coach.seasons > 0) return [];
  const p = prog(save), c = p.counters, seen = (id: string) => p.seen.includes(id);
  const games = careerGames(save);
  const all: (Step & { when: boolean })[] = [
    { id: 'practice', text: 'Learn the controls', why: 'Ten quick drills, from moving and shooting to free throws and rebounds.', go: 'practice', done: seen('practice_done'), when: true },
    { id: 'roster', text: 'Meet your players', why: 'Tap anyone for his star ratings. Stars decide who should shoot, handle and finish.', go: 'roster', done: seen('v_roster'), when: true },
    { id: 'lineup', text: 'Check your starting five', why: 'Your best five should start. Tap two players to swap them.', go: 'lineup', done: seen('v_lineup'), when: true },
    { id: 'game1', text: 'Play your first game', why: 'Press PLAY above. You take the key moments; what you do in them swings the rest of the game.', go: '', done: games >= 1, when: true },
    { id: 'captain', text: 'Name a team captain', why: 'Open a player and tap Make Captain. A captain steadies morale after losses.', go: 'roster', done: save.captainId !== null, when: games >= 1 },
    { id: 'facility', text: 'Upgrade or maintain a facility', why: 'Spend the credits you earn. Start with the Training Center or the Arena.', go: 'facilities', done: (c.facility ?? 0) > 0, when: isUnlocked(save, 'facilities') },
    { id: 'coachperk', text: 'Spend a perk point', why: 'Each coach level gives one. Perks change how you play and run the club.', go: 'coach', done: perkPointsSpent(save) > 0, when: isUnlocked(save, 'coach') && coachLevel(save) >= 2 },
    { id: 'hire', text: 'Hire a coordinator', why: 'An offensive coordinator steadies your crosshair; a defensive one helps the simulated defense.', go: 'staff', done: (c.hire ?? 0) > 0, when: isUnlocked(save, 'staff') },
    { id: 'train', text: 'Level up a player', why: 'Your players earn XP in games. When one levels up, open him and choose which rating improves.', go: 'roster', done: (c.train ?? 0) > 0, when: games >= 2 },
    { id: 'money', text: 'Look at your finances', why: 'Salaries, the cap, how much room you have, and whose contract is about to run out.', go: 'finances', done: seen('v_finances'), when: isUnlocked(save, 'finances') },
    { id: 'trade', text: 'Browse trades and free agents', why: 'See what other teams would give you, or sign someone who is unattached.', go: 'trades', done: seen('v_trades'), when: isUnlocked(save, 'trades') },
    { id: 'scout', text: 'Scout a draft prospect', why: 'A report shows his true ratings and how good he could become.', go: 'scouting', done: (c.scout ?? 0) > 0, when: isUnlocked(save, 'scouting') },
  ];
  return all.filter(s => s.when).map(({ when: _w, ...s }) => s);
}

// ---- levels --------------------------------------------------------------------------
export const MAX_LEVEL = 20;
/** Total XP needed to reach a level. */
export const xpFor = (level: number): number => Math.round(40 * (level - 1) * (level + 2));
export function levelOf(xp: number): number {
  let l = 1;
  while (l < MAX_LEVEL && xp >= xpFor(l + 1)) l++;
  return l;
}
export const coachLevel = (save: Save): number => levelOf(prog(save).xp);
export const RANKS = ['Rookie Coach', 'Assistant', 'Bench Boss', 'Tactician', 'Play Caller', 'Floor General', 'Strategist', 'Mastermind', 'Franchise Builder', 'Legend'];
export const rankName = (level: number): string => RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 2))];

// ---- perks ---------------------------------------------------------------------------
export interface Perk { id: string; name: string; desc: string; max: number; level: number; group: 'Court' | 'Club' }
export const PERKS: Perk[] = [
  { id: 'shooting', name: 'Shooting Coach', desc: 'Your crosshair swings 7% less per rank.', max: 3, level: 1, group: 'Court' },
  { id: 'handles', name: 'Ball-Handling Drills', desc: 'Crossovers work more often and defenders strip you less (6% per rank).', max: 3, level: 1, group: 'Court' },
  { id: 'passing', name: 'Playmaker', desc: 'Passes are 8% faster and harder to intercept per rank.', max: 2, level: 2, group: 'Court' },
  { id: 'rim', name: 'Rim Attack', desc: 'Layups and dunks go in 4% more often per rank.', max: 2, level: 3, group: 'Court' },
  { id: 'clutch', name: 'Clutch Play-Caller', desc: 'You play two more possessions per game per rank.', max: 2, level: 5, group: 'Court' },
  { id: 'film', name: 'Film Room', desc: 'Your simulated defense plays as if the coordinator had an extra half star per rank.', max: 2, level: 4, group: 'Court' },
  { id: 'gate', name: 'Box Office', desc: 'Home games pay 25% more gate credits per rank.', max: 2, level: 1, group: 'Club' },
  { id: 'scout', name: 'Talent Scout', desc: 'Three more scouting reports every season per rank.', max: 2, level: 2, group: 'Club' },
  { id: 'negotiator', name: 'Negotiator', desc: 'Your own players ask for 5% less when re-signing, per rank.', max: 3, level: 3, group: 'Club' },
  { id: 'develop', name: 'Player Development', desc: 'Training-camp rating upgrades cost 1 credit less (never below 1).', max: 1, level: 4, group: 'Club' },
  { id: 'trust', name: 'Owner\'s Trust', desc: 'Losses cost 20% less owner approval per rank.', max: 2, level: 5, group: 'Club' },
  { id: 'locker', name: 'Locker Room', desc: 'Losses hurt team morale half as much.', max: 1, level: 6, group: 'Club' },
];
export const perk = (save: Save, id: string): number => prog(save).perks[id] ?? 0;
export const perkPointsSpent = (save: Save): number => Object.values(prog(save).perks).reduce((s, v) => s + v, 0);
/** One point per level gained. */
export const perkPoints = (save: Save): number => coachLevel(save) - 1 - perkPointsSpent(save);
export function buyPerk(save: Save, id: string): string | null {
  const p = PERKS.find(x => x.id === id);
  if (!p) return 'Unknown perk.';
  if (coachLevel(save) < p.level) return `Needs coach level ${p.level}.`;
  if (perk(save, id) >= p.max) return 'Already at the top rank.';
  if (perkPoints(save) <= 0) return 'No perk points. Level up to earn one.';
  prog(save).perks[id] = perk(save, id) + 1;
  return null;
}
/** Multiplier on what the user's own players ask for when re-signing (perk: Negotiator). */
export const resignDiscount = (save: Save): number => 1 - 0.05 * perk(save, 'negotiator');

// ---- trophies ------------------------------------------------------------------------
export interface Trophy { id: string; name: string; desc: string; credits: number; test: (save: Save, c: Record<string, number>) => boolean }
const me = (save: Save) => save.teams[save.userTeamId];
const myHist = (save: Save) => save.history.filter(h => h.userPlayoff !== undefined);
export const TROPHIES: Trophy[] = [
  { id: 'first_win', name: 'On the Board', desc: 'Win your first game.', credits: 2, test: s => s.coach.w + s.coach.playoffW >= 1 },
  { id: 'dunk1', name: 'Above the Rim', desc: 'Throw down a dunk yourself.', credits: 2, test: (_s, c) => (c.dunk ?? 0) >= 1 },
  { id: 'dunk25', name: 'Dunk Contest', desc: '25 dunks in your career.', credits: 5, test: (_s, c) => (c.dunk ?? 0) >= 25 },
  { id: 'perfect10', name: 'Pure Stroke', desc: '10 perfect releases.', credits: 3, test: (_s, c) => (c.perfect ?? 0) >= 10 },
  { id: 'perfect100', name: 'Automatic', desc: '100 perfect releases.', credits: 8, test: (_s, c) => (c.perfect ?? 0) >= 100 },
  { id: 'three50', name: 'Bombs Away', desc: 'Make 50 threes yourself.', credits: 5, test: (_s, c) => (c.three ?? 0) >= 50 },
  { id: 'ankles10', name: 'Ankle Collector', desc: 'Shake 10 defenders with a crossover.', credits: 3, test: (_s, c) => (c.ankles ?? 0) >= 10 },
  { id: 'andone5', name: 'And the Foul', desc: 'Five and-ones.', credits: 3, test: (_s, c) => (c.andone ?? 0) >= 5 },
  { id: 'three_champ', name: 'Splash Champion', desc: 'Win the All-Star three-point contest.', credits: 3, test: (_s, c) => (c.three_win ?? 0) >= 1 },
  { id: 'dunk_champ', name: 'Rim Rocker', desc: 'Win the All-Star dunk contest.', credits: 3, test: (_s, c) => (c.dunk_win ?? 0) >= 1 },
  { id: 'buzzer', name: 'Ice Water', desc: 'Hit a buzzer-beater.', credits: 5, test: (_s, c) => (c.buzzer ?? 0) >= 1 },
  { id: 'blowout', name: 'No Mercy', desc: 'Win a game by 30 or more.', credits: 3, test: (_s, c) => (c.blowout ?? 0) >= 1 },
  { id: 'bigGame', name: 'Takeover', desc: 'One of your players scores 40 in a game.', credits: 4, test: (_s, c) => (c.big40 ?? 0) >= 1 },
  { id: 'streak', name: 'Heating Up', desc: 'Win six in a row.', credits: 4, test: s => me(s).record.streak >= 6 },
  { id: 'wins25', name: 'Quarter Century', desc: '25 career wins.', credits: 4, test: s => s.coach.w >= 25 },
  { id: 'wins100', name: 'Century Club', desc: '100 career wins.', credits: 8, test: s => s.coach.w >= 100 },
  { id: 'wins500', name: 'Institution', desc: '500 career wins.', credits: 20, test: s => s.coach.w >= 500 },
  { id: 'playoffs', name: 'Dancing', desc: 'Make the playoffs.', credits: 4, test: s => myHist(s).some(h => h.userPlayoff !== 'none') || !!s.playoffs?.series.some(x => x.highId === s.userTeamId || x.lowId === s.userTeamId) },
  { id: 'series', name: 'Moving On', desc: 'Win a playoff round.', credits: 5, test: s => myHist(s).some(h => h.userPlayoff === 'SF' || h.userPlayoff === 'F' || h.userPlayoff === 'champ') },
  { id: 'title', name: 'Champions', desc: 'Win the championship.', credits: 12, test: s => s.coach.titles >= 1 },
  { id: 'repeat', name: 'Back to Back', desc: 'Win two titles in a row.', credits: 15, test: s => { const h = myHist(s); return h.length >= 2 && h[h.length - 1].userPlayoff === 'champ' && h[h.length - 2].userPlayoff === 'champ'; } },
  { id: 'dynasty', name: 'Dynasty', desc: 'Win five championships.', credits: 30, test: s => s.coach.titles >= 5 },
  { id: 'mvp', name: 'Star Maker', desc: 'Coach the league MVP.', credits: 6, test: s => s.history.some(h => h.mvp && h.mvp.teamId === h.userTeamId) },
  { id: 'trade', name: 'Wheeler-Dealer', desc: 'Make a trade.', credits: 2, test: (_s, c) => (c.trade ?? 0) >= 1 },
  { id: 'staff5', name: 'Brain Trust', desc: 'Employ a five-star coordinator.', credits: 5, test: s => (me(s).staff.oc?.stars ?? 0) >= 5 || (me(s).staff.dc?.stars ?? 0) >= 5 },
  { id: 'fac3', name: 'Building Something', desc: 'Every facility at level 3 or better.', credits: 6, test: s => FACILITY_KEYS.every(k => me(s).facilities[k].level >= 3) },
  { id: 'fac5', name: 'State of the Art', desc: 'Take a facility to level 5.', credits: 8, test: s => FACILITY_KEYS.some(k => me(s).facilities[k].level >= 5) },
  { id: 'star', name: 'Franchise Player', desc: 'Have a five-star player on your roster.', credits: 4, test: s => me(s).roster.some(id => ovr(s.players[id]) >= 92) },
  { id: 'hof', name: 'Immortal', desc: 'Send one of your players to the Hall of Fame.', credits: 8, test: s => s.hallOfFame.some(h => s.coach.stops.some(st => st.teamId === h.teamId)) },
  { id: 'fans', name: 'Sold Out', desc: 'Fan support at 90 or more.', credits: 4, test: s => s.fans >= 90 },
  { id: 'second_act', name: 'Second Act', desc: 'Win a title with a second club.', credits: 15, test: s => s.coach.stops.filter(st => st.titles >= 1).length >= 2 },
  { id: 'rebuild', name: 'Redemption', desc: 'Win a title after being fired.', credits: 15, test: s => s.coach.fired >= 1 && s.coach.stops.length > 1 && s.coach.stops[s.coach.stops.length - 1].titles >= 1 },
  { id: 'level10', name: 'Old Hand', desc: 'Reach coach level 10.', credits: 10, test: s => coachLevel(s) >= 10 },
];
/** Award any trophies newly earned. Returns their ids. */
export function checkTrophies(save: Save): string[] {
  const p = prog(save);
  const got: string[] = [];
  for (const t of TROPHIES) {
    if (p.trophies.includes(t.id)) continue;
    let ok = false;
    try { ok = t.test(save, p.counters); } catch { ok = false; }
    if (!ok) continue;
    p.trophies.push(t.id); p.fresh.push(t.id); got.push(t.id);
    save.credits += t.credits;
    p.xp += 40;
  }
  return got;
}

// ---- court styles and kits -----------------------------------------------------------
/** How a floor is laid beyond its wood colour. Plain data: the renderer draws it. */
export interface FloorDesign { floor?: 'planks' | 'parquet' | 'asphalt' | 'neon'; twoTone?: boolean; stripes?: boolean; logo?: string }
export interface CourtStyle { id: string; name: string; wood: string; wood2: string; grain: string; how: string; ok: (save: Save) => boolean; design?: FloorDesign }
const MAPLE = { wood: '#d9a066', wood2: '#cf955a', grain: '#b97f47' };
const HONEY = { wood: '#e8bd72', wood2: '#deb064', grain: '#c0924a' };
const rivalWins = (s: Save): number => prog(s).counters.rivalWins ?? 0;
/** The Support Pack is owned on this device (set by the app at start-up): its courts and kits are open. */
let supporter = false;
export const setSupporter = (on: boolean): void => { supporter = on; };
export const isSupporter = (): boolean => supporter;
const PACK = 'Support Pack.';

export const COURTS: CourtStyle[] = [
  { id: 'classic', name: 'Classic Maple', ...MAPLE, how: 'Yours from day one.', ok: () => true },
  { id: 'twotone', name: 'Two-Tone Maple', ...MAPLE, how: 'Reach coach level 2.', ok: s => coachLevel(s) >= 2, design: { twoTone: true } },
  { id: 'honey', name: 'Honey Oak', ...HONEY, how: 'Reach coach level 3.', ok: s => coachLevel(s) >= 3 },
  { id: 'stripes', name: 'Seventies Stripes', ...HONEY, how: 'Finish 2 seasons.', ok: s => s.coach.seasons >= 2, design: { stripes: true } },
  { id: 'slate', name: 'Slate', wood: '#4a5068', wood2: '#434960', grain: '#343a50', how: 'Reach coach level 5.', ok: s => coachLevel(s) >= 5 },
  { id: 'walnut', name: 'Dark Walnut', wood: '#8a5a3c', wood2: '#7e5035', grain: '#63402b', how: 'Earn 6 trophies.', ok: s => prog(s).trophies.length >= 6 },
  { id: 'parquet', name: 'Garden Parquet', wood: '#c98e55', wood2: '#b97f47', grain: '#8f5e33', how: 'Win 5 playoff games.', ok: s => s.coach.playoffW >= 5, design: { floor: 'parquet' } },
  { id: 'neon', name: 'Night Court', ...MAPLE, how: 'Reach coach level 7.', ok: s => coachLevel(s) >= 7, design: { floor: 'neon', twoTone: true } },
  { id: 'blacktop', name: 'The Blacktop', ...MAPLE, how: 'Earn 10 trophies.', ok: s => prog(s).trophies.length >= 10, design: { floor: 'asphalt' } },
  { id: 'beach', name: 'Boardwalk', wood: '#e9d8a6', wood2: '#e0cd96', grain: '#c7b27a', how: 'Earn 15 trophies.', ok: s => prog(s).trophies.length >= 15 },
  { id: 'gold', name: 'Champions\' Gold', wood: '#e6b422', wood2: '#d9a81c', grain: '#b88a12', how: 'Win a championship.', ok: s => s.coach.titles >= 1 },
  // the Support Pack's floors
  { id: 'royal', name: 'Royal Purple', wood: '#4b3576', wood2: '#433069', grain: '#33244f', how: PACK, ok: () => supporter, design: { stripes: true } },
  { id: 'ice', name: 'Ice Palace', wood: '#cfe3ee', wood2: '#c3d9e6', grain: '#a7c2d2', how: PACK, ok: () => supporter, design: { twoTone: true } },
  { id: 'sunset', name: 'Sunset Parquet', wood: '#e08a4c', wood2: '#d47d40', grain: '#a85a2a', how: PACK, ok: () => supporter, design: { floor: 'parquet' } },
];
export const courtStyle = (save: Save): CourtStyle => {
  const p = prog(save);
  if (p.court === 'custom' && p.floor) return customCourt(p.floor.wood, p.floor.pattern);
  const c = COURTS.find(x => x.id === p.court);
  return c && c.ok(save) ? c : COURTS[0];
};

// ---- your own floor: any wood you have earned with any pattern you have earned ----------------
export type PatternId = 'planks' | 'twotone' | 'stripes' | 'parquet' | 'asphalt' | 'neon';
export const PATTERNS: { id: PatternId; name: string; design: FloorDesign; wood: boolean }[] = [
  { id: 'planks', name: 'Plain boards', design: {}, wood: true },
  { id: 'twotone', name: 'Two-tone', design: { twoTone: true }, wood: true },
  { id: 'stripes', name: 'Stripes', design: { stripes: true }, wood: true },
  { id: 'parquet', name: 'Parquet', design: { floor: 'parquet' }, wood: true },
  { id: 'asphalt', name: 'Blacktop', design: { floor: 'asphalt' }, wood: false },
  { id: 'neon', name: 'Night', design: { floor: 'neon', twoTone: true }, wood: false },
];
export const patternOf = (c: CourtStyle): PatternId => {
  const d = c.design ?? {};
  return d.floor === 'parquet' || d.floor === 'asphalt' || d.floor === 'neon' ? d.floor : d.stripes ? 'stripes' : d.twoTone ? 'twotone' : 'planks';
};
/** The woods: one per distinct finish among the floors (the street and night courts have none). */
export const WOODS: { id: string; name: string }[] = [
  { id: 'classic', name: 'Maple' }, { id: 'honey', name: 'Honey Oak' }, { id: 'slate', name: 'Slate' }, { id: 'walnut', name: 'Walnut' },
  { id: 'parquet', name: 'Garden' }, { id: 'beach', name: 'Boardwalk' }, { id: 'gold', name: 'Gold' },
  { id: 'royal', name: 'Royal Purple' }, { id: 'ice', name: 'Ice' }, { id: 'sunset', name: 'Sunset' },
];
const sameWood = (a: CourtStyle, b: CourtStyle): boolean => a.wood === b.wood && a.grain === b.grain;
const woodCourt = (id: string): CourtStyle => COURTS.find(c => c.id === id) ?? COURTS[0];
/** A wood is yours once any floor in that wood is. */
export const woodOk = (save: Save, id: string): boolean => {
  const w = woodCourt(id);
  return COURTS.some(c => sameWood(c, w) && (c.design?.floor ?? 'planks') !== 'asphalt' && c.design?.floor !== 'neon' && c.ok(save));
};
/** A pattern is yours once any floor with it is. */
export const patternOk = (save: Save, id: PatternId): boolean => id === 'planks' || COURTS.some(c => patternOf(c) === id && c.ok(save));
export function customCourt(wood: string, pattern: PatternId): CourtStyle {
  const w = woodCourt(wood), pt = PATTERNS.find(x => x.id === pattern) ?? PATTERNS[0];
  return { id: 'custom', name: pt.wood ? `${WOODS.find(x => x.id === wood)?.name ?? 'Maple'}, ${pt.name.toLowerCase()}` : pt.name === 'Night' ? 'Night Court' : 'The Blacktop', wood: w.wood, wood2: w.wood2, grain: w.grain, how: 'Your own.', ok: () => true, design: { ...pt.design } };
}
/** The wood and pattern a floor is made of. */
export function floorParts(c: CourtStyle): { wood: string; pattern: PatternId } {
  const pattern = patternOf(c);
  const w = WOODS.find(x => sameWood(woodCourt(x.id), c));
  return { wood: w?.id ?? 'classic', pattern };
}
/** The finished floor that is exactly this wood and pattern, if there is one (the street and night courts match on pattern). */
export function presetFor(wood: string, pattern: PatternId): CourtStyle | undefined {
  const pt = PATTERNS.find(x => x.id === pattern);
  return COURTS.find(c => patternOf(c) === pattern && (!pt?.wood || sameWood(c, woodCourt(wood))));
}
/** What earns a wood or a pattern: the first floor that has it. */
export const woodHow = (id: string): string => COURTS.find(c => sameWood(c, woodCourt(id)) && c.design?.floor !== 'asphalt' && c.design?.floor !== 'neon')?.how ?? '';
export const patternHow = (id: PatternId): string => COURTS.find(c => patternOf(c) === id)?.how ?? '';
/** The floor as wood and pattern (what the picker shows), and its name. */
export const myFloor = (save: Save): { wood: string; pattern: PatternId } => { const p = prog(save); return p.court === 'custom' && p.floor ? p.floor : floorParts(courtStyle(save)); };
export const floorName = (wood: string, pattern: PatternId): string => presetFor(wood, pattern)?.name ?? customCourt(wood, pattern).name;
/** Free to use: a finished floor you have earned, or one you have laid before. */
export function floorFree(save: Save, wood: string, pattern: PatternId): boolean {
  const pre = presetFor(wood, pattern);
  return (!!pre && pre.ok(save)) || (prog(save).laid ?? []).includes(`${wood}:${pattern}`);
}
/** What the floor crew charges to lay a floor you put together (once: after that it is yours). */
export const FLOOR_COST = 4;
export function setFloor(save: Save, wood: string, pattern: PatternId): string | null {
  const pt = PATTERNS.find(x => x.id === pattern);
  if (!pt) return 'No such pattern.';
  if (pt.wood && !woodOk(save, wood)) return `That wood is still locked. ${woodHow(wood)}`.trim();
  if (!patternOk(save, pattern)) return `That pattern is still locked. ${patternHow(pattern)}`.trim();
  const p = prog(save), now = myFloor(save);
  if (now.pattern === pattern && (!pt.wood || now.wood === wood)) return 'That is the floor you have.';
  if (!floorFree(save, wood, pattern)) {
    if (save.credits < FLOOR_COST) return `Needs ${FLOOR_COST} credits.`;
    save.credits -= FLOOR_COST;
    p.laid = [...(p.laid ?? []), `${wood}:${pattern}`];
  }
  const pre = presetFor(wood, pattern);
  if (pre && pre.ok(save)) { p.court = pre.id; delete p.floor; } else { p.court = 'custom'; p.floor = { wood, pattern }; }
  return null;
}

// ---- the center-court logo ------------------------------------------------------------------
export interface LogoStyle { id: string; name: string; cost: number; how?: string; ok: (save: Save) => boolean }
export const LOGOS: LogoStyle[] = [
  { id: 'letters', name: 'Letters', cost: 0, ok: () => true },
  { id: 'star', name: 'Star', cost: 3, ok: () => true },
  { id: 'flame', name: 'Flame', cost: 3, ok: () => true },
  { id: 'bolt', name: 'Lightning', cost: 3, ok: () => true },
  { id: 'ball', name: 'Ball', cost: 3, ok: () => true },
  { id: 'shield', name: 'Shield', cost: 4, ok: () => true },
  { id: 'diamond', name: 'Diamond', cost: 4, ok: () => true },
  { id: 'crown', name: 'Crown', cost: 5, how: 'Win a championship.', ok: s => s.coach.titles >= 1 },
];
export const logoOwned = (save: Save, id: string): boolean => id === 'letters' || (prog(save).logos ?? []).includes(id);
export const logoChoice = (save: Save): string => { const l = prog(save).logo ?? 'letters'; return logoOwned(save, l) ? l : 'letters'; };
/** Put a logo in the center circle, buying it first if it is new. */
export function pickLogo(save: Save, id: string): string | null {
  const l = LOGOS.find(x => x.id === id);
  if (!l) return 'No such logo.';
  const p = prog(save);
  if (!logoOwned(save, id)) {
    if (!l.ok(save)) return `Locked. ${l.how ?? ''}`.trim();
    if (save.credits < l.cost) return `Needs ${l.cost} credits.`;
    save.credits -= l.cost;
    p.logos = [...(p.logos ?? []), id];
  }
  p.logo = id;
  return null;
}

// ---- how the buildings are painted inside ---------------------------------------------------
export interface DecorStyle { id: string; name: string; cost: number }
export const DECORS: DecorStyle[] = [
  { id: 'auto', name: 'As built', cost: 0 },
  { id: 'team', name: 'Club colors', cost: 3 },
  { id: 'classic', name: 'Cream', cost: 3 },
  { id: 'retro', name: 'Seventies', cost: 4 },
  { id: 'dark', name: 'Midnight', cost: 4 },
  { id: 'marble', name: 'Marble', cost: 6 },
];
export const decorOwned = (save: Save, id: string): boolean => id === 'auto' || (prog(save).decor?.owned ?? []).includes(id);
export const decorOf = (save: Save, k: FacilityKey): string => { const d = prog(save).decor?.rooms[k] ?? 'auto'; return decorOwned(save, d) ? d : 'auto'; };
/** Paint a building in a style, buying the style first if it is new (then it is free for every building). */
export function pickDecor(save: Save, k: FacilityKey, id: string): string | null {
  const d = DECORS.find(x => x.id === id);
  if (!d) return 'No such style.';
  const p = prog(save);
  p.decor ??= { owned: [], rooms: {} };
  if (!decorOwned(save, id)) {
    if (save.credits < d.cost) return `Needs ${d.cost} credits.`;
    save.credits -= d.cost;
    p.decor.owned.push(id);
  }
  p.decor.rooms[k] = id;
  return null;
}
/** The floors other clubs play on: the plainer ones, picked once per club. */
const CLUB_FLOORS = ['classic', 'twotone', 'honey', 'walnut', 'parquet', 'twotone', 'classic', 'slate'];
/** Everything the renderer needs for a club's home floor: the wood, the pattern, its name on the floor. */
export function courtFor(save: Save, teamId: number, style?: CourtStyle): { wood: { wood: string; wood2: string; grain: string }; design: FloorDesign & { wordmark?: { name: string; abbr: string } } } {
  const t = save.teams[teamId];
  const mine = teamId === save.userTeamId;
  const c = style ?? (mine ? courtStyle(save) : COURTS.find(x => x.id === CLUB_FLOORS[teamId % CLUB_FLOORS.length])!);
  const named = mine ? prog(save).floorName !== false : true;
  const logo = mine ? logoChoice(save) : 'letters';
  return { wood: c, design: { ...c.design, ...(named && t ? { wordmark: { name: t.name, abbr: t.abbr } } : {}), ...(logo !== 'letters' ? { logo } : {}) } };
}

export interface KitStyle { id: string; name: string; how: string; ok: (save: Save) => boolean; colors: (c: { primary: string; secondary: string }) => { primary: string; secondary: string } }
export const KITS: KitStyle[] = [
  { id: 'home', name: 'Home', how: 'Yours from day one.', ok: () => true, colors: c => c },
  { id: 'white', name: 'Away Whites', how: 'Yours from day one.', ok: () => true, colors: c => ({ primary: '#f4f4f4', secondary: c.primary }) },
  { id: 'swap', name: 'Color Swap', how: 'Yours from day one.', ok: () => true, colors: c => ({ primary: c.secondary, secondary: c.primary }) },
  { id: 'throwback', name: 'Throwback', how: 'Reach coach level 4.', ok: s => coachLevel(s) >= 4, colors: () => ({ primary: '#efe3c2', secondary: '#7a3b1e' }) },
  { id: 'city', name: 'City Blackout', how: 'Beat your rival 3 times.', ok: s => rivalWins(s) >= 3, colors: c => ({ primary: '#1d1a24', secondary: c.secondary }) },
  // the Support Pack's kits
  { id: 'supgold', name: 'Supporter Gold', how: PACK, ok: () => supporter, colors: () => ({ primary: '#ffd23c', secondary: '#14121f' }) },
  { id: 'retroteal', name: 'Retro Teal', how: PACK, ok: () => supporter, colors: () => ({ primary: '#2ec4b6', secondary: '#ff8a3c' }) },
  { id: 'galaxy', name: 'Galaxy', how: PACK, ok: () => supporter, colors: () => ({ primary: '#3b2a5a', secondary: '#8fd3ff' }) },
];
export type KitSlot = 'home' | 'away' | 'rival';
export const kitChoice = (save: Save): { home: string; away: string; rival: string | null } => prog(save).kits ?? { home: 'home', away: 'home', rival: null };
const kitById = (save: Save, id: string | null): KitStyle | null => { const k = KITS.find(x => x.id === id); return k && k.ok(save) ? k : null; };
/** The colours the user's club wears in a game: the rival kit when it is set and this is the rival, else home or road. */
export function myKit(save: Save, home: boolean, rivalGame: boolean): { primary: string; secondary: string } {
  const ch = kitChoice(save), team = save.teams[save.userTeamId];
  const k = (rivalGame ? kitById(save, ch.rival) : null) ?? kitById(save, home ? ch.home : ch.away) ?? KITS[0];
  return k.colors(team.colors);
}

// ---- XP from games -------------------------------------------------------------------
export interface GameProgress { xp: number; levelUp: number | null; trophies: string[] }
/** Call once per user game (hand-played or simmed). `scale` shrinks routine XP in long seasons. */
export function gameProgress(save: Save, result: GameResult, highlights: string[], playoff: boolean, scale: number): GameProgress {
  const p = prog(save);
  const home = result.homeId === save.userTeamId;
  const mine = home ? result.homeScore : result.awayScore, theirs = home ? result.awayScore : result.homeScore;
  const won = mine > theirs;
  const before = levelOf(p.xp);
  let xp = (won ? (playoff ? 45 : 28) : 10) * scale;
  // plays you made yourself are always worth full XP
  const worth: Record<string, number> = { dunk: 3, three: 2, perfect: 2, ankles: 2, andone: 3, buzzer: 15, oreb: 1, putback: 3 };
  for (const h of highlights) { xp += worth[h] ?? 0; p.counters[h] = (p.counters[h] ?? 0) + 1; }
  if (won && mine - theirs >= 30) p.counters.blowout = (p.counters.blowout ?? 0) + 1;
  const lines = home ? result.box.home : result.box.away;
  if (lines.some(l => l.pts >= 40)) p.counters.big40 = (p.counters.big40 ?? 0) + 1;
  xp = Math.round(xp * 10) / 10;
  p.xp += xp;
  const trophies = checkTrophies(save);
  const after = levelOf(p.xp);
  return { xp, levelUp: after > before ? after : null, trophies };
}
/** Season-end XP: goals met and how deep the run went. */
export function seasonProgress(save: Save): void {
  const p = prog(save);
  const last = save.history[save.history.length - 1];
  if (!last) return;
  p.xp += save.owner.goals.filter(g => g.done).length * 60;
  p.xp += { none: 0, R1: 40, SF: 90, F: 160, champ: 320 }[last.userPlayoff] ?? 0;
  checkTrophies(save);
}
export const noteTrade = (save: Save): void => { const c = prog(save).counters; c.trade = (c.trade ?? 0) + 1; };
export const xpBar = (save: Save): { level: number; into: number; need: number; pct: number } => {
  const xp = prog(save).xp, level = levelOf(xp);
  if (level >= MAX_LEVEL) return { level, into: 0, need: 0, pct: 100 };
  const a = xpFor(level), b = xpFor(level + 1);
  return { level, into: Math.floor(xp - a), need: b - a, pct: clamp(((xp - a) / (b - a)) * 100, 0, 100) };
};
