import { rivalTradeTax } from '../org/rivalry';
import { HARD_LIMIT, ROSTER_MAX, ROSTER_MIN, ROSTER_NORMAL, SALARY_CAP } from '../constants';
import { cal } from '../season/calendar';
import { autoLineup, fixLineup } from '../lineup';
import { teamRatings } from '../sim/team';
import { matchLimit, payroll, statusOf } from '../org/finance';
import type { CapStatus } from '../org/finance';
import { movePlayer } from '../org/roster';
import { ovr, round1 } from '../ratings';
import type { Rng } from '../rng';
import type { DraftPick, Player, Pos, Save, Team } from '../types';
import { leaguePosAverages, needsForRoster, pickValue, playerValue } from './value';

export interface TradeSide { players: number[]; picks: DraftPick[] }
/** `a` gives aGives to `b` and receives bGives. */
export interface TradeOffer { aId: number; bId: number; aGives: TradeSide; bGives: TradeSide }

const POS_NAMES: Record<Pos, string> = {
  PG: 'point guard', SG: 'shooting guard', SF: 'small forward', PF: 'power forward', C: 'center',
};

const samePick = (a: DraftPick, b: DraftPick): boolean =>
  a.year === b.year && a.round === b.round && a.origTeamId === b.origTeamId;

function tradesOpen(save: Save): string | null {
  if (save.phase === 'playoffs') return 'No trades during the playoffs.';
  if (save.phase === 'regular' && save.week > cal(save).deadlineWeek) return 'The trade deadline has passed.';
  return null;
}

function checkSide(save: Save, team: Team, side: TradeSide): string | null {
  const seen = new Set<number>();
  for (const id of side.players) {
    const p = save.players[id];
    if (!p || p.teamId !== team.id || !team.roster.includes(id)) return `${team.city} does not have that player.`;
    if (seen.has(id)) return 'A player is listed twice.';
    seen.add(id);
    if (p.contract.years <= 0) return `${p.name}'s contract has expired: re-sign him before trading him.`;
  }
  for (let i = 0; i < side.picks.length; i++) {
    const pk = side.picks[i];
    if (!team.picks.some(x => samePick(x, pk))) return `${team.city} does not own that pick.`;
    for (let j = 0; j < i; j++) if (samePick(side.picks[j], pk)) return 'A pick is listed twice.';
  }
  return null;
}

const salaryOf = (save: Save, ids: readonly number[]): number =>
  round1(ids.reduce((s, id) => s + (save.players[id].contract.years > 0 ? save.players[id].contract.salary : 0), 0));

/** One team's side of the money in a trade. */
export interface TradeMatch {
  teamId: number;
  /** Salary sent and received, $M. */
  out: number; inn: number;
  payBefore: number; payAfter: number;
  /** Where the payroll would stand after the trade. */
  status: CapStatus;
  /** The most salary this team may take back for what it sends. */
  limit: number;
  /** null when this side is within the rules, else which rule it breaks. */
  problem: string | null;
}

/** How the trade rule applies to one team in an offer: at or under the cap afterwards anything goes; over the cap afterwards it may take back up to 125% of what it sends plus $1M (and a trade never lifts a payroll past the hard limit). Does not check ownership, roster size or the deadline. */
export function tradeMatch(save: Save, offer: TradeOffer, teamId: number): TradeMatch {
  const team = save.teams[teamId];
  const isA = teamId === offer.aId;
  const gives = isA ? offer.aGives : offer.bGives, gets = isA ? offer.bGives : offer.aGives;
  const out = salaryOf(save, gives.players), inn = salaryOf(save, gets.players);
  const payBefore = payroll(save, team);
  const payAfter = round1(payBefore - out + inn);
  const limit = matchLimit(save, team, out);
  let problem: string | null = null;
  if (inn > limit + 1e-9) {
    problem = payAfter > HARD_LIMIT
      ? `${team.city} would end up over the hard limit ($${HARD_LIMIT}M).`
      : out > 0
        ? `${team.city} is over the cap: for $${out.toFixed(1)}M going out it can take back at most $${limit.toFixed(1)}M.`
        : `${team.city} is over the cap, so it has to send salary out to take any back.`;
  }
  return { teamId, out, inn, payBefore, payAfter, status: statusOf(payAfter), limit, problem };
}

