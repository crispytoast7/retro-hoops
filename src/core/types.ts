// Every saved data shape. Plain JSON only (no classes, Maps, Dates) so saves round-trip.

export type Pos = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
export const POSITIONS: Pos[] = ['PG', 'SG', 'SF', 'PF', 'C'];

/** sht=Shooting hnd=Handles pas=Passing spd=Speed fin=Finishing def=Defense reb=Rebounding */
export type BadgeId = 'sniper' | 'posterizer' | 'handles' | 'dimer' | 'lockdown' | 'glass';
export type RatingKey = 'sht' | 'hnd' | 'pas' | 'spd' | 'fin' | 'def' | 'reb';
export const RATING_KEYS: RatingKey[] = ['sht', 'hnd', 'pas', 'spd', 'fin', 'def', 'reb'];
export const RATING_NAMES: Record<RatingKey, string> = {
  sht: 'Shooting', hnd: 'Handles', pas: 'Passing', spd: 'Speed',
  fin: 'Finishing', def: 'Defense', reb: 'Rebounding',
};
/** Hidden 1-100 values. */
export type Ratings = Record<RatingKey, number>;

export type Trait =
  | 'Leader' | 'Diva' | 'Hard Worker' | 'Clutch' | 'Hothead'
  | 'Loyal' | 'Mercenary' | 'Quiet Pro' | 'Showman' | 'Lazy';
export const TRAITS: Trait[] = [
  'Leader', 'Diva', 'Hard Worker', 'Clutch', 'Hothead',
  'Loyal', 'Mercenary', 'Quiet Pro', 'Showman', 'Lazy',
];

export interface StatLine {
  gp: number; gs: number; min: number; pts: number;
  fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number;
  orb: number; drb: number; ast: number; stl: number; blk: number; tov: number;
}

export interface Contract {
  /** $M per season, one decimal. */
  salary: number;
  /** Seasons remaining including the current one. 0 = expired (offseason). */
  years: number;
}

export interface Injury { weeks: number; desc: string; /** Picked up this week: the first weekly heal is skipped. */ fresh?: boolean }

export interface PlayerSeason { year: number; teamId: number; age: number; ovr: number; stats: StatLine }

export interface Player {
  id: number;
  name: string;
  pos: Pos;
  age: number;
  ratings: Ratings;
  /** Hidden ceiling for overall (1-100). */
  potential: number;
  /** A prospect's surprise, hidden from everyone: how far his real ceiling is from the one the scouts see
   *  (busts below, steals above). It shows over his first two summers, then is gone. */
  fate?: number;
  /** Half the surprise has shown already. */
  fateHalf?: boolean;
  /** Fresh legs, 0-100 (100 when missing): heavy minutes wear them down over the weeks, rest brings them back. */
  legs?: number;
  /** Warned already that he is running on empty (cleared once he has rested). */
  legsWarned?: boolean;
  /** A sleeper's hidden upside: how much higher his real ceiling is than the scouts' public read. */
  sleeper?: number;
  trait: Trait;
  /** 0-100 */
  morale: number;
  contract: Contract;
  /** null = free agent / undrafted prospect / retired */
  teamId: number | null;
  injury: Injury | null;
  /** Current season totals. */
  season: StatLine;
  /** Completed seasons (current season not included until it ends). */
  seasons: PlayerSeason[];
  draft: { year: number; round: number; pick: number; teamId: number } | null;
  awards: string[];
  /** Seasons spent with current team. */
  tenure: number;
  /** Sprite look: skin tone index 0-4, hair style 0-5, hair colour 0-4, height 0-2. */
  look: { skin: number; hair: number; hairColor: number; height: number };
  /** Jersey number. */
  num: number;
  retired?: boolean;
  /** College, overseas club or academy he was drafted from. */
  origin?: string;
  /** Draft prospects only: which ratings the user's scouts have revealed. */
  scouted?: boolean;
  /** A special skill he has earned (see core/badges). Kept for good. */
  badge?: BadgeId;
}

export interface StaffMember {
  id: number;
  name: string;
  role: 'OC' | 'DC';
  /** 1-5 */
  stars: number;
  /** $M per season (counts against credits upkeep, not the cap): credits per season. */
  cost: number;
  age: number;
  /** A former player coming back to coach: who he was, and whether you have seen what he is like on the bench yet. */
  legend?: { playerId: number; line: string; trait: Trait; ours: boolean; known?: boolean };
}

