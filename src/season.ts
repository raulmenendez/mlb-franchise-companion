import { myTeam } from './league';
import { SEASON, keyDates } from './schedule';
import { FREE_AGENT, isMine, isRetired, type ClosedSeason, type Franchise, type Player } from './types';

/** The save plays the real season: real schedule, moves, rumors and gems. From the next one on, everything is the game's own. */
export const isFirstSeason = (f: Franchise) => f.season === SEASON;

/** The rosters that come with the app have no contracts: no salary and no years means unknown. */
export const knowsContract = (p: Player) => p.contract.salary > 0 || p.contract.yearsLeft > 0;

/** Your players whose contract ends with this season. */
export const endingContracts = (f: Franchise) =>
  f.players.filter((p) => isMine(p) && knowsContract(p) && p.contract.yearsLeft <= 1).sort((a, b) => b.overall - a.overall);

/** The regular season is over: time to offer the next one. */
export const seasonIsOver = (f: Franchise) => (f.currentDate ?? '') > keyDates(f.season).find((k) => k.label === 'Fin')!.date;

/** What you did with a player whose contract ended: years of the new one, or 'out' if he left as a free agent. */
export type Renewal = number | 'out';

/**
 * The save moves on to the next season: everybody is a year older and has a year less of contract, and
 * the results, standings, playoffs and lineups start again (the old ones are kept in `past`). Overalls stay as
 * they were: only the game knows how each player changed, and the photos bring it.
 */
export function startNextSeason(f: Franchise, renewals: Record<string, Renewal>, closed?: ClosedSeason): Franchise {
  const season = f.season + 1;
  const players = f.players.map((p): Player => {
    if (isRetired(p)) return p;
    const aged = { ...p, age: p.age ? p.age + 1 : p.age };
    if (!knowsContract(p) || p.team === FREE_AGENT) return aged;
    const r = renewals[p.id];
    if (isMine(p) && r === 'out') return { ...aged, team: FREE_AGENT, contract: { salary: 0, yearsLeft: 0, status: 'Agente libre' } };
    if (isMine(p) && typeof r === 'number' && r > 0) return { ...aged, contract: { ...p.contract, yearsLeft: r, status: 'Firmado' } };
    return { ...aged, contract: { ...p.contract, yearsLeft: Math.max(0, p.contract.yearsLeft - 1) } };
  });
  return {
    ...f,
    season,
    currentDate: keyDates(season)[0].date,
    players,
    past: [...(f.past ?? []), { season: f.season, team: myTeam(f)?.abbr, results: f.results, saveStandings: f.saveStandings, playoffs: f.playoffs, closed }],
    results: undefined,
    playoffs: undefined,
    saveStandings: undefined,
    lineups: undefined,
    starters: undefined,
    injured: undefined,
  };
}

/* How recent the rosters are ------------------------------------------------------ */

/** What we know of this player is from the season being played (from the second one on, only what you have read or typed is). */
export const isUpToDate = (f: Franchise, p: Player) => isFirstSeason(f) || p.seen === f.season;

/** With this many players read this season, a team counts as read: whoever is missing is no longer there. */
const READ_TEAM = 18;
const READ_FREE_AGENTS = 5;

/** Teams (by name, '' for yours, 'FA' for the free agents) whose roster has been read this season. */
export function teamsRead(f: Franchise): Set<string> {
  const count = new Map<string, number>();
  for (const p of f.players) if (isUpToDate(f, p)) count.set(p.team ?? '', (count.get(p.team ?? '') ?? 0) + 1);
  return new Set([...count].filter(([team, n]) => n >= (team === FREE_AGENT ? READ_FREE_AGENTS : READ_TEAM)).map(([team]) => team));
}