/** null if legal, else a short human reason. Checks: deadline (save.phase === 'regular' && save.week > cal(save).deadlineWeek blocks trades; playoffs block; offseason allows), players/picks actually owned, at least one asset moving, both rosters within ROSTER_MIN..ROSTER_MAX after, and the money for each team by its payroll after the trade: at or under the cap anything goes; over the cap it may take back up to 125% of the salary it sends plus $1M, and no trade can push a payroll past the hard limit. */
export function validateTrade(save: Save, offer: TradeOffer): string | null {
  const a = save.teams[offer.aId], b = save.teams[offer.bId];
  if (!a || !b || a.id === b.id) return 'A trade needs two different teams.';
  const closed = tradesOpen(save);
  if (closed) return closed;
  const moving = offer.aGives.players.length + offer.aGives.picks.length
    + offer.bGives.players.length + offer.bGives.picks.length;
  if (moving === 0) return 'Nothing is being traded.';
  const own = checkSide(save, a, offer.aGives) ?? checkSide(save, b, offer.bGives);
  if (own) return own;

  const aSize = a.roster.length - offer.aGives.players.length + offer.bGives.players.length;
  const bSize = b.roster.length - offer.bGives.players.length + offer.aGives.players.length;
  for (const [t, size] of [[a, aSize], [b, bSize]] as [Team, number][]) {
    if (size > ROSTER_MAX) return `${t.city} would have too many players (max ${ROSTER_MAX}).`;
    if (size < ROSTER_MIN) return `${t.city} would have too few players (min ${ROSTER_MIN}).`;
  }
  return tradeMatch(save, offer, a.id).problem ?? tradeMatch(save, offer, b.id).problem;
}

/** Strategy lens on a player's value. Applied the same way to players coming and going. */
function stratAdjust(v: number, p: Player, strategy: Team['strategy']): number {
  if (v <= 0) return v;
  const o = ovr(p);
  if (strategy === 'contend') {
    if (o >= 78) return v * 1.12;
    if (o >= 72) return v * 1.05;
    if (p.age <= 22 && o < 68) return v * 0.8;
    return v;
  }
  if (strategy === 'rebuild') {
    if (p.age >= 32) return v * 0.5;
    if (p.age >= 29) return v * 0.7;
    if (p.age <= 24) return v * 1.15;
  }
  return v;
}

const pickMult = (strategy: Team['strategy']): number =>
  strategy === 'contend' ? 0.75 : strategy === 'rebuild' ? 1.2 : 1;

function bestPlayerId(save: Save, team: Team): number | null {
  let best: number | null = null, bo = -1;
  for (const id of team.roster) {
    const o = ovr(save.players[id]);
    if (o > bo) { bo = o; best = id; }
  }
  return best;
}

interface Breakdown {
  inTotal: number; outTotal: number; score: number; margin: number;
  /** What the incoming side would have been worth with no need discount. */
  needLoss: number;
  /** Negative value taken on with bad contracts. */
  dumpLoss: number;
  rosterPenalty: number;
  /** What the cap space the deal uses up is worth to a team that is saving it. */
  spaceCost: number;
  sellsBest: boolean;
  mostlyPicks: boolean;
  mainIn: Player | null; mainInNeed: number;
  mainOut: Player | null;
}