export type FacilityKey = 'arena' | 'training' | 'medical' | 'scouting' | 'store' | 'trophy';
export const FACILITY_KEYS: FacilityKey[] = ['arena', 'training', 'medical', 'scouting', 'store', 'trophy'];
export interface Facility {
  /** 1-5 (effective level) */
  level: number;
  /** 0-100. Degrades each week; below 50 the facility acts one level lower. */
  condition: number;
  /** Level purchased this week, takes effect next week. */
  pending?: number;
}

export interface DraftPick {
  /** Draft year (the season number whose offseason holds the draft). */
  year: number;
  round: 1 | 2;
  /** Team whose record decides the slot. */
  origTeamId: number;
}

export interface TeamRecord {
  w: number; l: number; pf: number; pa: number;
  confW: number; confL: number;
  /** positive = win streak, negative = losing streak */
  streak: number;
}

export interface TeamSeason {
  year: number; w: number; l: number;
  /** 'none' | 'R1' | 'SF' | 'F' | 'champ' = furthest playoff round reached */
  playoff: 'none' | 'R1' | 'SF' | 'F' | 'champ';
}

export interface Team {
  id: number;
  city: string;
  name: string;
  abbr: string;
  /** 0 or 1 */
  conf: number;
  colors: { primary: string; secondary: string };
  /** Player ids. 10 normal, 12 max. */
  roster: number[];
  /** Five starter ids in PG, SG, SF, PF, C slot order. */
  lineup: number[];
  /** The backup the coach has named for each starter slot (null or missing: the best fit is chosen for him). */
  backups?: (number | null)[];
  /** How much the bench plays: a tight rotation leans on the starters, a deep one shares the minutes. */
  depth?: 'tight' | 'normal' | 'deep';
  staff: { oc: StaffMember | null; dc: StaffMember | null };
  facilities: Record<FacilityKey, Facility>;
  picks: DraftPick[];
  record: TeamRecord;
  /** Dead cap from cut players, $M, charged this season. */
  deadCap: number;
  history: TeamSeason[];
  titles: number[];
  /** Numbers hung in the rafters: nobody on the team wears them again. */
  retired?: RetiredNumber[];
  /** AI direction, re-evaluated each season. */
  strategy: 'contend' | 'middle' | 'rebuild';
  /** 0-100 market size/prestige; affects attendance and FA interest. */
  prestige: number;
  /** Mid-level exception already used this season. */
  mleUsed?: boolean;
  /** The club's head coach, when it is not you (named the first time he is needed). */
  coachName?: string;
}

export interface BoxLine extends StatLine { playerId: number; starter: boolean }

export interface GameResult {
  homeId: number; awayId: number;
  homeScore: number; awayScore: number;
  /** Points per quarter (plus OT periods). */
  homeQ: number[]; awayQ: number[];
  box: { home: BoxLine[]; away: BoxLine[] };
  ot: number;
  /** Player id of the game's top performer. */
  topPerformer: number;
}

export interface ScheduledGame {
  id: number;
  /** Week number: regular-season weeks, then one playoff round per week. */
  week: number;
  /** Game day within the season (every team plays at most once a day). */
  day: number;
  homeId: number; awayId: number;
  played: boolean;
  homeScore?: number; awayScore?: number;
  /** Full result kept only for the user's games this season. */
  result?: GameResult;
  playoff?: boolean;
}

export interface PlayoffSeries {
  round: 1 | 2 | 3;
  /** conf 0/1, or 2 for the final */
  conf: number;
  highId: number; lowId: number;
  winnerId?: number;
  /** Most recent game of the series. */
  gameId?: number;
  highW: number; lowW: number;
  games: number[];
}
export interface Playoffs { series: PlayoffSeries[]; championId?: number }

export interface NewsItem {
  year: number; week: number;
  kind: 'game' | 'trade' | 'injury' | 'signing' | 'award' | 'league' | 'team' | 'owner' | 'draft' | 'staff';
  text: string;
  /** True if it concerns the user's team. */
  mine?: boolean;
  /** Running number, to tell new stories from ones already read. */
  n?: number;
  /** A story big enough for everyone's front page: a champion, a blockbuster, a record. */
  big?: boolean;
  /** A ranked list attached to the story (a reporter's all-time top ten). */
  list?: {
    /** What is being ranked: the greatest players ever (the default), the sixteen clubs, or this season's MVP race. */
    kind?: 'goat' | 'power' | 'mvp';
    title?: string;
    by: string; outlet: string; motto: string;
    /** Best first. `playerId` is -1 on a list of clubs; `move` is places gained since the last such list (99: new on it). */
    rows: { playerId: number; teamId?: number; name: string; team: string; note: string; move?: number; mine?: boolean }[];
  };
}

