/** Who starts for a team: the usual ones, the changes you make by hand and the injuries you note in the rosters. */
import { SLOTS, playsPosition, teamDepth, type PositionDepth } from './analysis';
import { myTeam, teamsOf } from './league';
import { isPitcher, type Franchise, type Player, type Position } from './types';

/** The nine spots of the batting order. */
export const NINE: Position[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];

/** Starter of each position. */
export type Nine = Partial<Record<Position, Player>>;

/** Key of a team in `Franchise.setStarters`. `team` as players store it: undefined = yours. */
const keyOf = (f: Franchise, team?: string) => (team === undefined ? myTeam(f)?.id : teamsOf(f).find((x) => x.name === team)?.id) ?? team ?? '';
const squadOf = (f: Franchise, team?: string) => f.players.filter((p) => p.team === team);

export const isInjured = (f: Franchise, id: string) => !!f.injured?.[id];

/* Notes ------------------------------------------------------------------------- */

/** Notes a player as injured, with who starts in his place if you say so. */
export function setInjury(f: Franchise, id: string, sub?: string): Franchise {
  // Whoever gets injured no longer covers for anybody.
  const rest = Object.fromEntries(Object.entries(f.injured ?? {}).map(([k, x]) => [k, x.sub === id ? {} : x]));
  return { ...f, injured: { ...rest, [id]: sub ? { sub } : {} } };
}

export function clearInjury(f: Franchise, id: string): Franchise {
  const { [id]: _, ...rest } = f.injured ?? {};
  return { ...f, injured: rest };
}

type SetStarters = NonNullable<Franchise['setStarters']>[string];
export const setStartersOf = (f: Franchise, team?: string): SetStarters | undefined => f.setStarters?.[keyOf(f, team)];
const write = (f: Franchise, team: string | undefined, next: SetStarters): Franchise => ({ ...f, setStarters: { ...f.setStarters, [keyOf(f, team)]: next } });

/** Puts a player to start at a position. */
export function setStarter(f: Franchise, team: string | undefined, pos: Position, id: string): Franchise {
  const cur = setStartersOf(f, team);
  const at = Object.fromEntries(Object.entries(cur?.at ?? {}).filter(([, x]) => x !== id));
  return write(f, team, { ...cur, at: { ...at, [pos]: id } });
}

/** Gives a pitcher the turn of another one; if he already had one, they swap. */
export function setInRotation(f: Franchise, team: string | undefined, id: string, instead: string): Franchise {
  const now = rotationOf(f, team, false).list.map((p) => p.id);
  const rotation = now.map((x) => (x === instead ? id : x === id ? instead : x));
  return write(f, team, { ...setStartersOf(f, team), rotation });
}

/** Back to the automatic starters: all of them, or just the ones a newer photo brings. */
export function resetStarters(f: Franchise, team?: string, part?: keyof SetStarters): Franchise {
  const key = keyOf(f, team);
  if (!f.setStarters?.[key]) return f;
  const { [key]: cur, ...rest } = f.setStarters;
  if (!part) return { ...f, setStarters: rest };
  const { [part]: _, ...left } = cur;
  return { ...f, setStarters: Object.keys(left).length ? { ...rest, [key]: left } : rest };
}

/* Who starts -------------------------------------------------------------------- */

/** Best healthy player left for a position: one who plays there or, failing that, any batter of the first team. */
function nextFor(f: Franchise, squad: Player[], nine: Nine, pos: Position, injuries: boolean) {
  const used = new Set(NINE.map((x) => nine[x]?.id));
  const fit = (p: Player) => (p.primaryPosition === pos ? 2 : playsPosition(p, pos) ? 1 : 0);
  return squad
    .filter((p) => p.level === 'MLB' && !used.has(p.id) && !(injuries && isInjured(f, p.id)) && (!isPitcher(p.primaryPosition) || playsPosition(p, pos)))
    .sort((a, b) => Number(fit(b) > 0) - Number(fit(a) > 0) || b.overall + (fit(b) === 2 ? 3 : 0) - a.overall - (fit(a) === 2 ? 3 : 0))[0];
}

/**
 * The nine who start once your changes and the injuries are applied to `base`.
 * `covers`: the injured player each substitute plays for, by position.
 */
