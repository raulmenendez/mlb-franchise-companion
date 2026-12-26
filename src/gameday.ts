/** Game Day: everything about one game of your team (rival, records, probable starters, duels by position, keys). */
import { depthChart, teamDepth } from './analysis';
import { myTeam, teamByAbbr, type LeagueTeam } from './league';
import { playerOf } from './players';
import { lineupKey } from './realLineups';
import { gameKey, realResult, record, type Game, type Schedule } from './schedule';
import { type Franchise, type Player, type Position } from './types';
import { NINE, rotationOf, settleNine, type Nine } from './starters';
import { t } from './i18n';

export const DUEL_POSITIONS = NINE;

/** `mineWas`/`theirsWas`: the real player at that position when your photo puts someone else. `mineFor`/`theirsFor`: the injured player he covers for. */
export interface Duel { position: Position; mine?: Player; theirs?: Player; mineWas?: string; theirsWas?: string; mineFor?: Player; theirsFor?: Player }

/** A real starter who is not in your save yet: just his name, with no ratings. */
export function namedOnly(name: string, pos: string, team?: string): Player {
  return {
    id: `real:${name}`, name, primaryPosition: pos as Position, secondaryPositions: [], age: 0, overall: 0, bats: 'R', throws: 'R',
    level: 'MLB', contract: { salary: 0, yearsLeft: 0, status: 'Firmado' }, ratings: {}, team,
  };
}
export const isNamedOnly = (p?: Player) => !!p && p.id.startsWith('real:');

/** Where each side's starters come from: your photo of the game, the real lineup, or the app. */
export type DuelSource = 'photo' | 'real' | 'auto';
export interface LineupEntry { player?: Player; name: string; pos: string }

/**
 * The duels with the players who really start: the real lineup of that game (or the expected
 * one), and when you upload a photo of your save's lineup, that one, marking the changes.
 * Positions a lineup leaves empty keep the app's pick.
 */
export function lineupDuels(base: Duel[], lineups: Record<'mine' | 'theirs', { real: LineupEntry[]; photo: Player[]; photoPos?: (string | undefined)[] }>) {
  const source = { mine: 'auto', theirs: 'auto' } as Record<'mine' | 'theirs', DuelSource>;
  const duels: Duel[] = base.map((d) => ({ ...d }));
  for (const side of ['mine', 'theirs'] as const) {
    const { real, photo, photoPos } = lineups[side];
    const realAt = (pos: string) => real.find((r) => r.pos === pos);
    let chosen: { player?: Player; pos: string }[] | null = null;
    if (photo.length >= 3) {
      source[side] = 'photo';
      // A batter keeps the position he has in the real lineup; otherwise his own.
      // The position the photo shows; else the one he has in the real lineup; else his own.
      chosen = photo.map((p, i) => ({ player: p, pos: photoPos?.[i] || (real.find((r) => r.player?.id === p.id)?.pos ?? p.primaryPosition) }));
    } else if (real.length >= 3) {
      source[side] = 'real';
      chosen = real;
    }
    if (!chosen) continue;
    const used = new Set(chosen.map((c) => c.player?.id).filter(Boolean));
    for (const d of duels) {
      const at = chosen.find((c) => c.pos === d.position && c.player);
      const was = realAt(d.position);
      // Nobody of the lineup there: the app's pick, unless he already plays elsewhere in it.
      const auto = d[side] && !used.has(d[side]!.id) ? d[side] : undefined;
      // With nobody at all (a save without rosters), at least the real starter's name.
      d[side] = at?.player ?? auto ?? (was ? namedOnly(was.name, d.position) : undefined);
      if (was && d[side] && !isNamedOnly(d[side]) && (was.player ? was.player.id !== d[side]!.id : was.name !== d[side]!.name)) d[side === 'mine' ? 'mineWas' : 'theirsWas'] = was.name;
    }
  }
  return { duels, source };
}

/** Applies to one side of the duels the starters you changed and the injuries you noted in its roster. */
export function applyRoster(f: Franchise, duels: Duel[], side: 'mine' | 'theirs', team: string | undefined, real: LineupEntry[]): Duel[] {
  const base: Nine = Object.fromEntries(duels.map((d) => [d.position, d[side]]));
  const { nine, covers } = settleNine(f, team, base);
  const [was, covered] = side === 'mine' ? (['mineWas', 'mineFor'] as const) : (['theirsWas', 'theirsFor'] as const);
  return duels.map((d) => {
    const p = nine[d.position];
    if (p?.id === d[side]?.id) return d;
    const r = real.find((x) => x.pos === d.position);
    const same = !!r && !!p && (r.player ? r.player.id === p.id : r.name === p.name);
    return { ...d, [side]: p, [covered]: covers[d.position], [was]: r && p && !same ? r.name : undefined };
  });
}

