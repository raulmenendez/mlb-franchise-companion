import { t } from './i18n';
import { realLines, type RealGame, type RealLine } from './realLeague';
import { realResult, type Schedule } from './schedule';

/**
 * The page of a real game (Liga → Liga real → Resultados), as in the basketball app. The score and how
 * both teams are left come from the schedule the app carries; innings, leaders and box score are asked
 * to the MLB Stats API for that one game when it is opened (and kept for offline use, see vite.config.ts).
 */

const API = 'https://statsapi.mlb.com/api/v1';

/** App abbreviation → Stats API team id (the same table as in scripts/build-schedule.mjs). */
const TEAM_ID: Record<string, number> = {
  LAA: 108, ARI: 109, BAL: 110, BOS: 111, CHC: 112, CIN: 113, CLE: 114, COL: 115, DET: 116, HOU: 117,
  KC: 118, LAD: 119, WSH: 120, NYM: 121, ATH: 133, PIT: 134, SD: 135, SEA: 136, SF: 137, STL: 138,
  TB: 139, TEX: 140, TOR: 141, MIN: 142, PHI: 143, ATL: 144, CWS: 145, MIA: 146, NYY: 147, MIL: 158,
};

export type Stat = 'h' | 'hr' | 'rbi' | 'k';
export const STATS: Stat[] = ['h', 'hr', 'rbi', 'k'];
/** Best mark of a team; several names when tied. */
export interface Mark { names: string[]; value: number }

export interface BatterLine { name: string; pos: string; /** Came in for a starter */ sub: boolean; ab: number; r: number; h: number; hr: number; rbi: number; bb: number; k: number }
export interface PitcherLine { name: string; /** "W, 9-3" */ note: string; ip: string; h: number; r: number; er: number; bb: number; k: number }
export interface BoxSide {
  batters: BatterLine[];
  pitchers: PitcherLine[];
  /** Best marks of this game */
  leaders: Partial<Record<Stat, Mark>>;
  /** Season totals up to this game, among the players on the roster that day */
  season: Partial<Record<Stat, Mark>>;
  /** Runs of each inning; null when the team did not bat in it */
  innings: (number | null)[];
  hits: number;
  errors: number;
}
export interface GameDetail {
  venue?: string;
  attendance?: number;
  winner?: string;
  loser?: string;
  save?: string;
  away: BoxSide;
  home: BoxSide;
}

/* What the app reads from the Stats API. */
type Two<T> = { away: T; home: T };
interface ApiGame {
  gamePk: number;
  gameNumber: number;
  teams: Two<{ team: { id: number }; score?: number }>;
  venue?: { name?: string };
  gameInfo?: { attendance?: number };
  decisions?: Partial<Record<'winner' | 'loser' | 'save', { fullName: string }>>;
  linescore?: { innings?: Two<{ runs?: number }>[]; teams?: Two<{ hits?: number; errors?: number }> };
}
type ApiStats = Partial<Record<'atBats' | 'runs' | 'hits' | 'homeRuns' | 'rbi' | 'baseOnBalls' | 'strikeOuts' | 'earnedRuns', number>> & { inningsPitched?: string; note?: string };
interface ApiPlayer {
  person: { fullName: string };
  position?: { abbreviation?: string };
  allPositions?: { abbreviation: string }[];
  battingOrder?: string;
  stats: { batting?: ApiStats; pitching?: ApiStats };
  seasonStats?: { batting?: ApiStats; pitching?: ApiStats };
}
interface ApiBox { teams: Two<{ players: Record<string, ApiPlayer>; pitchers: number[] }> }

async function ask<T>(path: string): Promise<T> {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`MLB Stats API: ${res.status}`);
  return res.json() as Promise<T>;
}
const gamesFrom = async (query: string) =>
  (await ask<{ dates?: { games: ApiGame[] }[] }>(`schedule?sportId=1&${query}&hydrate=decisions,linescore,gameInfo`)).dates?.flatMap((d) => d.games) ?? [];

