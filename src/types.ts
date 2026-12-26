import { t } from './i18n';

export const POSITIONS = ['SP', 'RP', 'CP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'] as const;
export type Position = (typeof POSITIONS)[number];

export const LEVELS = ['MLB', 'AAA', 'AA', 'A+', 'A', 'Rookie'] as const;
export type Level = (typeof LEVELS)[number];
/** Display names: the stored value stays 'MLB' so saved data keeps working. */
export const levelLabel = (l: Level) => (l === 'MLB' ? t('Primer equipo') : l);

export const CONTRACT_STATUSES = ['Firmado', 'Arbitraje', 'Pre-arbitraje', 'Opción', 'Agente libre'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export type Hand = 'R' | 'L' | 'S';

/** Ratings shown on the game's player cards. All optional: fill in what you have. */
export interface Ratings {
  // Hitting
  contactR?: number;
  contactL?: number;
  powerR?: number;
  powerL?: number;
  vision?: number;
  discipline?: number;
  clutch?: number;
  // Fielding / running
  fielding?: number;
  armStrength?: number;
  armAccuracy?: number;
  reaction?: number;
  speed?: number;
  stealing?: number;
  // Pitching
  stamina?: number;
  hPer9?: number;
  kPer9?: number;
  bbPer9?: number;
  hrPer9?: number;
  pitchingClutch?: number;
  velocity?: number;
  control?: number;
  pitchBreak?: number;
}

export interface Contract {
  /** Annual salary in millions of dollars */
  salary: number;
  yearsLeft: number;
  status: ContractStatus;
}

export interface Player {
  id: string;
  name: string;
  primaryPosition: Position;
  secondaryPositions: Position[];
  age: number;
  overall: number;
  potential?: string; // A, B, C, D, or a number
  bats: Hand;
  throws: Hand;
  level: Level;
  contract: Contract;
  ratings: Ratings;
  notes?: string;
  /** Season of the save when you last read or typed him; without it, he is as the first season began */
  seen?: number;
  /** Where the player is: undefined = your team, 'FA' = free agent, 'RET' = retired, otherwise another team's name */
  team?: string;
}

/** What a photo showed of a player who is not in your save (his name is in his id, see guestId()). */
export interface Guest { bats?: Hand; ovr?: number }

/** A change of team you made by hand (signing, trade or edit), for the transaction log. */
export interface LogEntry {
  id: string;
  /** Day of your save (YYYY-MM-DD) */
  d: string;
  kind: 'sign' | 'trade' | 'edit';
  /** Teams by abbreviation, 'FA' for free agents, 'RET' for retired. `level` and `contract`: before the change, to undo it. */
  players: { id: string; name: string; pos: Position; from: string; to: string; level: Level; contract: Contract }[];
}

/** American or National League. */
export type LeagueKey = 'A' | 'N';

/** A playoff game of your save, seen from the team you had. */
export interface PlayoffGame { date: string; team: string; rival: string; away: boolean; runs: number; rivalRuns: number }

/** Playoffs of your save. */
export interface SavePlayoffs {
  /**
   * Teams by seed (6 per league, '' = unknown). Until there are, the bracket follows the standings;
   * they are noted with the first result or when you correct them.
   */
  seeds?: Partial<Record<LeagueKey, string[]>>;
  /**
   * The seeds were noted along with a result, not corrected by hand: the bracket still follows the
   * standings, and these are only used when the standings no longer have the whole league.
   */
  auto?: boolean;
  /** Seeds the standings gave when you corrected yours (or chose to keep them), not to ask again. */
  seen?: Partial<Record<LeagueKey, string[]>>;
  /** Games won by each team, by series key (see src/playoffs.ts). */
  series?: Record<string, { a: string; b: string; x: number; y: number }>;
  /** Games of your own series. */
  games?: PlayoffGame[];
}

/** How far a team got: World Series won or lost, League Championship, Division Series, Wild Card Series, or no playoffs. */
export type SeasonResult = 'champion' | 'final' | 'league' | 'division' | 'wild' | 'out';
/** `team`: abbreviation, when known */
export interface Award { name: string; team?: string }

/** How a team's season ended, in your save or in real life. */
export interface SeasonOutcome {
  w?: number;
  l?: number;
  /** Place in its division */
  place?: number;
  result?: SeasonResult;
  /** Team of its last series, and that series' score (the team's wins first) */
  rival?: string;
  score?: [number, number];
  /** Playoff games won and lost */
  po?: [number, number];
  champion?: string;
  /** MVP and Cy Young of the team's league, and World Series MVP */
  mvp?: Award;
  cy?: Award;
  ws?: Award;
}

/** What you did in a season. */
export interface SeasonMoves {
  /** Real moves your save has, out of the important ones */
  done: number;
  total: number;
  /** Real trades you skipped */
  skipped: number;
  /** Players who really retired and you kept */
  kept: string[];
  /** Your own trades */
  trades: string[];
  /** Free agents you signed on your own */
  signings: number;
}

/** What is kept when you close a season. */
export interface ClosedSeason extends SeasonOutcome {
  team: string;
  moves: SeasonMoves;
  /** Your starters when it was closed («C Alejandro Kirk») */
  starters: string[];
  /** Every team's players when it was closed, by abbreviation (names) */
  rosters: Record<string, string[]>;
  note?: string;
}

export interface Franchise {
  id: string;
  name: string;
  team: string;
  season: number;
  /** Team payroll budget in millions */
  budget?: number;
  /** League teams (cities by default, renamable on the device) */
  teams?: import('./league').LeagueTeam[];
  /** Your team within `teams` */
  myTeamId?: string;
  /** Day your save is on (YYYY-MM-DD) */
  currentDate?: string;
  /** Results in your save, keyed by gameKey(): [your runs, rival runs] */
  results?: Record<string, [number, number]>;
  /** Standings of your save, read from a photo or typed: W-L by team abbreviation */
  saveStandings?: {
    date: string;
    /** In the order of the table: the app does not know the game's tiebreakers, so level teams keep the order they have here (see src/saveStandings.ts). */
    rows: Record<string, [number, number]>;
    /** Your team's results that `rows` already count (set when typed by hand); later ones are added on top. */
    counted?: { team: string; results: Record<string, [number, number]> };
  };
  /** Playoffs of the season being played */
  playoffs?: SavePlayoffs;
  /** Batting orders read from a photo of the game's lineup screen, by game key: player ids of each side, in order. */
  lineups?: Record<string, {
    mine?: string[]; theirs?: string[];
    /** Positions of each order, as in the photo ('' = not read) */
    pos?: { mine?: string[]; theirs?: string[] };
    /** Batters of the photo who are not in your save, by id */
    guests?: Record<string, Guest>;
  }>;
  /** Starting pitchers you chose for a game instead of the probable ones, by game key (player ids). */
  starters?: Record<string, { mine?: string; theirs?: string }>;
  /** Your team as set in the game's Lineups screens: batting orders vs right/left-handers and the rotation (player ids, in order). */
  myLineups?: { RHP?: string[]; LHP?: string[]; rotation?: string[]; /** Positions of each order, as in the photo */ pos?: { RHP?: string[]; LHP?: string[] } };
  /** Players you marked as injured in the rosters, by id, with who starts in their place if you chose him. */
  injured?: Record<string, { sub?: string }>;
  /** Starters you changed by hand in the rosters, by team id: who plays at each position, and the rotation (player ids). */
  setStarters?: Record<string, { at?: Partial<Record<Position, string>>; rotation?: string[] }>;
  /** Real moves of the season you decided on, by move id. `prev`: where each player it took was before (null = your team). `to`: team he signed with in your save, when it was another. */
  moves?: Record<string, { s: 'done' | 'skipped'; prev?: Record<string, string | null>; to?: string }>;
  /** Changes of team you made by hand */
  log?: LogEntry[];
  /** `myLineups` of the teams you had before changing team, by team id */
  otherLineups?: Record<string, Franchise['myLineups']>;
  /** Franchise players you marked, by team id (normalised names). A team that isn't here shows the app's proposal. */
  franchisePlayers?: Record<string, string[]>;
  /** How the assistant weighs now vs. future */
  strategy?: Strategy;
  /** Seasons already played in this save */
  past?: { season: number; team?: string; results?: Franchise['results']; saveStandings?: Franchise['saveStandings']; playoffs?: SavePlayoffs; /** Missing in seasons left behind without closing them */ closed?: ClosedSeason }[];
  /** Scout mode: tell me when the real season shows a new hidden gem */
  scout?: boolean;
  players: Player[];
  createdAt: string;
  updatedAt: string;
}

export const RATING_GROUPS: { title: string; fields: { key: keyof Ratings; label: string }[] }[] = [
  {
    title: 'Bateo',
    fields: [
      { key: 'contactR', label: 'Contacto vs D' },
      { key: 'contactL', label: 'Contacto vs Z' },
      { key: 'powerR', label: 'Potencia vs D' },
      { key: 'powerL', label: 'Potencia vs Z' },
      { key: 'vision', label: 'Visión' },
      { key: 'discipline', label: 'Disciplina' },
      { key: 'clutch', label: 'Clutch' },
    ],
  },
  {
    title: 'Defensa y velocidad',
    fields: [
      { key: 'fielding', label: 'Fildeo' },
      { key: 'armStrength', label: 'Fuerza brazo' },
      { key: 'armAccuracy', label: 'Precisión brazo' },
      { key: 'reaction', label: 'Reacción' },
      { key: 'speed', label: 'Velocidad' },
      { key: 'stealing', label: 'Robo' },
    ],
  },
  {
    title: 'Pitcheo',
    fields: [
      { key: 'stamina', label: 'Resistencia' },
      { key: 'hPer9', label: 'H/9' },
      { key: 'kPer9', label: 'K/9' },
      { key: 'bbPer9', label: 'BB/9' },
      { key: 'hrPer9', label: 'HR/9' },
      { key: 'pitchingClutch', label: 'Clutch pitcheo' },
      { key: 'velocity', label: 'Velocidad lanz.' },
      { key: 'control', label: 'Control' },
      { key: 'pitchBreak', label: 'Quiebre' },
    ],
  },
];

export const isPitcher = (p: Position) => p === 'SP' || p === 'RP' || p === 'CP';

export const FREE_AGENT = 'FA';
/** Kept in the franchise, out of every list, so a retirement can be undone. */
export const RETIRED = 'RET';
export const isRetired = (p: Player) => p.team === RETIRED;
export const isMine = (p: Player) => !p.team;
export const isFreeAgent = (p: Player) => p.team === FREE_AGENT;
export const teamLabel = (p: Player) => (!p.team ? t('Mi equipo') : p.team === FREE_AGENT ? t('Agente libre') : p.team === RETIRED ? t('Retirado') : p.team);

export type Strategy = 'win' | 'balanced' | 'rebuild';
export const STRATEGIES: { id: Strategy; label: string; hint: string }[] = [
  { id: 'win', label: 'Ganar ya', hint: 'Prioriza el rendimiento inmediato aunque sean veteranos caros.' },
  { id: 'balanced', label: 'Equilibrado', hint: 'Busca mejorar sin hipotecar el futuro.' },
  { id: 'rebuild', label: 'Reconstruir', hint: 'Prioriza juventud, potencial y contratos baratos.' },
];