/** Your batting order with those same changes: whoever comes in bats where the one he replaces did. */
export function orderAfter(order: string[], pos: (string | undefined)[] | undefined, before: Duel[], after: Duel[]) {
  const spotOf = (list: Duel[], id: string) => list.find((d) => d.mine?.id === id)?.position;
  const entering = after.flatMap((d) => (d.mine && !spotOf(before, d.mine.id) && !order.includes(d.mine.id) ? [{ id: d.mine.id, pos: d.position }] : []));
  const ids: string[] = [];
  const spots: string[] = [];
  order.forEach((id, i) => {
    const old = spotOf(before, id);
    if (!old || spotOf(after, id)) { ids.push(id); spots.push((old && spotOf(after, id)) || pos?.[i] || ''); return; }
    const at = Math.max(0, entering.findIndex((x) => x.pos === old));
    const [sub] = entering.splice(at, 1);
    if (sub) { ids.push(sub.id); spots.push(sub.pos); }
  });
  return { ids, spots };
}

/** Results noted in your save, keyed by game. */
export const savedResult = (f: Franchise, g: Game) => f.results?.[gameKey(g)] ?? null;

export interface Form { w: number; l: number; last10: { w: number; l: number }; streak: string; home: { w: number; l: number }; away: { w: number; l: number } }

/** Real form of a team before a day: record, last 10, streak and home/away record. */
export function realForm(s: Schedule, abbr: string, before: string): Form {
  const played = (s[abbr] ?? []).filter((g) => g.date < before && realResult(g));
  const all = record(played, realResult);
  const last10 = record(played.slice(-10), realResult);
  let first: boolean | null = null, n = 0;
  for (let i = played.length - 1; i >= 0; i--) {
    const r = realResult(played[i])!;
    const won = r[0] > r[1];
    if (first === null) first = won;
    if (won !== first) break;
    n++;
  }
  const streak = first === null ? '' : `${first ? 'W' : 'L'}${n}`;
  return {
    ...all, last10, streak,
    home: record(played.filter((g) => !g.away), realResult),
    away: record(played.filter((g) => g.away), realResult),
  };
}

export function rivalPlayers(f: Franchise, rival?: LeagueTeam) {
  return rival ? f.players.filter((p) => p.team === rival.name) : [];
}

/** Starter of each position on both sides (from the rosters you loaded). */
export function positionDuels(f: Franchise, rival?: LeagueTeam): Duel[] {
  const mine = depthChart(f.players);
  const theirs = teamDepth(rivalPlayers(f, rival));
  return DUEL_POSITIONS.map((position) => ({
    position,
    mine: mine.find((d) => d.position === position)?.starters[0],
    theirs: theirs.find((d) => d.position === position)?.starters[0],
  }));
}

/**
 * Each side's starter: the one you chose for this game, else the one whose turn it is (`auto`): a game
 * goes by how many came before it. `injuries`: the ones you noted count (not in games already played).
 */
export function probableStarters(f: Franchise, s: Schedule, game: Game, rival?: LeagueTeam, injuries = true) {
  const me = myTeam(f);
  const idx = me ? (s[me.abbr] ?? []).findIndex((g) => gameKey(g) === gameKey(game)) : 0;
  const rot = { mine: rotationOf(f, undefined, injuries), theirs: rival ? rotationOf(f, rival.name, injuries) : { list: [], covers: new Map<string, Player>() } };
  const mineRot = rot.mine.list;
  const theirRot = rot.theirs.list;
  const rivalIdx = (s[game.rival] ?? []).findIndex((g) => g.date === game.date && g.n === game.n);
  const auto = {
    mine: mineRot.length ? mineRot[Math.max(0, idx) % mineRot.length] : undefined,
    theirs: theirRot.length ? theirRot[Math.max(0, rivalIdx) % theirRot.length] : undefined,
  };
  const chosen = f.starters?.[lineupKey(game)];
  const picked = {
    mine: chosen?.mine ? playerOf(f.players, chosen.mine, 'SP') : undefined,
    theirs: chosen?.theirs ? playerOf(f.players, chosen.theirs, 'SP') : undefined,
  };
  /** The injured pitcher each one covers for */
  const covers = {
    mine: !picked.mine && auto.mine ? rot.mine.covers.get(auto.mine.id) : undefined,
    theirs: !picked.theirs && auto.theirs ? rot.theirs.covers.get(auto.theirs.id) : undefined,
  };
  return { mine: picked.mine ?? auto.mine, theirs: picked.theirs ?? auto.theirs, auto, covers, picked: { mine: !!picked.mine, theirs: !!picked.theirs } };
}