/** The game in the API. One moved by rain is under its first day there too, without a score: then it is asked by its id. */
async function findGame(g: RealGame): Promise<ApiGame> {
  const sameTeams = (await gamesFrom(`date=${g.date}&teamId=${TEAM_ID[g.home]}`)).filter((x) => x.teams.away.team.id === TEAM_ID[g.away] && x.teams.home.team.id === TEAM_ID[g.home]);
  const isIt = (x: ApiGame) => x.teams.away.score === g.awayRuns && x.teams.home.score === g.homeRuns;
  // Doubleheaders: by number, and by score when a moved game shares the number.
  const found = sameTeams.find((x) => x.gameNumber === g.n && isIt(x)) ?? sameTeams.find(isIt) ?? sameTeams.find((x) => x.teams.home.score == null);
  if (!found) throw new Error('Game not found');
  if (isIt(found)) return found;
  const moved = (await gamesFrom(`gamePks=${found.gamePk}`)).find(isIt);
  if (!moved) throw new Error('Game not found');
  return moved;
}

const best = (list: { name: string; value: number }[]): Mark | undefined => {
  const value = Math.max(0, ...list.map((x) => x.value));
  return value ? { names: list.filter((x) => x.value === value).map((x) => x.name), value } : undefined;
};
const marks = (players: ApiPlayer[], from: (p: ApiPlayer) => ApiPlayer['stats'] | undefined): Partial<Record<Stat, Mark>> => {
  const of = (value: (s: ApiPlayer['stats']) => number | undefined) => best(players.map((p) => ({ name: p.person.fullName, value: value(from(p) ?? {}) ?? 0 })));
  return { h: of((s) => s.batting?.hits), hr: of((s) => s.batting?.homeRuns), rbi: of((s) => s.batting?.rbi), k: of((s) => s.pitching?.strikeOuts) };
};

function boxSide(box: ApiBox, game: ApiGame, side: 'away' | 'home'): BoxSide {
  const team = box.teams[side];
  const players = Object.values(team.players);
  return {
    // 100, 200… are the starters; 101 came in for the first one.
    batters: players.filter((p) => p.battingOrder).sort((a, b) => Number(a.battingOrder) - Number(b.battingOrder)).map((p) => {
      const s = p.stats.batting ?? {};
      return {
        name: p.person.fullName, pos: p.allPositions?.map((x) => x.abbreviation).join('-') || p.position?.abbreviation || '', sub: Number(p.battingOrder) % 100 > 0,
        ab: s.atBats ?? 0, r: s.runs ?? 0, h: s.hits ?? 0, hr: s.homeRuns ?? 0, rbi: s.rbi ?? 0, bb: s.baseOnBalls ?? 0, k: s.strikeOuts ?? 0,
      };
    }),
    pitchers: team.pitchers.map((id) => team.players[`ID${id}`]).filter(Boolean).map((p) => {
      const s = p.stats.pitching ?? {};
      return { name: p.person.fullName, note: (s.note ?? '').replace(/[()]/g, ''), ip: s.inningsPitched ?? '0.0', h: s.hits ?? 0, r: s.runs ?? 0, er: s.earnedRuns ?? 0, bb: s.baseOnBalls ?? 0, k: s.strikeOuts ?? 0 };
    }),
    leaders: marks(players, (p) => p.stats),
    season: marks(players, (p) => p.seasonStats),
    innings: (game.linescore?.innings ?? []).map((x) => x[side]?.runs ?? null),
    hits: game.linescore?.teams?.[side]?.hits ?? 0,
    errors: game.linescore?.teams?.[side]?.errors ?? 0,
  };
}

const cache = new Map<string, Promise<GameDetail>>();
/** Innings, leaders and box score of one game. Rejects without a connection, unless it was opened before. */
export function loadGameDetail(g: RealGame): Promise<GameDetail> {
  const key = `${g.date}-${g.away}-${g.home}-${g.awayRuns}-${g.homeRuns}`;
  let detail = cache.get(key);
  if (!detail) {
    detail = (async () => {
      const game = await findGame(g);
      const box = await ask<ApiBox>(`game/${game.gamePk}/boxscore`);
      return {
        venue: game.venue?.name, attendance: game.gameInfo?.attendance || undefined,
        winner: game.decisions?.winner?.fullName, loser: game.decisions?.loser?.fullName, save: game.decisions?.save?.fullName,
        away: boxSide(box, game, 'away'), home: boxSide(box, game, 'home'),
      };
    })();
    cache.set(key, detail);
    detail.catch(() => cache.delete(key));
  }
  return detail;
}