function breakdown(save: Save, offer: TradeOffer, teamId: number): Breakdown {
  const team = save.teams[teamId];
  const isA = teamId === offer.aId;
  const gives = isA ? offer.aGives : offer.bGives;
  const gets = isA ? offer.bGives : offer.aGives;
  const strat = team.strategy;
  const avg = leaguePosAverages(save);

  const outSet = new Set(gives.players);
  const hypo = team.roster.filter(id => !outSet.has(id));
  const needsAfterOut = needsForRoster(save, hypo, avg);
  const bestId = bestPlayerId(save, team);

  // Outgoing.
  let outTotal = 0, sellsBest = false, mainOut: Player | null = null, mainOutV = -1e9;
  for (const id of gives.players) {
    const p = save.players[id];
    let v = stratAdjust(playerValue(save, p), p, strat);
    if (v > 0) {
      v *= 0.9 + 0.2 * needsAfterOut[p.pos]; // thin behind him = harder to part with
      if (id === bestId) { v *= strat === 'contend' ? 1.3 : 1.12; sellsBest = true; }
      if (save.tradeDemands.includes(id)) v *= 0.85;
    }
    outTotal += v;
    if (v > mainOutV) { mainOutV = v; mainOut = p; }
  }
  let outPicks = 0;
  for (const pk of gives.picks) outPicks += pickValue(save, pk) * pickMult(strat);
  outTotal += outPicks;

  // Incoming: best first, each one lowering the need for the next at his position.
  const incoming = gets.players
    .map(id => save.players[id])
    .map(p => ({ p, raw: stratAdjust(playerValue(save, p), p, strat) }))
    .sort((x, y) => y.raw - x.raw);
  let inPlayers = 0, needLoss = 0, dumpLoss = 0;
  let mainIn: Player | null = null, mainInNeed = 0.5;
  const extraFrom = gives.players.length; // players beyond a one-for-one swap are depth, not value
  const payBefore = payroll(save, team);
  const payAfter = round1(payBefore - salaryOf(save, gives.players) + salaryOf(save, gets.players));
  // A rebuilder with room rents out its cap space: a bad contract costs it half as much.
  const dumpRate = strat === 'rebuild' && payAfter <= SALARY_CAP ? 0.5 : 1;
  incoming.forEach((x, i) => {
    if (x.raw <= 0) { inPlayers += x.raw * dumpRate; dumpLoss += -x.raw * dumpRate; return; }
    const need = needsForRoster(save, hypo, avg)[x.p.pos];
    if (i === 0) { mainIn = x.p; mainInNeed = need; }
    let v = x.raw * (0.85 + 0.3 * need);
    const full = x.raw * 1.0;
    if (i >= extraFrom && i > 0) v *= 0.5;
    needLoss += Math.max(0, full - x.raw * (0.85 + 0.3 * need));
    inPlayers += v;
    hypo.push(x.p.id);
  });
  let inPicks = 0;
  for (const pk of gets.picks) inPicks += pickValue(save, pk) * pickMult(strat);
  const inTotal = inPlayers + inPicks;

  // Roster spots: over the normal ten someone has to be cut, under it someone has to be found.
  const sizeBefore = team.roster.length;
  const sizeAfter = sizeBefore - gives.players.length + gets.players.length;
  let rosterPenalty = 0;
  if (sizeAfter > sizeBefore) rosterPenalty += Math.max(0, sizeAfter - ROSTER_NORMAL) * 4;
  if (sizeAfter < sizeBefore) rosterPenalty += Math.max(0, ROSTER_NORMAL - sizeAfter) * 2;

  // Cap space is how a team signs other teams' players: a rebuilder does not spend it lightly.
  const spaceUsed = Math.max(0, Math.min(payAfter, SALARY_CAP) - Math.min(payBefore, SALARY_CAP));
  const spaceCost = strat === 'rebuild' ? spaceUsed * 0.06 : 0;

  const score = inTotal - outTotal - rosterPenalty - spaceCost;
  const margin = Math.max(1, 0.04 * Math.max(0, outTotal));
  return {
    inTotal, outTotal, score, margin, needLoss, dumpLoss, rosterPenalty, spaceCost, sellsBest,
    mostlyPicks: inPicks > Math.max(0, inPlayers),
    mainIn, mainInNeed, mainOut,
  };
}

/** Stable pick from a list so the same offer always gets the same line. */
function vary(lines: readonly string[], offer: TradeOffer): string {
  let h = offer.aId * 31 + offer.bId * 17;
  for (const id of offer.aGives.players) h += id * 7;
  for (const id of offer.bGives.players) h += id * 13;
  h += offer.aGives.picks.length * 3 + offer.bGives.picks.length * 5;
  return lines[Math.abs(h) % lines.length];
}