export type EffectKind =
  | 'morale'      // the featured player's morale
  | 'teamMorale'  // everyone on the roster
  | 'fans' | 'owner' | 'credits' | 'rep'
  | 'injury'      // featured player injured for v weeks
  | 'suspend'     // featured player unavailable for v weeks
  | 'rest'        // featured player sits for v weeks by your choice (benched, resting)
  | 'tradeDemand';// featured player asks out (v ignored)
/** `p`: the chance it happens (an injury risk); without it, it always does. */
export interface Effect { k: EffectKind; v: number; p?: number }

export interface EventChoice {
  label: string;
  result: string;
  effects: Effect[];
  /** Different outcome when the featured player has this trait. */
  byTrait?: Partial<Record<Trait, { result: string; effects: Effect[] }>>;
}
export interface EventTemplate {
  id: string;
  title: string;
  /** Tokens: {player} {team} {city} {coach} {owner} {opp} */
  text: string;
  /** Who the event features. */
  subject: 'star' | 'rookie' | 'benched' | 'captain' | 'unhappy' | 'veteran' | 'any' | 'none';
  /** Only fires if the subject has one of these traits. */
  traits?: Trait[];
  choices: EventChoice[];
}
export interface PendingEvent { templateId: string; playerId: number | null; oppId?: number }

export interface OwnerGoal {
  kind: 'wins' | 'playoffs' | 'semis' | 'finals' | 'title' | 'develop';
  /** wins target for 'wins' */
  target?: number;
  text: string;
  done?: boolean; failed?: boolean;
}

export interface CoachCareer {
  name: string;
  /** 0-100 reputation */
  rep: number;
  w: number; l: number; playoffW: number; playoffL: number;
  titles: number; seasons: number; fired: number;
  /** `low`: the club was among the league's weakest when he took over; `afterFire`: the first job after a sacking. */
  stops: { teamId: number; from: number; to: number | null; w: number; l: number; titles: number; low?: boolean; afterFire?: boolean;
    /** A bigger club pays more for every game (0.2 = +20%). */ payBoost?: number;
    /** Offers turned down to stay at this club. */ turnedDown?: number }[];
  look: { skin: number; hair: number; hairColor: number };
  /** Seasons you were Coach of the Year. */
  coy?: number[];
}

export interface SeasonHistory {
  year: number;
  championId: number; runnerUpId: number;
  mvp: { playerId: number; name: string; teamId: number; line: string } | null;
  /** Coach of the Year: who, for which club, and why. */
  coy?: { teamId: number; name: string; line: string };
  awards: { award: string; playerId: number; name: string; teamId: number; line?: string }[];
  userTeamId: number; userW: number; userL: number; userPlayoff: TeamSeason['playoff'];
}

export interface RecordEntry { value: number; playerId: number; name: string; year: number; teamId: number }
/** Franchise records for the user's current team, keyed e.g. 'game.pts', 'season.pts', 'career.pts'. */
export type RecordBook = Record<string, RecordEntry>;

export interface RetiredNumber { num: number; playerId: number; name: string; year: number; seasons: number }

export interface HallOfFamer {
  playerId: number; name: string; pos: Pos; yearRetired: number;
  teamId: number; career: StatLine; seasons: number; awards: string[]; peakOvr: number;
}

export type Difficulty = 'easy' | 'normal' | 'hard';
export interface Settings { sound: boolean; difficulty: Difficulty; haptics: boolean; /** Soundtrack on/off (on when missing). */ music?: boolean; /** Assistant GM does the weekly chores by himself. */ assistant?: boolean }

/** Season shape, chosen at New Game. */
export interface Calendar {
  /** Regular-season games per team. */
  games: number;
  /** Game days per week. */
  perWeek: number;
  regWeeks: number;
  /** Trades close once this week has been played. */
  deadlineWeek: number;
  /** Wins needed to take a playoff series. */
  seriesWins: number;
}

export type Phase = 'regular' | 'playoffs' | 'offseason';
export type OffseasonStep = 'awards' | 'retirements' | 'contracts' | 'draft' | 'freeAgency' | 'camp' | 'done';

export interface FreeAgentOffer { teamId: number; salary: number; years: number; /** Made by the user's rival to keep him from the user. */ rival?: boolean }