export interface GameSide {
  abbr: string;
  /** Real standing after this game */
  line: RealLine;
  /** Streak before it ("W3") */
  streakBefore: string;
  /** Runs per game */
  scored: number;
  allowed: number;
}
export interface GameInfo { away: GameSide; home: GameSide; /** Season series up to this game */ series: [away: number, home: number] }

/** How both teams are left after the game. */
export function gameInfo(s: Schedule, g: RealGame): GameInfo {
  // Of a doubleheader, only the games up to this one.
  const upTo = (abbr: string, included: boolean) => (s[abbr] ?? []).filter((x) => realResult(x) && (x.date < g.date || (x.date === g.date && (included ? x.n <= g.n : x.n < g.n))));
  const lineOf = (abbr: string, included: boolean) => realLines({ [abbr]: upTo(abbr, included) }, '9999')[0];
  const side = (abbr: string): GameSide => {
    const line = lineOf(abbr, true);
    const n = line.w + line.l || 1;
    return { abbr, line, streakBefore: lineOf(abbr, false).streak, scored: line.rs / n, allowed: line.ra / n };
  };
  const met = upTo(g.away, true).filter((x) => x.rival === g.home).map((x) => realResult(x)!);
  return { away: side(g.away), home: side(g.home), series: [met.filter(([a, b]) => a > b).length, met.filter(([a, b]) => a < b).length] };
}

const SUFFIX = /^(?:Jr\.?|Sr\.?|I{1,3}|IV|V)$/;
/** "Pete Alonso" → "Alonso", "J. P. Crawford" → "Crawford"; "Ronald Acuña Jr." → "Acuña Jr." */
export function surname(name: string): string {
  const parts = name.split(' ');
  let first = 1;
  while (first < parts.length - 1 && /^[A-Z]\.$/.test(parts[first])) first++;
  const rest = parts.slice(first);
  return !rest.length || (rest.length === 1 && SUFFIX.test(rest[0])) ? name : rest.join(' ');
}

/** The story of the game in one line, from the winner's side. */
export function realHeadline(g: RealGame, info: GameInfo, nameOf: (abbr: string) => string, detail?: GameDetail | null): string {
  const awayWon = g.awayRuns > g.homeRuns;
  const [w, l] = awayWon ? [info.away, info.home] : [info.home, info.away];
  const me = nameOf(w.abbr), them = nameOf(l.abbr);
  const margin = Math.abs(g.awayRuns - g.homeRuns);
  const top = detail?.[awayWon ? 'away' : 'home'].leaders;
  const hr = top?.hr?.names.length === 1 && top.hr.value >= 2 ? top.hr : null;
  const rbi = top?.rbi?.names.length === 1 && top.rbi.value >= 5 ? top.rbi : null;
  const ended = l.streakBefore[0] === 'W' ? Number(l.streakBefore.slice(1)) : 0;
  const run = Number(w.line.streak.slice(1));
  if (hr) return t('{p} pega {n} jonrones y los {me} ganan a los {them}', { p: surname(hr.names[0]), n: hr.value, me, them });
  if (rbi) return t('{p} impulsa {n} carreras y los {me} ganan a los {them}', { p: surname(rbi.names[0]), n: rbi.value, me, them });
  // Same lines as the games of your save.
  if (ended >= 5) return t('Los {them} cortan la racha de {n} victorias de los {me}', { me: them, them: me, n: ended });
  if (margin >= 8) return t('Los {me} arrollan a los {them} por {n} carreras', { me, them, n: margin });
  if (Math.min(g.awayRuns, g.homeRuns) === 0) return t('Los {me} dejan a cero a los {them}', { me, them });
  if (run >= 5) return t('Los {me} ganan a los {them} y suman {n} victorias seguidas', { me, them, n: run });
  if (margin === 1) return t('Los {me} ganan a los {them} por una sola carrera', { me, them });
  return awayWon ? t('Los {me} ganan en el campo de los {them}', { me, them }) : t('Los {me} ganan en casa a los {them}', { me, them });
}