/** Would AI team `teamId` say yes? Values what it receives vs gives with playerValue/pickValue, adjusted by its needs (teamNeeds), strategy (contenders discount picks and prize current overall; rebuilders prize youth and picks and discount players 29+), roster-spot consequences, cap space (a rebuilder guards its room, but rents it out for a bad contract at a discount), and a small margin it wants to win the trade by. Returns a message the UI can show ("We'd need more for him.", "Deal.", "We have no use for another center."). `score` = value in minus value out from its point of view. */
export interface TradeVerdict {
  accept: boolean; score: number; message: string;
  /** How far the deal is from a yes, in trade value (zero or less: a yes), and the size of the deal it is measured against. */
  short: number; size: number;
}
export function evaluateTrade(save: Save, offer: TradeOffer, teamId: number): TradeVerdict {
  const invalid = validateTrade(save, offer);
  if (invalid) return { accept: false, score: 0, message: invalid, short: Infinity, size: 10 };
  if (teamId !== offer.aId && teamId !== offer.bId) return { accept: false, score: 0, message: 'We are not part of this deal.', short: Infinity, size: 10 };

  const team = save.teams[teamId];
  const b = breakdown(save, offer, teamId);
  const score = round1(b.score);
  // the rival does not do the user any favours
  const withUser = offer.aId === save.userTeamId || offer.bId === save.userTeamId;
  const tax = withUser ? rivalTradeTax(save, teamId) * Math.max(10, b.outTotal) : 0;
  b.margin += tax;

  if (b.score >= b.margin) {
    const big = b.score > 10 + 0.3 * Math.max(0, b.outTotal);
    const message = big
      ? vary(['Where do I sign?', "You've got a deal. Send the paperwork.", "Done. Don't change your mind."], offer)
      : vary(['Deal.', "You've got a deal.", 'We can do that.', "Works for us. Let's call it in."], offer);
    return { accept: true, score, message, short: b.margin - b.score, size: Math.max(10, b.outTotal) };
  }

  const short = b.margin - b.score;
  let message: string;
  if (tax > 0 && tax >= short * 0.5) {
    message = vary(["We don't do favors for our rivals. It'll cost you extra.", 'For you? The price just went up.', "Help our rivals? Only if you overpay."], offer);
  } else if (b.sellsBest && team.strategy === 'contend' && b.mostlyPicks) {
    message = vary(["We're trying to win now. He's not going anywhere for picks.", "Picks don't help us this year. He stays."], offer);
  } else if (b.spaceCost > 0 && b.spaceCost >= short * 0.6) {
    message = vary(['That eats our cap space. Take some salary back, or add something.', "We're saving our cap room. Make it worth using."], offer);
  } else if (b.dumpLoss > 0 && b.dumpLoss >= short * 0.5) {
    message = vary(["We're not taking on that contract without something extra.", "That contract is your problem. Make it worth our while."], offer);
  } else if (b.mainIn && b.mainInNeed < 0.25 && b.needLoss >= short * 0.5) {
    message = `We have no use for another ${POS_NAMES[(b.mainIn as Player).pos]}.`;
  } else if (b.rosterPenalty > 0 && b.rosterPenalty >= short) {
    message = vary(["We don't have the roster room for that.", "Too many bodies. We'd have to cut someone."], offer);
  } else if (team.strategy === 'rebuild' && b.mainIn && (b.mainIn as Player).age >= 30) {
    message = vary(["We're building for the future. He doesn't fit our timeline.", "He's too old for where we are. Got anything younger, or picks?"], offer);
  } else if (b.score < -0.5 * Math.max(10, b.outTotal)) {
    message = vary(["That's not a serious offer.", 'Not even close.', "Call back when you're ready to talk for real."], offer);
  } else if (short <= Math.max(2, 0.1 * Math.max(0, b.outTotal))) {
    message = vary(['Close, but we need a little more.', "We're nearly there. Add something small."], offer);
  } else if (b.sellsBest) {
    message = vary(["He's the face of our franchise. It would take a lot more.", "You're asking for our best player. Pay like it."], offer);
  } else if (b.mainOut) {
    message = vary(["We'd need more for him.", "He's worth more than that to us."], offer);
  } else {
    message = vary(["We'd need more than that.", "Those picks are worth more than you're offering."], offer);
  }
  return { accept: false, score, message, short, size: Math.max(10, b.outTotal) };
}

/** How close a deal is to a yes, as the meter shows it: 0 way off, 1 some way off, 2 close, 3 a yes. */
export function dealMeter(v: TradeVerdict): 0 | 1 | 2 | 3 {
  if (v.accept) return 3;
  if (!Number.isFinite(v.short)) return 0;
  if (v.short <= Math.max(2, 0.1 * v.size)) return 2;
  if (v.short <= 0.5 * v.size) return 1;
  return 0;
}

function pickLabel(save: Save, team: Team, pk: DraftPick): string {
  const via = pk.origTeamId !== team.id && save.teams[pk.origTeamId] ? ` (via ${save.teams[pk.origTeamId].abbr})` : '';
  return `a season ${pk.year} ${pk.round === 1 ? '1st' : '2nd'}-round pick${via}`;
}

function joinList(parts: string[], none = 'nothing'): string {
  if (parts.length <= 1) return parts[0] ?? none;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function setLineup(save: Save, team: Team): void {
  if (team.id === save.userTeamId) { fixLineup(save, team); return; }
  team.lineup = autoLineup(team.roster.map(id => save.players[id]));
}

/** Apply an agreed trade: move players (movePlayer), swap picks, fix lineups, push a NewsItem. */
export function executeTrade(save: Save, offer: TradeOffer): void {
  const a = save.teams[offer.aId], b = save.teams[offer.bId];
  // Describe before anything moves, while ownership is still as offered.
  const aParts = [...offer.aGives.players.map(id => save.players[id].name), ...offer.aGives.picks.map(pk => pickLabel(save, a, pk))];
  const bParts = [...offer.bGives.players.map(id => save.players[id].name), ...offer.bGives.picks.map(pk => pickLabel(save, b, pk))];

  for (const id of offer.aGives.players) movePlayer(save, id, b.id);
  for (const id of offer.bGives.players) movePlayer(save, id, a.id);
  for (const pk of offer.aGives.picks) {
    const i = a.picks.findIndex(x => samePick(x, pk));
    if (i >= 0) b.picks.push(a.picks.splice(i, 1)[0]);
  }
  for (const pk of offer.bGives.picks) {
    const i = b.picks.findIndex(x => samePick(x, pk));
    if (i >= 0) a.picks.push(b.picks.splice(i, 1)[0]);
  }
  setLineup(save, a);
  setLineup(save, b);

  const mine = a.id === save.userTeamId || b.id === save.userTeamId;
  save.news.unshift({
    year: save.year, week: save.week, kind: 'trade',
    text: `Trade: ${a.city} sends ${joinList(aParts)} to ${b.city} for ${joinList(bParts, offer.aGives.players.length ? 'cap relief' : 'nothing')}.`,
    ...(mine ? { mine: true } : {}),
  });
}

/** Everything a team could put in a deal: one player, one pick, a player plus a pick, two picks, or two players (the second often there to make the salaries match). */
function packages(team: Team, exclude: ReadonlySet<number> = new Set()): TradeSide[] {
  const out: TradeSide[] = [];
  const players = team.roster.filter(id => !exclude.has(id));
  for (const id of players) out.push({ players: [id], picks: [] });
  for (const pk of team.picks) out.push({ players: [], picks: [pk] });
  for (const id of players) for (const pk of team.picks) out.push({ players: [id], picks: [pk] });
  for (let i = 0; i < team.picks.length; i++) {
    for (let j = i + 1; j < team.picks.length; j++) out.push({ players: [], picks: [team.picks[i], team.picks[j]] });
  }
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) out.push({ players: [players[i], players[j]], picks: [] });
  }
  return out;
}