/** Average OVR of a side's starters (the nine positions plus the starting pitcher). */
export function sideOvr(duels: Duel[], side: 'mine' | 'theirs', sp?: Player) {
  // A player without an overall yet (0) doesn't count.
  const list = [...duels.map((d) => d[side]), sp].filter((p): p is Player => !!p && p.overall > 0);
  return list.length >= 5 ? Math.round(list.reduce((a, p) => a + p.overall, 0) / list.length) : null;
}

export interface Key { tone: 'good' | 'bad' | 'info'; text: string }

/** Keys to the game, from the real form of both teams and the duels you can see. */
export function gameKeys(f: Franchise, s: Schedule, game: Game, duels: Duel[], sp: { mine?: Player; theirs?: Player }): Key[] {
  const me = myTeam(f)!;
  const rival = teamByAbbr(f, game.rival);
  const name = rival?.name ?? game.rival;
  const keys: Key[] = [];
  const rf = realForm(s, game.rival, game.date);
  if (rf.last10.w + rf.last10.l >= 5) {
    if (rf.last10.w >= 7) keys.push({ tone: 'bad', text: t('{team} llega en racha: {w}-{l} en sus últimos 10 en la realidad.', { team: name, w: rf.last10.w, l: rf.last10.l }) });
    else if (rf.last10.l >= 7) keys.push({ tone: 'good', text: t('{team} llega en mala racha: {w}-{l} en sus últimos 10 en la realidad.', { team: name, w: rf.last10.w, l: rf.last10.l }) });
  }
  const venue = game.away ? rf.home : rf.away;
  if (venue.w + venue.l >= 6) {
    const pct = venue.w / (venue.w + venue.l);
    if (game.away && pct >= 0.6) keys.push({ tone: 'bad', text: t('En casa es fuerte: {w}-{l} en su estadio.', { w: venue.w, l: venue.l }) });
    if (!game.away && pct <= 0.4) keys.push({ tone: 'good', text: t('Fuera de casa le cuesta: {w}-{l} como visitante.', { w: venue.w, l: venue.l }) });
  }
  if (sp.mine?.overall && sp.theirs?.overall) {
    const d = sp.mine.overall - sp.theirs.overall;
    if (Math.abs(d) >= 4) keys.push({ tone: d > 0 ? 'good' : 'bad', text: d > 0
      ? t('Ventaja en el montículo: {a} ({x}) frente a {b} ({y}).', { a: sp.mine.name, x: sp.mine.overall, b: sp.theirs.name, y: sp.theirs.overall })
      : t('Su abridor es mejor: {b} ({y}) frente a {a} ({x}). Ten el bullpen listo.', { a: sp.mine.name, x: sp.mine.overall, b: sp.theirs.name, y: sp.theirs.overall }) });
  }
  const both = duels.filter((d) => d.mine?.overall && d.theirs?.overall);
  if (both.length >= 5) {
    const worst = [...both].sort((a, b) => (a.mine!.overall - a.theirs!.overall) - (b.mine!.overall - b.theirs!.overall))[0];
    const best = [...both].sort((a, b) => (b.mine!.overall - b.theirs!.overall) - (a.mine!.overall - a.theirs!.overall))[0];
    if (best.mine!.overall - best.theirs!.overall >= 5) keys.push({ tone: 'good', text: t('Tu mayor ventaja está en {pos}: {name} ({x}) frente a {other} ({y}).', { pos: best.position, name: best.mine!.name, x: best.mine!.overall, other: best.theirs!.name, y: best.theirs!.overall }) });
    if (worst.theirs!.overall - worst.mine!.overall >= 5) keys.push({ tone: 'bad', text: t('Cuidado con {name} en {pos} ({y}): te supera en {n} puntos.', { name: worst.theirs!.name, pos: worst.position, y: worst.theirs!.overall, n: worst.theirs!.overall - worst.mine!.overall }) });
  } else if (!both.length && !rivalPlayers(f, rival).length) {
    keys.push({ tone: 'info', text: t('Haz una foto a la plantilla de {team} para comparar los titulares posición por posición.', { team: name }) });
  }
  const mf = realForm(s, me.abbr, game.date);
  if (mf.streak && Number(mf.streak.slice(1)) >= 4)
    keys.push({ tone: mf.streak[0] === 'W' ? 'good' : 'bad', text: mf.streak[0] === 'W'
      ? t('En la realidad tu equipo llegaba con {n} victorias seguidas.', { n: mf.streak.slice(1) })
      : t('En la realidad tu equipo llegaba con {n} derrotas seguidas.', { n: mf.streak.slice(1) }) });
  return keys;
}

