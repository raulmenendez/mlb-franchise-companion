import { findByName, lineupKey, loadLineups, norm, readLineupPhoto, realLineup, type RealLineup } from '../realLineups';
import { Ic, Baseball } from './Icon';
import { ArrowLeftRight, CalendarDays, Camera, ChevronLeft, ChevronRight, Cross, Images, ListOrdered, PenLine, Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { FREE_AGENT, RETIRED, type Franchise, type Player } from '../types';
import { myTeam, nickname, teamByAbbr, teamsOf, type LeagueTeam } from '../league';
import { MIN_GAMES, gameHeadline, type Standing } from '../headline';
import { linesOf, playoffsOf, type Series } from '../playoffs';
import { byPct } from '../realLeague';
import { OPENING_DAY, gameKey, loadSchedule, realResult, record, shortDate, weekday, type Game, type Schedule } from '../schedule';
import { applyRoster, battingOrder, gameKeys, orderAfter, lineupDuels, namedOnly, positionDuels, probableStarters, realForm, rivalPlayers, savedResult, sideOvr, type Duel, type DuelSource, type Key } from '../gameday';
import { isGuestId, playerOf } from '../players';
import PlayerPicker, { type PickerOption } from './PlayerPicker';
import NextGame from './NextGame';
import TeamBadge from './TeamBadge';
import GameHeader from './GameHeader';
import { useLogos } from '../logos';
import { FranchiseBadge } from './Stars';
import { leagueStars } from '../stars';
import { isInjured, setStartersOf } from '../starters';
import { saveRows } from '../saveStandings';
import { myPlayoffs, playoffHeadline, type MyPlayoffs } from '../myPlayoffs';
import { MySeriesSheet, titleOf } from './Playoffs';
import { OtherSeries, RunCard, SeriesStrip } from './PlayoffRun';
import ScoreSheet from './ScoreSheet';
import SeasonCalendar from './SeasonCalendar';
import SyncPhotos from './SyncPhotos';
import { t } from '../i18n';

const NO_SCHEDULE: Schedule = {};

/**
 * Everything about the game in focus: the next one from the day your save is on, or one you pick.
 * With `playoffs`, your games are the ones of your playoffs.
 */
export function useMatchup(franchise: Franchise, schedule: Schedule | null, focusKey?: string | null, playoffs?: MyPlayoffs | null) {
  const [file, setFile] = useState<Awaited<ReturnType<typeof loadLineups>>>(null);
  useEffect(() => {
    let alive = true;
    loadLineups().then((f) => alive && setFile(f));
    return () => { alive = false; };
  }, []);
  return useMemo(() => {
    const me = myTeam(franchise);
    const day = franchise.currentDate ?? OPENING_DAY;
    const games = playoffs ? playoffs.games : schedule && me ? schedule[me.abbr] ?? [] : [];
    const resultOf = (g: Game) => (playoffs ? playoffs.results[gameKey(g)] ?? null : savedResult(franchise, g));
    const game = (focusKey && games.find((g) => gameKey(g) === focusKey)) || (playoffs ? playoffs.next ?? games[games.length - 1] : games.find((g) => g.date >= day));
    if (!schedule || !me || !game) return { me, day, games, resultOf, playoffs, game: undefined } as const;
    const rival = teamByAbbr(franchise, game.rival);
    const real = file ? realLineup(file, game, me.abbr) : null;
    const saved = franchise.lineups?.[lineupKey(game)];
    // What you note in the rosters (injuries, starters) is about today: games already played stay as they were.
    const open = game.date >= day && !resultOf(game);
    // In the playoffs both rotations go on game by game.
    const rot = probableStarters(franchise, playoffs ? { [me.abbr]: games, [game.rival]: games } : schedule, game, rival, open);
    // Your batting order: the photo of this game, else the one you set in the game against the
    // rival starter's hand (photo of the Lineups screen).
    const hand = rot.theirs?.throws === 'L' ? 'LHP' : 'RHP';
    const set = franchise.myLineups;
    const myOrderFrom = saved?.mine?.length ? 'game' : set?.[hand]?.length ? hand : set?.[hand === 'RHP' ? 'LHP' : 'RHP']?.length ? (hand === 'RHP' ? 'LHP' : 'RHP') : null;
    const myOrder = myOrderFrom === 'game' ? saved!.mine! : myOrderFrom ? set![myOrderFrom]! : [];
    const photoOf = (ids: string[], pos?: string[]) => {
      const found = ids.map((id, i) => ({ p: playerOf(franchise.players, id, pos?.[i], saved?.guests?.[id]), pos: pos?.[i] })).filter((x): x is { p: Player; pos: string | undefined } => !!x.p);
      return { photo: found.map((x) => x.p), photoPos: found.map((x) => x.pos) };
    };
    const sideOf = (side: 'mine' | 'theirs') => {
      const players = side === 'mine' ? franchise.players.filter((p) => !p.team) : rivalPlayers(franchise, rival);
      return {
        real: (real?.[side].order ?? []).map((x) => ({ player: findByName(players, x.name), name: x.name, pos: x.pos })),
        ...photoOf(side === 'mine' ? myOrder : saved?.theirs ?? [], side === 'mine' && myOrderFrom && myOrderFrom !== 'game' ? set?.pos?.[myOrderFrom] : saved?.pos?.[side]),
      };
    };
    const sides = { mine: sideOf('mine'), theirs: sideOf('theirs') };
    const { duels: found, source } = lineupDuels(positionDuels(franchise, rival), sides);
    // Your changes in the rosters go over the real lineup, but not over the photo of this very game.
    let duels = found;
    if (open && myOrderFrom !== 'game') duels = applyRoster(franchise, duels, 'mine', undefined, sides.mine.real);
    const order = orderAfter(myOrder, myOrderFrom && myOrderFrom !== 'game' ? set?.pos?.[myOrderFrom] : saved?.pos?.mine, found, duels);
    if (open && rival && source.theirs !== 'photo') duels = applyRoster(franchise, duels, 'theirs', rival.name, sides.theirs.real);
    // Without rosters in the save, the real probable starters by name.
    const sp = { mine: rot.mine ?? (real?.mine.sp ? namedOnly(real.mine.sp, 'SP') : undefined), theirs: rot.theirs ?? (real?.theirs.sp ? namedOnly(real.theirs.sp, 'SP') : undefined) };
    const series = games.filter((g) => g.rival === game.rival);
    const before = games.filter((g) => gameKey(g) !== gameKey(game) && (g.date < game.date || (g.date === game.date && g.n < game.n)));
    return {
      me, day, games, resultOf, playoffs, spot: playoffs?.spots[gameKey(game)], game, before, rival, duels, sp, auto: rot.auto, covers: rot.covers, picked: rot.picked, real, source, myOrder: order.ids, myOrderPos: order.spots, myOrderFrom,
      keys: gameKeys(franchise, playoffs ? NO_SCHEDULE : schedule, game, duels, sp),
      myRecord: record(before, resultOf),
      rivalForm: realForm(schedule, game.rival, game.date),
      series: { i: series.findIndex((g) => gameKey(g) === gameKey(game)) + 1, n: series.length, real: record(series, realResult), mine: record(series, resultOf) },
      upcoming: games.filter((g) => g.date > game.date || (g.date === game.date && g.n > game.n)).slice(0, 6),
    } as const;
  }, [franchise, schedule, focusKey, file, playoffs]);
}
type Matchup = ReturnType<typeof useMatchup>;

const gameLabel = (g: Game, day: string) =>
  `${g.date === day ? t('Hoy') : `${weekday(g.date)} ${shortDate(g.date)}`}${g.n > 1 ? ` · ${t('2º partido')}` : ''}`;

/** Place of a team in its division by your standings, once they are whole and have enough games to mean something. */
function standingOf(f: Franchise, rows: Record<string, [number, number]> | undefined, abbr: string): Standing | undefined {
  const team = teamByAbbr(f, abbr);
  if (!team || !rows) return undefined;
  const division = teamsOf(f).filter((x) => x.league === team.league && x.division === team.division);
  // In the order of the rows, which settles the ties.
  const list = linesOf(rows).filter((r) => division.some((x) => x.abbr === r.abbr) && r.w + r.l >= MIN_GAMES);
  if (list.length < division.length) return undefined;
  return { league: team.league === 'Liga Americana' ? 'Americana' : 'Nacional', division: team.division, rank: list.sort(byPct).findIndex((x) => x.abbr === abbr) + 1 };
}

/** The header of a game, shared with the other sports: here goes what baseball puts in it. */
function MatchHeader({ franchise, m, label, action, below, seriesScore, onScore }: {
  franchise: Franchise; m: Matchup; label: string; action?: ReactNode; /** Under the score: the games of the series */ below?: ReactNode;
  /** The next game of a series shows its wins as the score, and no more facts */ seriesScore?: boolean; onScore?: () => void;
}) {
  const logos = useLogos();
  if (!m.game || !m.me) return null;
  const g = m.game;
  const r = m.resultOf(g);
  // In the playoffs everything is about them: both records, the headline and the series.
  const { playoffs, spot } = m;
  const real = realResult(g);
  const myAvg = sideOvr(m.duels!, 'mine', m.sp!.mine);
  const theirAvg = sideOvr(m.duels!, 'theirs', m.sp!.theirs);
  const rf = m.rivalForm!;
  const save = saveRows(franchise, m.games);
  const mine = m.myRecord!.w + m.myRecord!.l ? [m.myRecord!.w, m.myRecord!.l] as [number, number] : undefined;
  const next = m.games[m.games.indexOf(g) + 1];
  const [meName, themName] = [nickname(m.me), m.rival ? nickname(m.rival) : g.rival];
  const headline = spot ? playoffHeadline({ me: meName, them: themName, spot, result: r, away: g.away }) : gameHeadline({
    me: meName, them: themName, game: g, result: r,
    before: m.before!.map((x) => ({ game: x, result: m.resultOf(x) })),
    last: next?.rival !== g.rival || next.away !== g.away,
    mySp: m.sp!.mine, theirSp: m.sp!.theirs,
    mine: standingOf(franchise, save, m.me.abbr), theirs: standingOf(franchise, save, g.rival),
  });
  const recordOf = (abbr: string, or?: readonly number[]) => { const wl = playoffs ? playoffs.recordOf(abbr) : save?.[abbr] ?? or; return wl && `${wl[0]}-${wl[1]}`; };
  return (
    <GameHeader
      icon={<Ic as={Baseball} />}
      when={spot ? `${t('Partido {n}', { n: spot.n })} · ${label}` : label}
      headline={headline}
      outcome={r ? { won: r[0] > r[1], text: r[0] > r[1] ? t('Victoria') : t('Derrota') } : undefined}
      action={action}
      me={{ name: nickname(m.me), abbr: m.me.abbr, logo: logos[m.me.abbr], color: m.me.color ?? '', color2: m.me.color2, home: !g.away, record: recordOf(m.me.abbr, mine), average: myAvg ?? undefined }}
      rival={{ name: m.rival ? nickname(m.rival) : g.rival, abbr: g.rival, logo: logos[g.rival], color: m.rival?.color ?? '', color2: m.rival?.color2, home: g.away, record: recordOf(g.rival, rf.w + rf.l ? [rf.w, rf.l] : undefined), average: theirAvg ?? undefined }}
      score={r ? [r[0], r[1]] : seriesScore ? spot?.before : undefined}
      onScore={onScore}
      below={below}
      resultIcon={<Ic as={PenLine} />}
      facts={seriesScore ? undefined : spot ? (
        <span>{t('Serie')}: <b>{(spot.series.a === m.me.abbr ? [spot.series.x, spot.series.y] : [spot.series.y, spot.series.x]).join('-')}</b></span>
      ) : <>
        <span>{t('En la vida real')}: {real ? <b className={real[0] > real[1] ? 'w' : 'l'}>{real[0] > real[1] ? t('G') : t('P')} {real[0]}-{real[1]}</b> : '—'}{m.series!.n > 1 && <> <span>({t('{i} de {n}', { i: m.series!.i, n: m.series!.n })})</span></>}</span>
        {myAvg === null && <span>{t('Añade tu plantilla')}</span>}
        <span>{t('Serie real')}: <b>{m.series!.real.w}-{m.series!.real.l}</b></span>
        {m.series!.mine.w + m.series!.mine.l > 0 && <span>{t('Tu serie')}: <b>{m.series!.mine.w}-{m.series!.mine.l}</b></span>}
      </>}
      labels={{ home: t('En casa'), away: t('Visitante'), average: t('Media'), averageTitle: t('Media de los titulares'), result: t('Resultado'), editResult: t('Cambiar') }}
    />
  );
}

/** Tug of war from the centre towards the side that wins (a gap of `scale` fills that half). */
function TugBar({ a, b, ca, cb, scale = 10, thin }: { a?: number; b?: number; ca: string; cb: string; scale?: number; thin?: boolean }) {
  if (a === undefined || b === undefined) return <div className={`tug empty ${thin ? 'thin' : ''}`} />;
  const w = a > b ? 'a' : b > a ? 'b' : null;
  const pct = w ? Math.min(50, (Math.abs(a - b) / scale) * 50 + 3) : 0;
  return (
    <div className={`tug ${thin ? 'thin' : ''}`}>
      {w && <i style={{ background: w === 'a' ? ca : cb, width: `${pct}%`, ...(w === 'a' ? { right: '50%' } : { left: '50%' }) }} />}
      <b />
    </div>
  );
}

const colorOf = (team?: LeagueTeam, fallback = '#64748b') => team?.color ?? fallback;
/** Two teams with similar colours: use the second colour of the rival so the bars stay apart. */
function sideColors(me?: LeagueTeam, rival?: LeagueTeam) {
  const a = colorOf(me), b = colorOf(rival, '#94a3b8');
  const gap = (x: string, y: string) => { const n = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const [p, q] = [n(x), n(y)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  return { ca: a, cb: gap(a, b) < 80 && rival?.color2 ? rival.color2 : b };
}

/** «◀ Blue Jays · Ganas 5 de 9 duelos · Rays ▶» */
function Tally({ duels, me, rival }: { duels: Duel[]; me: LeagueTeam; rival?: LeagueTeam }) {
  const both = duels.filter((d) => d.mine?.overall && d.theirs?.overall);
  const won = both.filter((d) => d.mine!.overall > d.theirs!.overall).length;
  const lost = both.filter((d) => d.mine!.overall < d.theirs!.overall).length;
  if (!both.length) return null;
  return <p className="tally">◀ {nickname(me)} · {t('Ganas {a} de {n} duelos', { a: won, n: both.length })}{lost ? ` · ${t('pierdes {b}', { b: lost })}` : ''} · {rival ? nickname(rival) : ''} ▶</p>;
}

/** Ids of every team's franchise players, to mark them in the game. */
function useFranchiseIds(franchise: Franchise) {
  return useMemo(() => new Set(leagueStars(franchise).flatMap((s) => s.franchise.map((p) => p.id))), [franchise]);
}

/** The best three of each side among the starters of this game, franchise players first. */
function GameStars({ m, ids, ca, cb }: { m: Matchup; ids: Set<string>; ca: string; cb: string }) {
  const best = (side: 'mine' | 'theirs') => {
    const all = [m.sp![side], ...m.duels!.map((d) => d[side])].filter((p): p is Player => !!p && p.overall > 0);
    return [...new Map(all.map((p) => [p.id, p])).values()].sort((x, y) => Number(ids.has(y.id)) - Number(ids.has(x.id)) || y.overall - x.overall).slice(0, 3);
  };
  const sides = [{ team: m.me, color: ca, list: best('mine') }, { team: m.rival, color: cb, list: best('theirs') }];
  if (sides.every((x) => !x.list.length)) return null;
  return (
    <section className="card">
      <h3 className="sectiontitle">{t('Estrellas del partido')}</h3>
      <div className="gst">
        {sides.map(({ team, color, list }, i) => (
          <div key={i}>
            <span className="gst-team"><TeamBadge team={team} size="sm" />{team ? nickname(team) : m.game!.rival}</span>
            <ul>
              {list.map((p) => (
                <li key={p.id}><b style={{ background: color }}>{p.overall}</b><span>{short(p.name)}</span>{ids.has(p.id) && <FranchiseBadge short />}<small>{p.primaryPosition}</small></li>
              ))}
            </ul>
            {!list.length && <p className="muted small-print">{t('Sin jugadores con media en tu partida.')}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function DuelRow({ label, a, b, wasA, wasB, forA, forB, ca, cb, stars }: { stars: Set<string>; label: string; a?: Player; b?: Player; wasA?: string; wasB?: string; /** Injured player each one covers for */ forA?: Player; forB?: Player; ca: string; cb: string }) {
  const [open, setOpen] = useState(false);
  const win = a?.overall && b?.overall ? (a.overall > b.overall ? 'a' : b.overall > a.overall ? 'b' : null) : null;
  const rows: [string, number | undefined, number | undefined][] = a && b ? ([
    [t('Contacto'), avg(a.ratings.contactR, a.ratings.contactL), avg(b.ratings.contactR, b.ratings.contactL)],
    [t('Potencia'), avg(a.ratings.powerR, a.ratings.powerL), avg(b.ratings.powerR, b.ratings.powerL)],
    [t('Fildeo'), a.ratings.fielding, b.ratings.fielding],
    [t('Velocidad'), a.ratings.speed, b.ratings.speed],
    [t('Control'), a.ratings.control, b.ratings.control],
    [t('Velocidad lanz.'), a.ratings.velocity, b.ratings.velocity],
    [t('Edad'), a.age, b.age],
  ] as [string, number | undefined, number | undefined][]).filter(([, x, y]) => x !== undefined && y !== undefined) : [];
  return (
    <li className={`duel ${open ? 'open' : ''}`}>
      <button className="duel-top" onClick={() => setOpen(!open)} disabled={!rows.length} aria-expanded={open}>
        <span className={`dn left ${win === 'a' ? 'won' : ''}`}>
          {a ? <><b className="o" style={win === 'a' ? { background: ca } : undefined}>{a.overall || '—'}</b> {short(a.name)}{stars.has(a.id) && <FranchiseBadge short />}</> : <span className="muted">—</span>}
        </span>
        <span className="dpos">{label}</span>
        <span className={`dn right ${win === 'b' ? 'won' : ''}`}>
          {b ? <>{short(b.name)}{stars.has(b.id) && <FranchiseBadge short />} <b className="o" style={win === 'b' ? { background: cb } : undefined}>{b.overall || '—'}</b></> : <span className="muted">—</span>}
        </span>
      </button>
      <TugBar a={a?.overall || undefined} b={b?.overall || undefined} ca={ca} cb={cb} />
      {(forA || forB) && (
        <p className="duel-was hurt">
          <span>{forA && <><Ic as={Cross} />{t('Por {name} (lesionado)', { name: short(forA.name) })}</>}</span>
          <span>{forB && <>{t('Por {name} (lesionado)', { name: short(forB.name) })}<Ic as={Cross} /></>}</span>
        </p>
      )}
      {(wasA || wasB) && (
        <p className="duel-was">
          <span>{wasA && <><Ic as={ArrowLeftRight} />{t('En la real: {name}', { name: short(wasA) })}</>}</span>
          <span>{wasB && <>{t('En la real: {name}', { name: short(wasB) })}<Ic as={ArrowLeftRight} /></>}</span>
        </p>
      )}
      {open && (
        <ul className="duel-skills">
          {rows.map(([k, x, y]) => (
            <li key={k}><b className={x! > y! && k !== t('Edad') ? 'won' : ''}>{x}</b><span>{k}</span><b className={y! > x! && k !== t('Edad') ? 'won' : ''}>{y}</b></li>
          ))}
        </ul>
      )}
    </li>
  );
}

type LineupView = 'suggested' | 'real' | 'save';
interface LineRow { /** Place in the saved order */ at?: number; key: string; name: string; pos: string; elsewhere?: string; player?: Player; /** Not in your save: what the photo showed */ guest?: { bats?: string; ovr?: number }; contact?: number; power?: number; platoon?: boolean }

/**
 * Batting order of either side: the one the app suggests (against the other side's probable
 * starter), the real one of that game (what the real team played, or the expected lineup) and the
 * one of your save, read from a photo of the game's lineup screen, to compare them.
 */
function Lineup({ franchise, m, ca, cb, onChange }: { franchise: Franchise; m: Matchup; ca: string; cb: string; onChange: (f: Franchise) => void }) {
  const [side, setSide] = useState<'mine' | 'theirs'>('mine');
  const [view, setView] = useState<LineupView>('suggested');
  const real: RealLineup | null = m.real ?? null;
  const saved = m.game ? franchise.lineups?.[lineupKey(m.game)] : undefined;
  const savedIds = side === 'mine' ? m.myOrder : saved?.theirs;
  const pitcher = side === 'mine' ? m.sp!.theirs : m.sp!.mine;
  const suggested = battingOrder(m.duels!, side, pitcher);
  const team = side === 'mine' ? m.me : m.rival;
  const color = side === 'mine' ? ca : cb;
  const handName = (h?: string) => (h === 'L' ? t('zurdo') : t('diestro'));
  const players = side === 'mine' ? franchise.players.filter((p) => !p.team) : rivalPlayers(franchise, m.rival);
  const played = m.game ? realResult(m.game) !== null : false;

  const rowOf = (p: Player | undefined, name: string, pos: string): LineRow => {
    if (!p) return { key: name, name, pos };
    const r = p.ratings;
    const vs = (x?: number, y?: number) => (pitcher?.throws === 'L' ? y ?? x : x ?? y);
    return { key: p.id, name: p.name, pos, player: p, contact: vs(r.contactR, r.contactL), power: vs(r.powerR, r.powerL), platoon: !!pitcher && (p.bats === 'S' || p.bats !== pitcher.throws) };
  };
  const suggestedRows: LineRow[] = suggested.map((s) => ({ key: s.player.id, name: s.player.name, pos: s.position, player: s.player, contact: s.contact, power: s.power, platoon: s.platoon }));
  const realSide = real?.[side];
  const realRows: LineRow[] = (realSide?.order ?? []).map((x) => {
    const here = findByName(players, x.name);
    const elsewhere = here ? undefined : findByName(franchise.players, x.name);
    return { ...rowOf(here, x.name, x.pos), elsewhere: elsewhere ? elsewhere.team ?? (m.me?.name ?? '') : undefined };
  });
  const fromGame = side === 'theirs' || m.myOrderFrom === 'game';
  const savedPos = side === 'mine' ? m.myOrderPos : saved?.pos?.theirs;
  const sideTeam = side === 'mine' ? undefined : m.rival?.name;
  // Everyone the photo showed, also those your save has on another team or does not have.
  const saveRows: LineRow[] = (savedIds ?? []).flatMap((id, i): LineRow[] => {
    const guest = saved?.guests?.[id];
    const p = playerOf(franchise.players, id, savedPos?.[i], guest);
    if (!p) return [];
    const pos = savedPos?.[i] || p.primaryPosition;
    if (isGuestId(p.id)) return [{ ...rowOf(undefined, p.name, pos), at: i, guest: guest ?? {} }];
    return [{ ...rowOf(p, p.name, pos), at: i, elsewhere: p.team === sideTeam ? undefined : p.team ?? m.me?.name ?? '' }];
  });
  const [fixing, setFixing] = useState<number | null>(null);
  const fix = (id: string) => {
    const key = lineupKey(m.game!);
    const cur = franchise.lineups?.[key];
    if (fixing === null || !cur?.[side]) return;
    const ids = [...cur[side]!];
    // Already in the order: they swap places.
    const other = ids.indexOf(id);
    if (other >= 0) ids[other] = ids[fixing];
    ids[fixing] = id;
    onChange({ ...franchise, lineups: { ...franchise.lineups, [key]: { ...cur, [side]: ids } } });
    setFixing(null);
  };

  const views: { id: LineupView; label: string; on: boolean }[] = [
    { id: 'suggested', label: t('Sugerida'), on: true },
    { id: 'real', label: played ? t('Real') : t('Esperada'), on: realRows.length > 0 },
    { id: 'save', label: t('Tu partida'), on: saveRows.length > 0 },
  ];
  const shown = views.find((v) => v.id === view && v.on) ? view : 'suggested';
  const rows = shown === 'real' ? realRows : shown === 'save' ? saveRows : suggestedRows;
  // The column to compare with: the suggested spot, or the real one when looking at the suggestion.
  const refRows = shown === 'suggested' ? (saveRows.length ? saveRows : realRows) : suggestedRows;
  const refLabel = shown === 'suggested' ? (saveRows.length ? t('Part.') : t('Real')) : t('Sug.');
  const spotIn = (r: LineRow, list: LineRow[]) => { const i = list.findIndex((x) => (r.player && x.player ? x.player.id === r.player.id : norm(x.name) === norm(r.name))); return i < 0 ? null : i + 1; };
  const showRef = refRows.length > 0;
  const rivalSp = shown === 'real' ? (side === 'mine' ? real?.theirs.sp : real?.mine.sp) : undefined;

  return (
    <section className="card lineup">
      <div className="sectionhead">
        <h3 className="sectiontitle">{t('Alineación de bateo')}</h3>
        <div className="segmented small lu-seg" role="tablist">
          <button className={side === 'mine' ? 'on' : ''} onClick={() => setSide('mine')} role="tab" aria-selected={side === 'mine'}>{m.me ? nickname(m.me) : t('Tu equipo')}</button>
          <button className={side === 'theirs' ? 'on' : ''} onClick={() => setSide('theirs')} role="tab" aria-selected={side === 'theirs'}>{m.rival ? nickname(m.rival) : m.game!.rival}</button>
        </div>
      </div>
      <div className="lu-views" role="tablist">
        {views.filter((v) => v.on).map((v) => (
          <button key={v.id} className={shown === v.id ? 'on' : ''} onClick={() => setView(v.id)} role="tab" aria-selected={shown === v.id}>{v.label}</button>
        ))}
        <LineupPhotoButton franchise={franchise} m={m} side={side} onChange={(f, read) => { onChange(f); setSide(read); setView('save'); }} />
      </div>
      {shown === 'suggested' && pitcher && <p className="lu-vs">{t('Contra {name}, {hand}', { name: pitcher.name, hand: handName(pitcher.throws) })}</p>}
      {shown === 'real' && (
        <p className="lu-vs">
          {played ? t('Lo que jugó {team} en la realidad este día', { team: team ? nickname(team) : '' }) : t('Alineación esperada de {team}', { team: team ? nickname(team) : '' })}
          {rivalSp ? ` · ${t('contra {name}', { name: rivalSp })}` : ''}
        </p>
      )}
      {shown === 'save' && <p className="lu-vs">{side === 'mine' && m.myOrderFrom === 'RHP' ? t('Tu orden contra diestros, de la foto de Lineups') : side === 'mine' && m.myOrderFrom === 'LHP' ? t('Tu orden contra zurdos, de la foto de Lineups') : t('Leída de la foto de tu partida')}</p>}
      {rows.length < 9 && shown === 'suggested' ? (
        <p className="muted">{side === 'mine' ? t('Faltan titulares en tu plantilla para completar los 9 bateadores.') : t('Haz una foto a la plantilla de {team} en tu partida para ver sus titulares.', { team: team?.name ?? m.game!.rival })}</p>
      ) : rows.length === 0 ? (
        <p className="muted">{t('La foto no tenía jugadores de este equipo.')}</p>
      ) : (
        <ol className={`lu-list ${showRef ? 'ref' : ''}`}>
          <li className="lu-head" aria-hidden><span>#</span><span>{t('Bateador')}</span><span>{t('Pos')}</span><span>{t('Bat')}</span><span>{t('Con')}</span><span>{t('Pot')}</span>{showRef && <span>{refLabel}</span>}</li>
          {rows.map((r, i) => {
            const ref = showRef ? spotIn(r, refRows) : null;
            return (
              <li key={r.key + i} className={r.player ? '' : 'missing'}>
                <span className="lu-n" style={{ background: color }}>{i + 1}</span>
                <LineName row={r} onFix={shown === 'save' && fromGame && r.at !== undefined ? () => setFixing(r.at!) : undefined} />
                <span className="lu-pos">{r.pos}</span>
                <span className={`lu-hand ${r.platoon ? 'edge' : ''}`} title={r.platoon ? t('Ventaja de mano contra el abridor') : undefined}>{r.player?.bats ?? r.guest?.bats ?? '—'}</span>
                <span className="lu-num">{r.contact ?? '—'}</span>
                <span className="lu-num">{r.power ?? '—'}</span>
                {showRef && <span className={`lu-ref ${ref === null ? 'out' : ref === i + 1 ? 'same' : ''}`} title={ref === null ? t('No está en la otra alineación') : undefined}>{ref ?? '✕'}</span>}
              </li>
            );
          })}
        </ol>
      )}
      <p className="small-print muted">
        {shown === 'suggested'
          ? t('Orden sugerido con contacto y potencia contra la mano del abridor: los que más se embasan arriba, la mejor potencia 4º. En verde, quien batea desde el lado contrario al lanzador. En el juego puedes ajustarla antes del partido.')
          : t('La última columna es el puesto de cada bateador en la otra alineación: ✕ si no está. Fuente de la real: MLB Stats API.')}
        {shown === 'save' && fromGame && ` ${t('Toca un nombre para corregirlo.')}`}
      </p>
      {fixing !== null && savedIds?.[fixing] && (
        <PlayerPicker title={t('Bateador {n}', { n: fixing + 1 })} players={franchise.players} selected={savedIds[fixing]} myTeam={m.me?.name ?? ''}
          options={players.filter((p) => !isPitcher(p)).sort((a, b) => b.overall - a.overall).map((player) => ({ player }))} onPick={fix} onClose={() => setFixing(null)} />
      )}
    </section>
  );
}

/** A batter's name; in the order of your photo, a button to correct who he is. */
function LineName({ row: r, onFix }: { row: LineRow; onFix?: () => void }) {
  const away = !r.elsewhere ? '' : r.elsewhere === FREE_AGENT ? t('agente libre en tu partida') : r.elsewhere === RETIRED ? t('retirado en tu partida') : t('en {team} en tu partida', { team: r.elsewhere });
  const note = away || (r.player ? '' : t('no está en tu partida'));
  const ovr = r.player ? r.player.overall || '—' : r.guest?.ovr;
  const body = <><span>{short(r.name)}</span> {ovr && <small>{ovr}</small>}{note && <small className="lu-away">{note}</small>}</>;
  return onFix
    ? <button className="lu-name lu-fix" title={r.name} aria-label={t('Corregir {name}', { name: r.name })} onClick={onFix}>{body}</button>
    : <span className="lu-name" title={r.name}>{body}</span>;
}

const isPitcher = (p: Player) => ['SP', 'RP', 'CP'].includes(p.primaryPosition);

/** Probable starters of the game, with a button to say who really pitches for either team. */
function Starters({ franchise, m, ca, cb, stars, onChange, children }: { franchise: Franchise; m: Matchup; ca: string; cb: string; stars: Set<string>; onChange: (f: Franchise) => void; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'mine' | 'theirs'>('mine');
  const { picked, auto, sp, real, me, rival } = m;
  const key = lineupKey(m.game!);
  const cur = franchise.starters?.[key];
  const names = { mine: me ? nickname(me) : t('Tu equipo'), theirs: rival ? nickname(rival) : m.game!.rival };
  const team = side === 'mine' ? franchise.players.filter((p) => !p.team) : rivalPlayers(franchise, rival);
  const realSp = real?.[side].sp;
  const realHere = realSp ? findByName(team, realSp) : undefined;
  const tagOf = (p: Player) => [p.id === auto![side]?.id ? t('Probable') : '', p.id === realHere?.id ? t('En la real') : '', isInjured(franchise, p.id) ? t('Lesionado') : ''].filter(Boolean).join(' · ');
  // Whose turn it is and the real one first, then the starters and the bullpen.
  const options: PickerOption[] = team
    .filter((p) => isPitcher(p) || p.secondaryPositions.some((x) => x === 'SP' || x === 'RP'))
    .map((player) => ({ player, tag: tagOf(player) }))
    .sort((a, b) => Number(!!b.tag) - Number(!!a.tag) || Number(b.player.primaryPosition === 'SP') - Number(a.player.primaryPosition === 'SP') || b.player.overall - a.player.overall);
  const write = (id?: string) => {
    const { [key]: _, ...rest } = franchise.starters ?? {};
    const next = { ...cur, [side]: id };
    onChange({ ...franchise, starters: next.mine || next.theirs ? { ...rest, [key]: next } : rest });
    setOpen(false);
  };
  const chosen = (['mine', 'theirs'] as const).filter((x) => picked![x]).map((x) => names[x]);
  return (
    <>
      <div className="sectionhead">
        {children}
        <button className="tool" onClick={() => setOpen(true)} aria-label={t('Cambiar abridores')}><Ic as={PenLine} />{t('Cambiar')}</button>
      </div>
      <ul className="duels"><DuelRow label="SP" a={sp!.mine} b={sp!.theirs} forA={m.covers!.mine} forB={m.covers!.theirs} ca={ca} cb={cb} stars={stars} /></ul>
      {chosen.length > 0 && <p className="small-print muted sp-picked">{t('Elegido por ti para este partido: {teams}.', { teams: chosen.join(', ') })}</p>}
      {open && (
        <PlayerPicker key={side} title={t('Abridor del partido')} players={franchise.players} options={options} selected={sp![side]?.id} myTeam={me?.name ?? ''}
          onPick={write} onReset={picked![side] ? () => write() : undefined} resetLabel={t('Volver al probable')} onClose={() => setOpen(false)}>
          <div className="segmented small" role="tablist">
            {(['mine', 'theirs'] as const).map((x) => <button key={x} className={side === x ? 'on' : ''} onClick={() => setSide(x)} role="tab" aria-selected={side === x}>{names[x]}</button>)}
          </div>
          <p className="small-print muted">{t('Solo cambia este partido. Los siguientes siguen el orden de la rotación.')}</p>
        </PlayerPicker>
      )}
    </>
  );
}

/** Where the starters of the duels come from, per side, and a way back from the photo to the real one. */
function DuelSourceNote({ franchise, m, onChange }: { franchise: Franchise; m: Matchup; onChange: (f: Franchise) => void }) {
  if (!m.game || !m.source) return null;
  const played = realResult(m.game) !== null;
  const label = (src: DuelSource) => (src === 'photo' ? t('tu foto') : src === 'real' ? (played ? t('la alineación real') : t('la alineación esperada')) : t('tu plantilla'));
  const mine = m.me ? nickname(m.me) : '';
  const theirs = m.rival ? nickname(m.rival) : m.game.rival;
  const same = m.source.mine === m.source.theirs;
  const key = lineupKey(m.game);
  const changes = m.duels!.filter((d) => d.mineWas || d.theirsWas).length;
  const clear = () => {
    const rest = { ...(franchise.lineups ?? {}) };
    delete rest[key];
    onChange({ ...franchise, lineups: rest });
  };
  return (
    <div className="duel-src">
      <p>
        <Ic as={m.source.mine === 'photo' || m.source.theirs === 'photo' ? Camera : ListOrdered} />
        <span>
          {same ? t('Titulares de {src}.', { src: label(m.source.mine) }) : t('{a}: {srcA}. {b}: {srcB}.', { a: mine, srcA: label(m.source.mine), b: theirs, srcB: label(m.source.theirs) })}
          {changes > 0 && ` ${changes === 1 ? t('1 titular distinto de la real.') : t('{n} titulares distintos de la real.', { n: changes })}`}
        </span>
      </p>
      <div className="duel-src-actions">
        <LineupPhotoButton franchise={franchise} m={m} onChange={onChange} />
        {franchise.lineups?.[key] && <button className="linkish" onClick={clear}>{t('Volver a la real')}</button>}
      </div>
    </div>
  );
}

/** «Foto de la alineación»: reads the game's lineup screen and keeps it for this game, to compare. */
function LineupPhotoButton({ franchise, m, side = 'mine', onChange }: { franchise: Franchise; m: Matchup; /** Whose order it is when the names don't tell */ side?: 'mine' | 'theirs'; onChange: (f: Franchise, read: 'mine' | 'theirs') => void }) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !m.game) return;
    setBusy(0);
    setMsg('');
    try {
      const read = await readLineupPhoto(file, franchise, m.rival?.name, side, (p) => setBusy(p));
      const got = (['mine', 'theirs'] as const).filter((x) => read[x].ids.length >= 3);
      if (!got.length) setMsg(t('No he reconocido la alineación. Haz la foto más recta y cerca de la pantalla de alineaciones.'));
      else {
        const key = lineupKey(m.game);
        const prev = franchise.lineups?.[key] ?? {};
        const next = { ...prev, pos: { ...prev.pos }, guests: { ...prev.guests } };
        for (const x of got) {
          next[x] = read[x].ids;
          next.pos[x] = read[x].pos;
          Object.assign(next.guests, read[x].guests);
        }
        onChange({ ...franchise, lineups: { ...(franchise.lineups ?? {}), [key]: next } }, got.includes(side) ? side : got[0]);
      }
    } catch {
      setMsg(t('No se pudo leer'));
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={onFile} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <button className="lu-photo" disabled={busy !== null} onClick={() => (touch ? camera : input).current?.click()}>
        <Ic as={Camera} />{busy !== null ? `${Math.round(busy * 100)}%` : t('Foto')}
      </button>
      {touch && busy === null && <button className="lu-photo" onClick={() => input.current?.click()} aria-label={t('Galería')}><Ic as={Images} /></button>}
      {msg && <p className="error lu-msg">{msg}</p>}
    </>
  );
}

const avg = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : Math.round(((x ?? y)! + (y ?? x)!) / 2));
const short = (name: string) => { const p = name.split(' '); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : name; };

/** Duels at a glance in the card: «Ruiz 78 [C] ——|—— 82 Ferrer». */
function MatchupStrip({ duels, ca, cb, onOpen }: { duels: Duel[]; ca: string; cb: string; onOpen: () => void }) {
  const both = duels.filter((d) => d.mine?.overall && d.theirs?.overall);
  const won = both.filter((d) => d.mine!.overall > d.theirs!.overall).length;
  const lost = both.filter((d) => d.mine!.overall < d.theirs!.overall).length;
  return (
    <button className="mstrip" onClick={onOpen} aria-label={t('Duelos por posición')}>
      <span className="ms-head">
        <span className="gd-sec">{t('Duelos por posición')}</span>
        {both.length > 0 && <span className="ms-tally">{t('Ganas')} <b style={{ color: ca }}>{won}</b>-{lost}</span>}
      </span>
      {duels.filter((d) => d.mine || d.theirs).map((d) => {
        const a = d.mine, b = d.theirs;
        const w = a?.overall && b?.overall ? (a.overall > b.overall ? 'a' : b.overall > a.overall ? 'b' : null) : null;
        return (
          <span key={d.position} className="ms-row">
            <span className={`ms-n left ${w === 'a' ? 'won' : ''}`}>{a ? last(a.name) : '—'}</span>
            <b className="ms-o" style={{ color: w === 'a' ? ca : undefined }}>{a?.overall || ''}</b>
            <span className="ms-pos">{d.position}</span>
            <TugBar a={a?.overall || undefined} b={b?.overall || undefined} ca={ca} cb={cb} thin />
            <b className="ms-o" style={{ color: w === 'b' ? cb : undefined }}>{b?.overall || ''}</b>
            <span className={`ms-n ${w === 'b' ? 'won' : ''}`}>{b ? last(b.name) : '—'}</span>
          </span>
        );
      })}
    </button>
  );
}
const last = (name: string) => { const p = name.split(' '); return p.length > 1 ? p.slice(1).join(' ') : name; };

function KeyLine({ k }: { k: Key }) {
  return <p className={`keyline ${k.tone}`}><span aria-hidden>{k.tone === 'good' ? '▲' : k.tone === 'bad' ? '▼' : 'ℹ'}</span> {k.text}</p>;
}

/** Under the score of the Agenda card, as in the basketball app: the full preview, in your team's colour, and noting the result. */
function CardActions({ onPreview, onNote, note }: { onPreview: () => void; onNote: () => void; note: ReactNode }) {
  return (
    <div className="gd-actions">
      <button type="button" className="go" onClick={onPreview}>{t('Previa completa')}<ChevronRight size={16} aria-hidden /></button>
      <button type="button" onClick={onNote}>{note}</button>
    </div>
  );
}

const shortDay = (g: Game, day: string) => (g.date === day ? t('Hoy') : `${Number(g.date.slice(8))}/${Number(g.date.slice(5, 7))}`);

/**
 * Your playoffs (Agenda, and Game Day when there is no game to preview): the next game of your series with
 * the button to note it, or where you are in them; below, the other series.
 */
export function PlayoffCard({ franchise, schedule, playoffs, rows, onChange, onOpen, onBracket }: {
  franchise: Franchise; schedule: Schedule; playoffs: MyPlayoffs; rows?: Record<string, [number, number]>; onChange: (f: Franchise) => void; onOpen: () => void; onBracket: () => void;
}) {
  const m = useMatchup(franchise, schedule, null, playoffs);
  const stars = useFranchiseIds(franchise);
  const [open, setOpen] = useState<{ key: string; noting?: boolean } | null>(null);
  if (!m.me) return null;
  const { run, bracket, next } = playoffs;
  const { series } = run;
  const openSeries = (s: Series) => setOpen({ key: s.key });
  const strip = series && run.rival && <SeriesStrip playoffs={playoffs} series={series} dayLabel={(g) => shortDay(g, m.day)} onOpen={() => openSeries(series)} />;
  const saved = playoffsOf(franchise);
  const seedsByHand = !!saved.seeds && !saved.auto;
  const { ca, cb } = sideColors(m.me, m.rival);
  return (
    <>
      {next && series && m.game ? (
        <section className="gdcard" aria-label={titleOf(series)}>
          <MatchHeader franchise={franchise} m={m} label={gameLabel(m.game, m.day)} seriesScore action={<button onClick={onBracket}>{t('Cuadro')}<ChevronRight aria-hidden /></button>} />
          <CardActions onPreview={onOpen} onNote={() => setOpen({ key: series.key, noting: true })} note={t('Apuntar partido {n}', { n: m.spot!.n })} />
          {strip}
          {m.spot!.n === 1 && run.path.filter(Boolean).length === 1 && !seedsByHand && (
            <p className="pr-seeds">{t('Rival según tu clasificación.')} <button className="st-link" onClick={onBracket}>{t('¿No es este? Corrige los puestos')}</button></p>
          )}
          {(m.sp!.mine || m.sp!.theirs) && (
            <div className="gd-sp"><Starters franchise={franchise} m={m} ca={ca} cb={cb} stars={stars} onChange={onChange}><span className="gd-sec"><Ic as={Star} />{t('Abridores probables')}</span></Starters></div>
          )}
          {m.duels!.filter((d) => d.mine || d.theirs).length >= 3 && <MatchupStrip duels={m.duels!} ca={ca} cb={cb} onOpen={onOpen} />}
          {m.keys![0] && <div className="gd-key"><KeyLine k={m.keys![0]} /></div>}
        </section>
      ) : <RunCard franchise={franchise} me={m.me.abbr} playoffs={playoffs} strip={strip} onChange={onChange} onBracket={onBracket} />}
      {run.stage !== 'unknown' && <OtherSeries franchise={franchise} run={run} bracket={bracket} onOpen={openSeries} />}
      {open && <MySeriesSheet key={open.key} franchise={franchise} seriesKey={open.key} rows={rows} noting={open.noting} follow onChange={onChange} onClose={() => setOpen(null)} />}
    </>
  );
}

/** The game in the Agenda: header, the duels at a glance, a key and the next games. */
export function GameDayCard({ franchise, schedule, onChange, onOpen, onOpenCalendar }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; onOpen: () => void; onOpenCalendar: () => void;
}) {
  const m = useMatchup(franchise, schedule);
  const logos = useLogos();
  const withLogos = !!m.upcoming?.some((g) => logos[g.rival]);
  const stars = useFranchiseIds(franchise);
  const [scoring, setScoring] = useState(false);
  if (!m.me) return null;
  if (!m.game) return <section className="card"><h2 style={{ marginTop: 0 }}>{t('Temporada regular terminada')}</h2><p className="muted">{t('Tu equipo ya ha jugado sus 162 partidos.')}</p></section>;
  const { ca, cb } = sideColors(m.me, m.rival);
  const shown = m.duels!.filter((d) => d.mine || d.theirs);
  return (
    <section className="gdcard" aria-label="Game Day">
      <MatchHeader franchise={franchise} m={m} label={gameLabel(m.game, m.day)}
        action={<button onClick={onOpenCalendar}><Ic as={CalendarDays} />{t('Calendario')}</button>} />
      <CardActions onPreview={onOpen} onNote={() => setScoring(true)} note={<><PenLine size={16} aria-hidden />{m.resultOf(m.game) ? t('Cambiar') : t('Resultado')}</>} />
      {(m.sp!.mine || m.sp!.theirs) && (
        <div className="gd-sp">
          <Starters franchise={franchise} m={m} ca={ca} cb={cb} stars={stars} onChange={onChange}>
            <span className="gd-sec"><Ic as={Star} />{t('Abridores probables')}</span>
          </Starters>
        </div>
      )}
      {shown.length >= 3 && <MatchupStrip duels={m.duels!} ca={ca} cb={cb} onOpen={onOpen} />}
      <button className="gd-lineup" onClick={onOpen}><Ic as={ListOrdered} />{t('Alineación de bateo: sugerida, real y la de tu foto')} ›</button>
      {m.keys![0] && <div className="gd-key"><KeyLine k={m.keys![0]} /></div>}
      {m.upcoming!.length > 0 && (
        <div className="gd-next">
          <span className="gd-sub">{t('Próximos rivales')}</span>
          <ul className={withLogos ? 'nx-list' : undefined}>
            {m.upcoming!.map((g) => {
              const r = teamByAbbr(franchise, g.rival);
              return (
                <li key={gameKey(g)}>
                  {withLogos
                    ? <NextGame abbr={g.rival} name={r?.name} color={r?.color} color2={r?.color2} logo={logos[g.rival]} away={g.away} date={shortDate(g.date)} />
                    : <>
                      <span className="mini" style={{ background: r?.color, boxShadow: `inset 0 -2px 0 ${r?.color2}` }}>{g.away && <i>@</i>}{g.rival}</span>
                      <small>{shortDate(g.date)}</small>
                    </>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {scoring && <ScoreSheet franchise={franchise} games={m.games} game={m.game} onChange={onChange} onClose={() => setScoring(false)} />}
    </section>
  );
}

/** Full preview of a game (Game Day page). */
export function GameDayPage({ franchise, onChange, onBack, showBack, onOpenBracket }: { franchise: Franchise; onChange: (f: Franchise) => void; onBack: () => void; showBack: boolean; onOpenBracket: () => void }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => { loadSchedule(franchise.season).then(setSchedule); }, [franchise.season]);
  const [picked, setPicked] = useState<string | null>(null);
  // The save moved to another day (from the agenda column or the calendar): follow the next game again.
  const [shownDay, setShownDay] = useState(franchise.currentDate);
  if (shownDay !== franchise.currentDate) { setShownDay(franchise.currentDate); setPicked(null); }
  const me = myTeam(franchise)?.abbr;
  const rows = useMemo(() => (schedule ? saveRows(franchise, (me && schedule[me]) || []) : undefined), [franchise, schedule, me]);
  const playoffs = useMemo(() => (schedule ? myPlayoffs(franchise, rows, (me && schedule[me]) || []) : null), [franchise, schedule, rows, me]);
  const m = useMatchup(franchise, schedule, picked, playoffs);
  const stars = useFranchiseIds(franchise);
  const [scoring, setScoring] = useState(false);
  const [calOpen, setCalOpen] = useState(false);

  const head = (
    <>
      {showBack && <button className="backlink" onClick={onBack}>‹ {t('Agenda')}</button>}
      <header className="pagehead hwhead"><small><Ic as={Baseball} />{t('Temporada')} {franchise.season}</small><h1>Game Day</h1></header>
    </>
  );
  if (!schedule) return <>{head}<p className="muted">{t('Cargando calendario…')}</p></>;
  if (m.me && !m.game && playoffs) return <div className="gdpage hw">{head}<PlayoffCard franchise={franchise} schedule={schedule} playoffs={playoffs} rows={rows} onChange={onChange} onOpen={onBack} onBracket={onOpenBracket} /></div>;
  if (!m.me || !m.game) return <>{head}<p className="card">{t('Tu equipo ya ha jugado sus 162 partidos.')}</p></>;
  const { ca, cb } = sideColors(m.me, m.rival);
  const hasRival = rivalPlayers(franchise, m.rival).length > 0;
  // The arrows go through your games: the ones of the calendar, or those of your playoffs.
  const at = m.games.indexOf(m.game);
  const arrow = (g: Game | undefined, label: string, icon: ReactNode) => <button className="gd-arrow" disabled={!g} onClick={() => g && setPicked(gameKey(g))} aria-label={label}>{icon}</button>;
  return (
    <div className="gdpage hw">
      <header className="gd-bar">
        <div>
          {showBack && <button className="gd-back" onClick={onBack}><ChevronLeft size={16} aria-hidden />{t('Agenda')}</button>}
          <h1 className={showBack ? 'sr-only' : undefined}>Game Day</h1>
        </div>
        <div className="gd-step">
          {arrow(m.games[at - 1], t('Partido anterior'), <ChevronLeft size={20} aria-hidden />)}
          <span aria-live="polite">{m.spot ? t('Partido {n} de {total}', { n: m.spot.n, total: m.spot.series.need * 2 - 1 }) : gameLabel(m.game, m.day)}</span>
          {arrow(m.games[at + 1], t('Partido siguiente'), <ChevronRight size={20} aria-hidden />)}
        </div>
        <button className="gd-cal" onClick={() => setCalOpen(true)} aria-label={t('Calendario')} title={t('Calendario')}><CalendarDays size={20} aria-hidden /></button>
      </header>
      <section className="gdcard">
        <MatchHeader franchise={franchise} m={m} label={gameLabel(m.game, m.day)} onScore={() => setScoring(true)}
          below={playoffs && m.spot && <SeriesStrip playoffs={playoffs} series={m.spot.series} dayLabel={(g) => shortDay(g, m.day)} selected={gameKey(m.game)} onPick={setPicked} />} />
      </section>

      <section className="card">
        <Starters franchise={franchise} m={m} ca={ca} cb={cb} stars={stars} onChange={onChange}>
          <h3 className="sectiontitle">{t('Abridores probables')}</h3>
        </Starters>
        {!(m.picked!.mine && m.picked!.theirs) && <p className="small-print muted">{franchise.myLineups?.rotation?.length || setStartersOf(franchise)?.rotation ? t('Según la rotación de tu partida y el orden de los partidos. Puede variar por descansos. Las lesiones se marcan en Plantillas.') : t('Según tu rotación de 5 abridores (por OVR) y el orden de los partidos. Puede variar por descansos. Las lesiones se marcan en Plantillas.')}</p>}
      </section>

      <GameStars m={m} ids={stars} ca={ca} cb={cb} />

      <Lineup franchise={franchise} m={m} ca={ca} cb={cb} onChange={onChange} />

      <section className="card">
        <div className="sectionhead">
          <h3 className="sectiontitle">{t('Duelos por posición')}</h3>
          <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />
        </div>
        <Tally duels={m.duels!} me={m.me} rival={m.rival} />
        <ul className="duels">
          {m.duels!.map((d) => <DuelRow key={d.position} label={d.position} a={d.mine} b={d.theirs} wasA={d.mineWas} wasB={d.theirsWas} forA={d.mineFor} forB={d.theirsFor} ca={ca} cb={cb} stars={stars} />)}
        </ul>
        <DuelSourceNote franchise={franchise} m={m} onChange={onChange} />
        <p className="small-print muted">
          {hasRival ? t('Toca un duelo para comparar sus ratings. Las posiciones que falten en una alineación salen de tu plantilla.') : t('Haz una foto a la plantilla de {team} en tu partida para ver sus titulares.', { team: m.rival?.name ?? m.game.rival })}
        </p>
      </section>

      {m.keys!.length > 0 && (
        <section className="card">
          <h3 className="sectiontitle">{t('Claves del partido')}</h3>
          {m.keys!.map((k) => <KeyLine key={k.text} k={k} />)}
        </section>
      )}

      {/* The real form is the regular season's. */}
      {!playoffs && <section className="card">
        <h3 className="sectiontitle">{t('Forma real de {team}', { team: m.rival ? nickname(m.rival) : m.game.rival })}</h3>
        <div className="formgrid">
          <span><b>{m.rivalForm!.w}-{m.rivalForm!.l}</b><small>{t('Balance')}</small></span>
          <span><b>{m.rivalForm!.last10.w}-{m.rivalForm!.last10.l}</b><small>{t('Últimos 10')}</small></span>
          <span><b>{m.rivalForm!.streak ? `${m.rivalForm!.streak[0] === 'W' ? t('G') : t('P')}${m.rivalForm!.streak.slice(1)}` : '—'}</b><small>{t('Racha')}</small></span>
          <span><b>{m.rivalForm!.home.w}-{m.rivalForm!.home.l}</b><small>{t('En casa')}</small></span>
          <span><b>{m.rivalForm!.away.w}-{m.rivalForm!.away.l}</b><small>{t('Fuera')}</small></span>
        </div>
      </section>}

      {scoring && m.spot && <MySeriesSheet key={m.spot.series.key} franchise={franchise} seriesKey={m.spot.series.key} rows={rows} noting={!m.resultOf(m.game)} onChange={onChange} onClose={() => setScoring(false)} />}
      {scoring && !m.spot && <ScoreSheet franchise={franchise} games={m.games} game={m.game} onChange={onChange} onClose={() => setScoring(false)} />}
      {calOpen && <SeasonCalendar franchise={franchise} schedule={schedule} onChange={(f) => { setPicked(null); onChange(f); }} onClose={() => setCalOpen(false)} />}
    </div>
  );
}