/** An AI team that has to shed a contract tries to trade it into another AI team's cap space for nothing back, rather than cut him. True if a deal was done. */
export function aiDumpSalary(save: Save, teamId: number, playerId: number): boolean {
  if (tradesOpen(save)) return false;
  const takers = save.teams
    .filter(t => t.id !== teamId && t.id !== save.userTeamId && t.roster.length < ROSTER_MAX)
    .sort((x, y) => payroll(save, x) - payroll(save, y) || x.id - y.id);
  for (const t of takers) {
    if (payroll(save, t) + save.players[playerId].contract.salary > SALARY_CAP) break; // nobody further down has the room
    const offer: TradeOffer = { aId: teamId, bId: t.id, aGives: { players: [playerId], picks: [] }, bGives: { players: [], picks: [] } };
    if (!evaluateTrade(save, offer, t.id).accept) continue;
    executeTrade(save, offer);
    return true;
  }
  return false;
}

const rawSideValue = (save: Save, side: TradeSide): number =>
  side.players.reduce((s, id) => s + playerValue(save, save.players[id]), 0)
  + side.picks.reduce((s, pk) => s + pickValue(save, pk), 0);

function findAiTrade(save: Save, rng: Rng): TradeOffer | null {
  const ai = save.teams.filter(t => t.id !== save.userTeamId);
  if (ai.length < 2) return null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const a = rng.pick(ai);
    const b = rng.pick(ai);
    if (a.id === b.id) continue;
    const needs = needsForRoster(save, a.roster);
    const bBest = bestPlayerId(save, b);
    const targets = b.roster.filter(id => !(b.strategy === 'contend' && id === bBest));
    if (!targets.length) continue;
    const weights = targets.map(id => {
      const p = save.players[id];
      return Math.max(0, playerValue(save, p)) * (0.2 + needs[p.pos]);
    });
    if (weights.every(w => w <= 0)) continue;
    const targetId = targets[rng.weighted(weights)];
    const targetV = playerValue(save, save.players[targetId]);

    let best: TradeOffer | null = null, bestFair = -1e9;
    for (const pkg of packages(a)) {
      const v = rawSideValue(save, pkg);
      if (v < targetV * 0.6 || v > targetV * 1.7) continue;
      const offer: TradeOffer = { aId: a.id, bId: b.id, aGives: pkg, bGives: { players: [targetId], picks: [] } };
      if (validateTrade(save, offer)) continue;
      const ea = evaluateTrade(save, offer, a.id);
      if (!ea.accept) continue;
      const eb = evaluateTrade(save, offer, b.id);
      if (!eb.accept) continue;
      const fair = Math.min(ea.score, eb.score);
      if (fair > bestFair) { bestFair = fair; best = offer; }
    }
    if (best) return best;
  }
  return null;
}

/** AI-to-AI trades for one week of the season (a few per season league-wide, more near the deadline, none after). Both sides must pass evaluateTrade. Returns nothing; pushes news. */
export function aiTradesWeek(save: Save, rng: Rng): void {
  if (tradesOpen(save)) return;
  const deadline = cal(save).deadlineWeek;
  const wk = save.phase === 'regular' ? save.week : 3;
  // busier as the deadline nears, and about as busy over a long season as over a short one
  let tries = rng.chance((0.2 + 0.49 * (wk / deadline)) * (7 / deadline)) ? 1 : 0;
  if (save.phase === 'regular' && wk === deadline && rng.chance(0.5)) tries++;
  for (let i = 0; i < tries; i++) {
    const offer = findAiTrade(save, rng);
    if (offer) executeTrade(save, offer);
  }
}