/** Text with your results, for sharing or moving to another device. */
export function resultsText(f: Franchise, s: Schedule) {
  const me = myTeam(f);
  if (!me) return '';
  const games = s[me.abbr] ?? [];
  const rec = record(games, (g) => savedResult(f, g));
  const lines = games.filter((g) => savedResult(f, g)).map((g) => {
    const r = savedResult(f, g)!;
    return `${g.date} ${g.away ? '@' : 'vs'} ${g.rival} ${r[0] > r[1] ? 'W' : 'L'} ${r[0]}-${r[1]}`;
  });
  return [`Baseball Franchise Guide · ${me.name} ${f.season} · ${rec.w}-${rec.l}`, ...lines].join('\n');
}

/** One spot of a batting order, against a given starting pitcher. */
export interface LineupSpot {
  player: Player;
  position: Position;
  /** Contact and power against the hand of the pitcher he faces (the game rates both sides). */
  contact?: number;
  power?: number;
  /** Bats from the opposite side of the pitcher (or switch-hitter): the usual platoon edge. */
  platoon: boolean;
}

const vsHand = (right?: number, left?: number, hand?: Player['throws']) =>
  hand === 'L' ? left ?? right : right ?? left;

/**
 * Suggested batting order for nine starters facing a pitcher, following the usual modern
 * guidelines: the best on-base bats lead off and hit second, the best power bat fourth,
 * the next two third and fifth, and the rest by quality.
 */
export function battingOrder(duels: Duel[], side: 'mine' | 'theirs', pitcher?: Player): LineupSpot[] {
  const hand = pitcher?.throws;
  const spots: (LineupSpot & { onBase: number; slug: number; score: number })[] = duels
    .filter((d) => d[side])
    .map((d) => {
      const p = d[side]!;
      const r = p.ratings;
      const contact = vsHand(r.contactR, r.contactL, hand);
      const power = vsHand(r.powerR, r.powerL, hand);
      const base = p.overall || 50;
      const onBase = contact !== undefined ? contact * 0.6 + (r.vision ?? contact) * 0.2 + (r.discipline ?? contact) * 0.2 : base;
      const slug = power ?? base;
      const platoon = !!hand && (p.bats === 'S' || p.bats !== hand);
      return { player: p, position: d.position, contact, power, platoon, onBase, slug, score: onBase * 0.55 + slug * 0.45 + (platoon ? 2 : 0) };
    });
  const pool = [...spots].sort((a, b) => b.score - a.score);
  const order: typeof spots = new Array(pool.length);
  const take = (pick: (c: typeof pool) => (typeof pool)[number] | undefined) => {
    const p = pick(pool);
    if (p) pool.splice(pool.indexOf(p), 1);
    return p;
  };
  const top = (n: number, key: 'onBase' | 'slug' | 'score', speed = false) =>
    take((c) => [...c.slice(0, n)].sort((a, b) => b[key] + (speed ? (b.player.ratings.speed ?? 0) * 0.15 : 0) - (a[key] + (speed ? (a.player.ratings.speed ?? 0) * 0.15 : 0)))[0]);
  if (pool.length >= 5) {
    // Best five bats fill 1 (on base + speed), 4 (power), 2 (on base), then 3 and 5; the rest go 6-9 by quality.
    order[0] = top(5, 'onBase', true)!;
    order[3] = top(4, 'slug')!;
    order[1] = top(3, 'onBase')!;
    order[2] = top(2, 'score')!;
    order[4] = top(1, 'score')!;
    for (let i = 5; pool.length; i++) order[i] = take((c) => c[0])!;
  } else {
    pool.forEach((p, i) => (order[i] = p));
  }
  return order.filter(Boolean).map(({ player, position, contact, power, platoon }) => ({ player, position, contact, power, platoon }));
}