export interface OffseasonState {
  step: OffseasonStep;
  /** All-time greats (top 10 ever) who retired this summer, with where they rank: they get a farewell. */
  farewells?: { id: number; rank: number }[];
  /** A summer without a farewell honors one great from the past instead (each one once). */
  tribute?: { id: number; rank: number };
  /** Draft order as team ids (2 rounds, 32 entries) and index of the pick on the clock. */
  draftOrder: { teamId: number; round: 1 | 2; pick: number }[];
  /** Award stories held back until Awards Night is over. */
  awardNews?: { text: string; mine: boolean; big: boolean }[];
  draftIdx: number;
  /** Prospect player ids still on the board. */
  prospects: number[];
  /** Free agency day 1..FA_DAYS; user offers awaiting decision. */
  faDay: number;
  userOffers: Record<number, FreeAgentOffer>;
  retired: number[];
  /** Players whose numbers your club retired this summer: the ceremony. */
  jerseys?: number[];
  campSpent: number;
  /** Log lines shown on the step screens. */
  log: string[];
  jobOffers?: number[];
  /** This summer's job offers, with what each club brings (newer saves; older ones only have the ids). */
  offers?: import('./org/jobs').JobOffer[];
  /** What the club was paid for awards won by the user's players this season. */
  awardRewards?: { award: string; playerId: number; credits: number; fans: number }[];
  /** The awards ceremony has been watched (or skipped). */
  awardsSeen?: boolean;
  /** Overall of each of the user's players before and after the summer. */
  progress?: { playerId: number; before: number; after: number }[];
  /** The draft-lottery reveal has been watched (or skipped). */
  lotterySeen?: boolean;
  /** Camp shootaround sessions used this offseason. */
  campDrills?: number;
}

/** The user's rivalry: who it is with, how hot it runs, and the record against every club. */
export interface Rivalry {
  teamId: number;
  /** 0-100: cold, warm, hot, blood feud. */
  heat: number;
  /** Season it started. */
  since: number;
  /** All-time record against each club, by team id. */
  h2h: Record<number, { w: number; l: number }>;
  /** Bad blood with other clubs: enough of it and one of them becomes the rival. */
  grudge: Record<number, number>;
  /** The last time it boiled over. */
  lastFight?: { year: number; week: number };
}

export interface Save {
  version: number;
  createdAt: number;
  savedAt: number;
  /** Seeded RNG state (uint32). */
  rng: number;
  nextId: number;
  /** Season number starting at 1. */
  year: number;
  phase: Phase;
  /** Next week to play: 1-14 regular, 15-17 playoffs. */
  week: number;
  teams: Team[];
  /** All players ever (active, free agents, prospects, retired with history). */
  players: Record<number, Player>;
  freeAgents: number[];
  staffPool: StaffMember[];
  schedule: ScheduledGame[];
  playoffs: Playoffs | null;
  userTeamId: number;
  coach: CoachCareer;
  credits: number;
  /** Retired players whose number you chose not to retire: not asked again. */
  jerseyPassed?: number[];
  rivalry?: Rivalry;
  /** Record chases already announced this season ('year:key:playerId'). */
  recordWatch?: string[];
  owner: { name: string; approval: number; goals: OwnerGoal[] };
  /** 0-100 fan support for the user's team. */
  fans: number;
  captainId: number | null;
  news: NewsItem[];
  /** The last story number written, and the last one the user has seen on the News screen. */
  newsSerial?: number;
  newsRead?: number;
  pendingEvent: PendingEvent | null;
  /** Event template ids already seen this season. */
  seenEvents: string[];
  history: SeasonHistory[];
  records: RecordBook;
  hallOfFame: HallOfFamer[];
  /** Retired greats who have had their summer tribute. */
  tributed?: number[];
  /** The season whose ring night has been held (the season after a title). */
  ringNight?: number;
  /** The summer whose invite was turned down. */
  inviteDone?: number;
  /** A game of yours being played right now, and the score when last seen: if it is left unfinished (a reload, the app
   *  closed), it is finished without you, and a game you were losing is a loss. */
  liveGame?: { gameId: number; me: number; them: number };
  /** What each club was expected to win this season (win share by team id), set as the season starts. */
  expect?: { year: number; pct: number[] };
  offseason: OffseasonState | null;
  settings: Settings;
  /** Set when the owner fires the coach: team ids offering a job. */
  fired?: { offers: number[] } | null;
  /** Players who have asked for a trade. */
  tradeDemands: number[];
  /** Scouting points left this season. */
  scoutPoints: number;
  /** Milestones already paid out, e.g. 'wins10'. */
  milestones: string[];
  calendar?: Calendar;
  /** Fractions of a credit earned but not yet paid out. */
  creditCarry?: number;
  /** Next draft's prospects (player ids); scoutable during the season. */
  draftClass: number[];
  /** A trade an AI team has put to the user, waiting for an answer. */
  tradeOffer: { aId: number; bId: number; aGives: { players: number[]; picks: DraftPick[] }; bGives: { players: number[]; picks: DraftPick[] } } | null;
}