/** Often an AI team proposes a trade to the user (a little under every other week before the deadline; more likely for players in save.tradeDemands). Must be one the AI would accept and that validates. null if none. Does not execute. The AI team is `aId`, the user is `bId`. */
export function aiOfferToUser(save: Save, rng: Rng): TradeOffer | null {
  if (tradesOpen(save)) return null;
  const user = save.teams[save.userTeamId];
  if (!user) return null;
  const demands = save.tradeDemands.filter(id => user.roster.includes(id));
  if (!rng.chance(demands.length ? 0.7 : 0.42)) return null;

  const ai = rng.shuffle(save.teams.filter(t => t.id !== user.id));
  for (const team of ai.slice(0, 6)) {
    const needs = needsForRoster(save, team.roster);
    let targetId: number;
    if (demands.length) targetId = rng.pick(demands);
    else {
      // clubs mostly call about the players you can spare: a starter now and then, the bench far more often
      const weights = user.roster.map(id => {
        const p = save.players[id];
        return Math.max(0, playerValue(save, p)) * needs[p.pos] * needs[p.pos] * (user.lineup.includes(id) ? 0.35 : 1);
      });
      if (weights.every(w => w <= 0)) continue;
      targetId = user.roster[rng.weighted(weights)];
    }
    const targetV = playerValue(save, save.players[targetId]);
    if (targetV <= 0) continue;
    // A player who wants out can be had a little cheaper, but never for an insult.
    const floor = targetV * (demands.length ? 0.7 : 0.85);

    // Of the deals the AI would really make, send the one that does the most for the user's club (by what it
    // needs), as long as it is about fair to him; never a junk package, and never an absurd giveaway either.
    // and judge it the way he will: does his best five get better or worse?
    const mine = user.roster.map(id => save.players[id]).filter(Boolean);
    const five = (ps: Player[]) => teamRatings(ps, autoLineup(ps)).ovr;
    const fiveNow = five(mine), without = mine.filter(p => p.id !== targetId);
    let best: TradeOffer | null = null, bestU = -1e9;
    for (const pkg of packages(team)) {
      const v = rawSideValue(save, pkg);
      if (v < floor || v > targetV * 1.6) continue;
      const offer: TradeOffer = { aId: team.id, bId: user.id, aGives: pkg, bGives: { players: [targetId], picks: [] } };
      if (validateTrade(save, offer)) continue;
      if (!evaluateTrade(save, offer, team.id).accept) continue;
      const u = valueToUser(save, pkg, [targetId]);
      if (u < targetV * (demands.length ? 0.75 : 0.9) || u > targetV * 1.45) continue;
      // two bench players for a starter adds up on paper and still makes his team worse: weigh the five
      const dFive = five([...without, ...pkg.players.map(id => save.players[id]).filter(Boolean)]) - fiveNow;
      const score = u + 8 * dFive;
      if (score > bestU) { bestU = score; best = offer; }
    }
    if (best) return best;
  }
  return null;
}

/** What would make the AI say yes: given an offer the AI rejects, suggest the cheapest extra asset from the user's side (a pick or player) that flips it, or null. */
export function suggestSweetener(save: Save, offer: TradeOffer, aiTeamId: number): { playerId?: number; pick?: DraftPick } | null {
  if (aiTeamId !== offer.aId && aiTeamId !== offer.bId) return null;
  if (evaluateTrade(save, offer, aiTeamId).accept) return null;
  const otherIsA = aiTeamId === offer.bId;
  const other = save.teams[otherIsA ? offer.aId : offer.bId];
  const side = otherIsA ? offer.aGives : offer.bGives;

  const withExtra = (extra: TradeSide): TradeOffer => {
    const s: TradeSide = { players: [...side.players, ...extra.players], picks: [...side.picks, ...extra.picks] };
    return otherIsA ? { ...offer, aGives: s } : { ...offer, bGives: s };
  };

  const cands: { cost: number; playerId?: number; pick?: DraftPick }[] = [];
  for (const pk of other.picks) {
    if (side.picks.some(x => samePick(x, pk))) continue;
    cands.push({ cost: pickValue(save, pk), pick: pk });
  }
  for (const id of other.roster) {
    if (side.players.includes(id)) continue;
    const v = playerValue(save, save.players[id]);
    if (v > 0) cands.push({ cost: v, playerId: id });
  }
  cands.sort((x, y) => x.cost - y.cost);
  for (const c of cands) {
    const trial = withExtra(c.pick ? { players: [], picks: [c.pick] } : { players: [c.playerId as number], picks: [] });
    if (evaluateTrade(save, trial, aiTeamId).accept) return c.pick ? { pick: c.pick } : { playerId: c.playerId };
  }
  return null;
}

