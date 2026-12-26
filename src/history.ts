import { NINE, rosterNine, rotationOf } from './starters';
import { myTeam, nickname, teamByAbbr, teamsOf } from './league';
import { abbrOf, isKeyMove, type Move, type MoveIndex } from './moves';
import { allSeries, linesOf, saveBracket, saveSeeds, seriesOfTeam, type Bracket, type RealBracket } from './playoffs';
import { byPct, type RealLine } from './realLeague';
import { saveRows } from './saveStandings';
import { keyDates, type Schedule } from './schedule';
import { FREE_AGENT, RETIRED, type Award, type ClosedSeason, type Franchise, type LogEntry, type SeasonMoves, type SeasonOutcome, type SeasonResult } from './types';

/**
 * The seasons of your save next to the real one, as in the basketball app (Agenda → Temporadas and
 * Franquicia). Closing a season keeps how it ended (W-L, playoffs, champion, awards), what you did and
 * the rosters as they were; it is stored in `past`, with the results the season left.
 */

/** How far a team got, from best to worst. */
export const RESULTS: SeasonResult[] = ['champion', 'final', 'league', 'division', 'wild', 'out'];
export const inPlayoffs = (r?: SeasonResult) => !!r && r !== 'out';
export const wonLeague = (r?: SeasonResult) => r === 'champion' || r === 'final';

/** Drops the keys without a value, so saves stay small. */
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

type Rows = Record<string, [number, number]>;
type Past = NonNullable<Franchise['past']>[number];

/* How a season ended ----------------------------------------------------------- */

const LOST_IN: SeasonResult[] = ['wild', 'division', 'league', 'final'];

/** The team's path through a bracket; `seeded` = every place of its league is known. */
function pathOf(b: Bracket, team: string, seeded: boolean): SeasonOutcome {
  const champion = b.final.winner;
  const last = seriesOfTeam(b, team);
  if (!last) return tidy({ champion, result: seeded ? ('out' as const) : undefined });
  if (!last.winner || (last.winner === team && last.round < 4)) return tidy({ champion });
  const own = (s: typeof last): [number, number] => (s.a === team ? [s.x, s.y] : [s.y, s.x]);
  const [w, l] = allSeries(b).filter((s) => s.a === team || s.b === team).map(own).reduce(([a, c], [x, y]) => [a + x, c + y], [0, 0]);
  return tidy({ champion, result: last.winner === team ? 'champion' : LOST_IN[last.round - 1], rival: last.a === team ? last.b : last.a, score: own(last), po: [w, l] as [number, number] });
}

/** Place in the division; only with its five teams in the table. */
function placeOf(f: Franchise, rows: Rows | undefined, team: string): number | undefined {
  const me = teamByAbbr(f, team);
  if (!me || !rows) return undefined;
  const division = teamsOf(f).filter((x) => x.league === me.league && x.division === me.division);
  if (!division.every((x) => rows[x.abbr] && rows[x.abbr][0] + rows[x.abbr][1] > 0)) return undefined;
  return linesOf(rows).filter((r) => division.some((x) => x.abbr === r.abbr)).sort(byPct).findIndex((r) => r.abbr === team) + 1;
}

/** The save as it was when a past season ended, enough to read its standings and bracket. */
const asPast = (f: Franchise, p: Past): Franchise => ({
  ...f, season: p.season, results: p.results, saveStandings: p.saveStandings, playoffs: p.playoffs,
  myTeamId: teamsOf(f).find((x) => x.abbr === p.team)?.id ?? f.myTeamId,
});

/** Your season as your standings, results and bracket say (what «Cerrar temporada» fills in). */
export function myOutcome(f: Franchise, schedule: Schedule): SeasonOutcome {
  const team = myTeam(f);
  if (!team) return {};
  const rows = saveRows(f, schedule[team.abbr] ?? []);
  const games = Object.values(f.results ?? {});
  const w = games.filter(([a, b]) => a > b).length;
  const wl = rows?.[team.abbr] ?? (games.length ? [w, games.length - w] : undefined);
  const p = f.playoffs ?? {};
  const seeds = saveSeeds(p, rows, teamsOf(f));
  const mine = seeds[team.league === 'Liga Americana' ? 'A' : 'N'];
  // Not in the bracket: out of it, but only once the playoffs have results.
  const seeded = mine.length > 0 && mine.every(Boolean) && !!(p.series || p.games?.length);
  return tidy({ ...(wl && wl[0] + wl[1] > 0 ? { w: wl[0], l: wl[1] } : {}), place: placeOf(f, rows, team.abbr), ...pathOf(saveBracket(p, seeds), team.abbr, seeded) });
}

/** The real season of a team up to the day given to `lines` and `real`; null while nothing has been played. */
export function realOutcome(f: Franchise, team: string, lines: RealLine[], real: RealBracket | null): SeasonOutcome | null {
  const mine = lines.find((x) => x.abbr === team);
  if (!mine || !(mine.w + mine.l)) return null;
  const key = teamByAbbr(f, team)?.league === 'Liga Americana' ? 'A' : 'N';
  const rows: Rows = Object.fromEntries(lines.map((x) => [x.abbr, [x.w, x.l]]));
  return tidy({ w: mine.w, l: mine.l, place: placeOf(f, rows, team), ...(real ? pathOf(real.bracket, team, true) : {}), mvp: real?.awards[key].mvp, cy: real?.awards[key].cy, ws: real?.awards.ws });
}

/* What you did ------------------------------------------------------------------ */