export function settleNine(f: Franchise, team: string | undefined, base: Nine, injuries = true): { nine: Nine; covers: Nine } {
  const squad = squadOf(f, team);
  const byId = new Map(squad.map((p) => [p.id, p]));
  const nine: Nine = { ...base };
  const covers: Nine = {};
  const open = new Set<Position>();
  const spotOf = (id: string) => NINE.find((x) => nine[x]?.id === id);

  for (const [pos, id] of Object.entries(setStartersOf(f, team)?.at ?? {}) as [Position, string][]) {
    const p = byId.get(id);
    const from = p && spotOf(id);
    if (!p || from === pos) continue;
    const was = nine[pos];
    nine[pos] = p;
    open.delete(pos);
    if (!from) continue;
    // The one he takes the spot from moves to the one he leaves, if he can play there.
    nine[from] = was && playsPosition(was, from) ? was : undefined;
    if (!nine[from]) open.add(from);
  }

  if (injuries) {
    const out = NINE.filter((pos) => nine[pos] && isInjured(f, nine[pos]!.id));
    for (const pos of out) { covers[pos] = nine[pos]; nine[pos] = undefined; }
    for (const pos of out) {
      const sub = byId.get(f.injured![covers[pos]!.id].sub ?? '');
      if (!sub || isInjured(f, sub.id)) { open.add(pos); continue; }
      const from = spotOf(sub.id);
      if (from) { nine[from] = undefined; open.add(from); }
      nine[pos] = sub;
    }
  }
  // NINE ends with the DH, whom anybody can be: the fielders are found first.
  const set = new Set(Object.values(setStartersOf(f, team)?.at ?? {}));
  for (const pos of NINE) {
    if (!open.has(pos)) continue;
    const next = nextFor(f, squad, nine, pos, injuries);
    // Nobody on the bench plays there: a starter who does moves over, if the bench covers his position.
    const shift = next && playsPosition(next, pos) ? undefined : NINE
      .filter((x) => x !== pos && !covers[x] && nine[x] && !set.has(nine[x]!.id) && playsPosition(nine[x]!, pos))
      .map((x) => ({ x, p: nine[x]!, sub: nextFor(f, squad, nine, x, injuries) }))
      .filter(({ x, sub }) => sub && playsPosition(sub, x))
      .sort((a, b) => b.p.overall + b.sub!.overall - a.p.overall - a.sub!.overall)[0];
    if (shift) { nine[shift.x] = shift.sub; nine[pos] = shift.p; } else nine[pos] = next;
  }
  return { nine, covers };
}

/** Your batting order as set in the game (photo of the Lineups screen), against right-handers if there is one. */
function photoNine(f: Franchise): Nine {
  const set = f.myLineups;
  const hand = set?.RHP?.length ? 'RHP' : 'LHP';
  const mine = new Map(squadOf(f).map((p) => [p.id, p]));
  const out: Nine = {};
  set?.[hand]?.forEach((id, i) => {
    const p = mine.get(id);
    const pos = (set.pos?.[hand]?.[i] || p?.primaryPosition) as Position;
    if (p && NINE.includes(pos)) out[pos] = p;
  });
  return out;
}

/** The nine of a team's roster: the ones of your photo of the game or the best at each position, with your changes and the injuries. */
export function rosterNine(f: Franchise, team?: string, injuries = true) {
  const squad = squadOf(f, team);
  const base: Nine = team === undefined ? photoNine(f) : {};
  const taken = new Set(NINE.flatMap((pos) => (base[pos] ? [base[pos]!.id] : [])));
  const depth = teamDepth(squad);
  for (const pos of NINE) {
    if (base[pos]) continue;
    const best = depth.find((d) => d.position === pos)?.players.find((p) => p.level === 'MLB' && !taken.has(p.id));
    if (best) { base[pos] = best; taken.add(best.id); }
  }
  return settleNine(f, team, base, injuries);
}

/**
 * Starting rotation of a team: the one you set by hand, the one of your photo of the game or the best five.
 * `covers`: the injured pitcher each substitute pitches for, by the substitute's id.
 */
export function rotationOf(f: Franchise, team?: string, injuries = true): { list: Player[]; covers: Map<string, Player> } {
  const squad = squadOf(f, team);
  const pick = (ids?: string[]) => (ids ?? []).flatMap((id) => squad.find((p) => p.id === id) ?? []);
  const sp = teamDepth(squad).find((d) => d.position === 'SP')!;
  const set = [setStartersOf(f, team)?.rotation, team === undefined ? f.myLineups?.rotation : undefined].map(pick).find((x) => x.length >= 3);
  const base = set ?? sp.starters.slice(0, SLOTS.SP);
  const covers = new Map<string, Player>();
  if (!injuries || !base.some((p) => isInjured(f, p.id))) return { list: base, covers };
  const used = new Set(base.map((p) => p.id));
  const free = (p?: Player) => !!p && !used.has(p.id) && !isInjured(f, p.id);
  // First the substitutes you chose, so that nobody else takes them.
  const chosen = new Map<string, Player>();
  for (const p of base) {
    const sub = squad.find((x) => x.id === f.injured?.[p.id]?.sub);
    if (sub && free(sub)) { chosen.set(p.id, sub); used.add(sub.id); }
  }
  // Without starters left, somebody from the bullpen opens.
  const relievers = squad.filter((p) => p.primaryPosition === 'RP' && p.level === 'MLB').sort((a, b) => b.overall - a.overall);
  const list = base.flatMap((p) => {
    if (!isInjured(f, p.id)) return [p];
    const sub = chosen.get(p.id) ?? sp.players.find(free) ?? relievers.find(free);
    if (!sub) return [];
    used.add(sub.id);
    covers.set(sub.id, p);
    return [sub];
  });
  return { list, covers };
}

/** The depth of a team by position, with the players who really start first. What it lacks stays as it was. */
export function depthWithStarters(f: Franchise, team: string | undefined, depth: PositionDepth[]): PositionDepth[] {
  const { nine } = rosterNine(f, team);
  const rotation = rotationOf(f, team).list;
  return depth.map((d) => {
    const first = d.position === 'SP' ? rotation : nine[d.position] ? [nine[d.position]!] : [];
    const healthy = d.starters.filter((p) => !first.includes(p) && !isInjured(f, p.id));
    const starters = [...first, ...healthy].slice(0, SLOTS[d.position]);
    return {
      ...d, starters, players: [...starters, ...d.players.filter((p) => !starters.includes(p))],
      starterAvg: starters.length ? starters.reduce((s, p) => s + p.overall, 0) / starters.length : null,
    };
  });
}