// ---- shopping a player -------------------------------------------------------------------
/** What a deal is worth to the user: the players and picks coming back, weighted by where his roster is thin. */
function valueToUser(save: Save, gets: TradeSide, without: readonly number[]): number {
  const user = save.teams[save.userTeamId];
  const out = new Set(without);
  const needs = needsForRoster(save, user.roster.filter(id => !out.has(id)));
  let v = 0;
  for (const id of gets.players) {
    const p = save.players[id];
    const pv = playerValue(save, p);
    v += pv > 0 ? pv * (0.85 + 0.3 * needs[p.pos]) : pv;
  }
  for (const pk of gets.picks) v += pickValue(save, pk);
  return v;
}
type OfferKind = 'players' | 'mix' | 'picks' | 'relief';
const kindOf = (side: TradeSide): OfferKind =>
  side.players.length && side.picks.length ? 'mix' : side.players.length ? 'players' : side.picks.length ? 'picks' : 'relief';

/**
 * Put one of the user's players on the market: the best offer from up to `max` different AI teams, each a
 * different kind of deal where possible (players, a player and a pick, picks, or simply taking the contract).
 * Every offer validates and is one the AI team accepts. Best for the user first. Empty when trades are closed.
 * The AI team is `aId`, the user is `bId`. Depends only on the save, so the same week shows the same offers.
 */
export function shopPlayer(save: Save, playerId: number, max = 3): TradeOffer[] {
  if (tradesOpen(save)) return [];
  const user = save.teams[save.userTeamId];
  const target = save.players[playerId];
  if (!user || !target || !user.roster.includes(playerId) || target.contract.years <= 0) return [];
  return shopSide(save, { players: [playerId], picks: [] }, playerValue(save, target), [playerId], max);
}

/** Put one of the user's draft picks on the market: the same as shopping a player, for a pick. */
export function shopPick(save: Save, pick: DraftPick, max = 3): TradeOffer[] {
  if (tradesOpen(save)) return [];
  const user = save.teams[save.userTeamId];
  if (!user || !user.picks.some(x => samePick(x, pick))) return [];
  return shopSide(save, { players: [], picks: [pick] }, pickValue(save, pick), [], max);
}

/** The best offers from different clubs for what the user puts up, each a different kind of deal where possible. */
function shopSide(save: Save, selling: TradeSide, targetV: number, without: number[], max: number): TradeOffer[] {
  const user = save.teams[save.userTeamId];
  const cap = Math.max(0, targetV) * 1.5 + 3;
  const cands: { offer: TradeOffer; v: number; kind: OfferKind }[] = [];
  for (const team of save.teams) {
    if (team.id === user.id) continue;
    const best = new Map<OfferKind, { offer: TradeOffer; v: number }>();
    const pkgs: TradeSide[] = [...packages(team)];
    if (targetV < 3 && selling.players.length) pkgs.push({ players: [], picks: [] }); // a bad contract: someone may just take it off your hands
    for (const pkg of pkgs) {
      if (rawSideValue(save, pkg) > cap) continue;
      const offer: TradeOffer = { aId: team.id, bId: user.id, aGives: pkg, bGives: selling };
      if (validateTrade(save, offer)) continue;
      if (!evaluateTrade(save, offer, team.id).accept) continue;
      const kind = kindOf(pkg);
      const v = valueToUser(save, pkg, without);
      const cur = best.get(kind);
      if (!cur || v > cur.v) best.set(kind, { offer, v });
    }
    for (const [kind, b] of best) cands.push({ ...b, kind });
  }
  // greedy: the best deal on the table, then the best from another team, leaning toward a different kind of deal
  const chosen: typeof cands = [];
  const usedTeams = new Set<number>(), usedKinds = new Set<OfferKind>();
  while (chosen.length < max) {
    let pick: (typeof cands)[number] | null = null, score = -Infinity;
    for (const c of cands) {
      if (usedTeams.has(c.offer.aId)) continue;
      const s = c.v - (usedKinds.has(c.kind) ? Math.max(2, Math.abs(c.v) * 0.2) : 0);
      if (s > score || (s === score && pick && c.offer.aId < pick.offer.aId)) { score = s; pick = c; }
    }
    if (!pick) break;
    chosen.push(pick); usedTeams.add(pick.offer.aId); usedKinds.add(pick.kind);
  }
  return chosen.sort((a, b) => b.v - a.v || a.offer.aId - b.offer.aId).map(c => c.offer);
}