const inSeason = (season: number) => {
  const from = keyDates(season)[0].date, to = keyDates(season + 1)[0].date;
  return (x: LogEntry) => x.d >= from && x.d < to;
};

/** «Tarik Skubal, Riley Greene → Dodgers; Will Smith → Tigers» */
function tradeTitle(f: Franchise, x: LogEntry): string {
  const to = new Map<string, string[]>();
  for (const p of x.players) to.set(p.to, [...(to.get(p.to) ?? []), p.name]);
  return [...to].map(([abbr, names]) => { const tm = teamByAbbr(f, abbr); return `${names.join(', ')} → ${tm ? nickname(tm) : abbr}`; }).join('; ');
}

/** What you did in a season: the real moves you copied or skipped (only the first one has them) and your own. */
export function movesOf(f: Franchise, season: number, team: string, moves: Move[], index: MoveIndex): SeasonMoves {
  const real = moves.filter((m) => m.k !== 'f' && isKeyMove(m, index, team)).map((m) => ({ m, s: index.status(m) })).filter((x) => x.s !== 'absent');
  const own = (f.log ?? []).filter(inSeason(season));
  return {
    done: real.filter((x) => x.s === 'done' || x.s === 'included').length,
    total: real.length,
    skipped: real.filter((x) => x.m.k === 't' && x.s === 'skipped').length,
    kept: real.flatMap((x) => (x.m.k === 'x' && x.s === 'skipped' ? [x.m.n] : [])),
    trades: own.filter((x) => x.kind === 'trade').map((x) => tradeTitle(f, x)),
    signings: own.filter((x) => x.kind !== 'trade').flatMap((x) => x.players).filter((p) => p.from === FREE_AGENT && p.to === team).length,
  };
}

/** Every team's players by name, best first, and your starters by position. */
export function rostersOf(f: Franchise): Pick<ClosedSeason, 'starters' | 'rosters'> {
  const at = abbrOf(f);
  const rosters: Record<string, string[]> = {};
  for (const p of [...f.players].sort((a, b) => b.overall - a.overall)) {
    const abbr = at(p);
    if (p.level === 'MLB' && abbr !== FREE_AGENT && abbr !== RETIRED) (rosters[abbr] ??= []).push(p.name);
  }
  // The usual ones, also when somebody is injured that day.
  const { nine } = rosterNine(f, undefined, false);
  const ace = rotationOf(f, undefined, false).list[0];
  const starters = [...NINE, 'SP' as const].flatMap((pos) => { const p = pos === 'SP' ? ace : nine[pos]; return p ? [`${pos} ${p.name}`] : []; });
  return { rosters, starters };
}

/* Closed seasons ----------------------------------------------------------------- */

/** Puts (or takes away) what was saved on closing a season you already played. */
export const withClosed = (f: Franchise, season: number, closed: ClosedSeason | undefined): Franchise =>
  ({ ...f, past: (f.past ?? []).map((p) => (p.season === season ? { ...p, closed: closed && tidy(closed) } : p)) });

export interface SeasonRow {
  season: number;
  active: boolean;
  closed?: ClosedSeason;
  /** Your team that season */
  team?: string;
  mine: SeasonOutcome;
  moves: SeasonMoves;
  real: SeasonOutcome | null;
}

/** Your seasons, oldest first; `realOf` gives the real one of a team, which only the first season has. */
export function seasonRows(f: Franchise, schedule: Schedule, moves: Move[], index: MoveIndex, realOf: (season: number, team: string) => SeasonOutcome | null): SeasonRow[] {
  const row = (g: Franchise, active: boolean, closed?: ClosedSeason): SeasonRow => {
    const team = closed?.team ?? myTeam(g)?.abbr;
    return {
      season: g.season, active, closed, team,
      mine: closed ?? myOutcome(g, schedule),
      // Without the picture taken on closing it, a past season only knows your own moves.
      moves: closed?.moves ?? movesOf(f, g.season, team ?? '', active ? moves : [], index),
      real: team ? realOf(g.season, team) : null,
    };
  };
  return [...(f.past ?? []).map((p) => row(asPast(f, p), false, p.closed)), row(f, true)];
}

/* All the seasons together ------------------------------------------------------- */

export interface Totals {
  seasons: number; w: number; l: number; po: [number, number]; playoffs: number;
  /** Seasons of each trophy */
  titles: number[]; pennants: number[];
  /** Awards won by players of the team */
  mvp: Won[]; cy: Won[]; ws: Won[];
}
export interface Won { name: string; season: number }

export function totalsOf(list: { season: number; team: string; o: SeasonOutcome }[]): Totals {
  const sum = (pick: (o: SeasonOutcome) => number | undefined) => list.reduce((n, x) => n + (pick(x.o) ?? 0), 0);
  const won = (k: 'mvp' | 'cy' | 'ws') => list.flatMap(({ season, team, o }) => (o[k]?.team === team ? [{ name: (o[k] as Award).name, season }] : []));
  return {
    seasons: list.length, w: sum((o) => o.w), l: sum((o) => o.l), po: [sum((o) => o.po?.[0]), sum((o) => o.po?.[1])],
    playoffs: list.filter((x) => inPlayoffs(x.o.result)).length,
    titles: list.filter((x) => x.o.result === 'champion').map((x) => x.season),
    pennants: list.filter((x) => wonLeague(x.o.result)).map((x) => x.season),
    mvp: won('mvp'), cy: won('cy'), ws: won('ws'),
  };
}

/** Longest run of titles in seasons that follow each other. */
export function titleStreak(seasons: number[]): number {
  let best = 0, run = 0;
  seasons.forEach((y, i) => { run = i && y === seasons[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}