/**
 * "What would it take?" for a player on another club: the deals from the user's roster and picks that his club
 * would say yes to, cheapest for the user first, and of different kinds where possible (players, a mix, picks).
 * The owner is `aId` (it gives the player), the user `bId`. Empty when trades are closed or nothing on the user's side is enough.
 */
export function askingPrice(save: Save, playerId: number, max = 2): { offers: TradeOffer[]; blocker: string | null } {
  const closed = tradesOpen(save);
  if (closed) return { offers: [], blocker: closed };
  const user = save.teams[save.userTeamId], target = save.players[playerId];
  if (!user || !target || target.teamId === null || target.teamId === user.id) return { offers: [], blocker: null };
  if (target.contract.years <= 0) return { offers: [], blocker: `${target.name}'s contract is up: he cannot be traded until he signs again.` };
  return askFor(save, save.teams[target.teamId], { players: [playerId], picks: [] }, target.name, max);
}

/** "What would it take?" for another club's draft pick: the same, for a pick instead of a player. */
export function askingPricePick(save: Save, pick: DraftPick, max = 2): { offers: TradeOffer[]; blocker: string | null } {
  const closed = tradesOpen(save);
  if (closed) return { offers: [], blocker: closed };
  const user = save.teams[save.userTeamId];
  const owner = save.teams.find(t => t.id !== user?.id && t.picks.some(x => samePick(x, pick)));
  if (!user || !owner) return { offers: [], blocker: null };
  return askFor(save, owner, { players: [], picks: [pick] }, 'that pick', max);
}

/** The cheapest packages from the user's side that `owner` would take for `wants`, of different kinds where possible. */
function askFor(save: Save, owner: Team, wants: TradeSide, what: string, max: number): { offers: TradeOffer[]; blocker: string | null } {
  const user = save.teams[save.userTeamId];
  const best = new Map<OfferKind, { offer: TradeOffer; cost: number }>();
  // what stops the rest: the rule that blocks most packages, or the club wanting more
  const why = new Map<string, number>();
  let refused = 0;
  // the usual packages, and the three-piece ones a good player can take
  const pkgs = packages(user);
  for (let i = 0; i < user.roster.length; i++) for (let j = i + 1; j < user.roster.length; j++) for (const pk of user.picks) pkgs.push({ players: [user.roster[i], user.roster[j]], picks: [pk] });
  for (const id of user.roster) for (let i = 0; i < user.picks.length; i++) for (let j = i + 1; j < user.picks.length; j++) pkgs.push({ players: [id], picks: [user.picks[i], user.picks[j]] });
  for (const pkg of pkgs) {
    const offer: TradeOffer = { aId: owner.id, bId: user.id, aGives: wants, bGives: pkg };
    const bad = validateTrade(save, offer);
    if (bad) { why.set(bad, (why.get(bad) ?? 0) + 1); continue; }
    if (!evaluateTrade(save, offer, owner.id).accept) { refused++; continue; }
    // what it costs the user: the value of what goes out
    const cost = pkg.players.reduce((a, id) => a + Math.max(0, playerValue(save, save.players[id])), 0) + pkg.picks.reduce((a, pk) => a + pickValue(save, pk), 0);
    const kind = kindOf(pkg), cur = best.get(kind);
    if (!cur || cost < cur.cost) best.set(kind, { offer, cost });
  }
  const offers = [...best.values()].sort((a, b) => a.cost - b.cost).slice(0, max).map(b => b.offer);
  if (offers.length) return { offers, blocker: null };
  const top = [...why.entries()].sort((a, b) => b[1] - a[1])[0];
  const blocker = top && top[1] > refused ? `The money does not work. ${top[0]}` : `The ${owner.name} want more for ${what} than any two or three pieces you have.`;
  return { offers: [], blocker };
}

/** Deadline day: up to `max` offers, each for a different player on the user's roster and from a different team. */
export function deadlineOffers(save: Save, rng: Rng, max = 3): TradeOffer[] {
  if (tradesOpen(save)) return [];
  const user = save.teams[save.userTeamId];
  if (!user) return [];
  const pool = user.roster.filter(id => save.players[id].contract.years > 0);
  const out: TradeOffer[] = [];
  const usedTeams = new Set<number>();
  // more wanted players are more likely to draw a call, but anyone can
  const order: number[] = [];
  const left = pool.slice();
  while (left.length) {
    const i = rng.weighted(left.map(id => 1 + Math.max(0, playerValue(save, save.players[id]))));
    order.push(left.splice(i, 1)[0]);
  }
  for (const id of order.slice(0, 7)) {
    if (out.length >= max) break;
    const offer = shopPlayer(save, id, 3).find(o => !usedTeams.has(o.aId));
    if (!offer) continue;
    out.push(offer); usedTeams.add(offer.aId);
  }
  return out;
}
