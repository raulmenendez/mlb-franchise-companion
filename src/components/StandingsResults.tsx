import { ChevronLeft, ChevronRight, Pencil, Play, PlayCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { savedResult } from '../gameday';
import { myTeam, nickname, teamByAbbr } from '../league';
import { fixturesOn, gameDays, gamesOn, realLines, type Fixture, type RealGame } from '../realLeague';
import { addDays, gameKey, longDate, monthName, realResult, weekdayInitial, type Game, type Schedule } from '../schedule';
import { t } from '../i18n';
import { Ic } from './Icon';
import ScoreSheet from './ScoreSheet';
import TeamBadge from './TeamBadge';
import '../realGame.css';

/** Liga → Resultados: one day at a time, the games played and, further on, those still to play. */

type Rows = Record<string, [number, number]>;

/** Monday of that day's week. */
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00`).getDay() + 6) % 7));

/**
 * The whole week of the day shown, Monday to Sunday, with arrows to the weeks before and after. Days
 * with no games cannot be picked and days still to play are lighter. Shared by your save and the real league.
 */
function WeekStrip({ days, day, onPick, isPlayed }: {
  /** Days with games, oldest first */ days: string[]; day: string; onPick: (day: string) => void; isPlayed: (day: string) => boolean;
}) {
  const monday = mondayOf(day);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  // The next week with games, on the day nearest to the same weekday.
  const target = (step: 1 | -1) => {
    const near = step > 0 ? days.find((d) => d > week[6]) : days.filter((d) => d < monday).pop();
    if (!near) return undefined;
    const there = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(near), i));
    const distance = (d: string) => Math.abs(there.indexOf(d) - week.indexOf(day));
    return there.filter((d) => days.includes(d)).sort((x, y) => distance(x) - distance(y))[0];
  };
  const arrow = (step: 1 | -1) => {
    const to = target(step);
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return <button type="button" className="arrow" disabled={!to} onClick={() => to && onPick(to)} aria-label={t(step < 0 ? 'Semana anterior' : 'Semana siguiente')}><Icon size={20} aria-hidden /></button>;
  };
  return (
    <div className="wk">
      <div className="wk-head">{arrow(-1)}<b>{monthName(Number(day.slice(5, 7)))} {day.slice(0, 4)}</b>{arrow(1)}</div>
      <div className="wk-days">
        {week.map((d) => (
          <button key={d} type="button" disabled={!days.includes(d)} className={`${d === day ? 'on' : ''} ${isPlayed(d) ? '' : 'todo'}`} aria-pressed={d === day} aria-label={longDate(d)} onClick={() => onPick(d)}>
            <small>{weekdayInitial(d)}</small><b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The day shown, what it has and the way back to where you came in. */
function DayHeading({ day, note, back }: { day: string; note: string; back?: { label: string; go: () => void } }) {
  return (
    <div className="st-dayhead">
      <div><b>{longDate(day)}</b><small>{note}</small></div>
      {back && <button className="st-link" onClick={back.go}>{back.label}</button>}
    </div>
  );
}

const nameOf = (f: Franchise, abbr: string) => { const tm = teamByAbbr(f, abbr); return tm ? nickname(tm) : abbr; };

/**
 * A game with both teams side by side and their W-L. Your save's own game adds the score around the
 * «@» (away and home) and a line below.
 */
function FixtureCard({ franchise, g, mine, records, score, children }: { franchise: Franchise; g: Fixture; mine?: boolean; records?: Rows; score?: [away: number, home: number]; children?: React.ReactNode }) {
  const side = (abbr: string, i: 0 | 1) => (
    <span className={`fx-side ${i ? 'right' : ''} ${score ? (score[i] > score[1 - i] ? 'won' : 'lost') : ''}`}>
      <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" />
      <span><b>{nameOf(franchise, abbr)}</b><small>{records?.[abbr] ? records[abbr].join('-') : ''}</small></span>
    </span>
  );
  const runs = (i: 0 | 1) => score && <b className={score[i] > score[1 - i] ? 'won' : ''}>{score[i]}</b>;
  return (
    <div className={`rc ${mine ? 'mine' : ''}`}>
      <div className="fx">{side(g.away, 0)}<span className="fx-at">{runs(0)}@{runs(1)}</span>{side(g.home, 1)}</div>
      {children}
    </div>
  );
}

/** Real games of a day: the results up to the day of your save and, from then on, the games still to play. */
export function RealResults({ franchise, schedule, today, lastDay, records, from, onOpen }: {
  franchise: Franchise; schedule: Schedule; /** Day your save is on */ today: string; /** Last day with results before it */ lastDay: string | null; records: Rows;
  /** Game you come back from: its day shows again */ from: RealGame | null; onOpen: (g: RealGame) => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const days = useMemo(() => gameDays(schedule), [schedule]);
  const home = lastDay ?? days[0];
  // The day you pick holds until your save moves on.
  const [picked, setPicked] = useState({ home, day: from?.date ?? home });
  const day = picked.home === home ? picked.day : home;
  const setDay = (d: string) => setPicked({ home, day: d });
  const past = !!day && day < today;
  // W-L of each team after that day's games.
  const dayRecords = useMemo((): Rows => (past ? Object.fromEntries(realLines(schedule, addDays(day, 1)).map((r) => [r.abbr, [r.w, r.l]])) : {}), [schedule, day, past]);
  if (!day) return <p className="muted">{t('No hay partidos.')}</p>;
  const isMine = (g: Fixture) => g.away === me || g.home === me;
  const mineFirst = <T extends Fixture>(list: T[]) => list.sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const results = past ? mineFirst(gamesOn(schedule, day)) : [];
  const pending = mineFirst(fixturesOn(schedule, day).filter((g) => !past || !g.played));
  const n = results.length + pending.length;
  return (
    <>
      <WeekStrip days={days} day={day} onPick={setDay} isPlayed={(d) => d < today} />
      <DayHeading day={day} note={`${n === 1 ? t('1 partido') : t('{n} partidos', { n })}${past ? '' : ` · ${t('por jugar')}`}`}
        back={day !== home ? { label: lastDay ? t('Últimos resultados') : t('Volver a tu día'), go: () => setDay(home) } : undefined} />
      <div className="st-results">
        {results.map((g) => <ResultCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} records={dayRecords} onOpen={() => onOpen(g)} />)}
        {pending.map((g) => <FixtureCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} records={records} />)}
      </div>
    </>
  );
}

/** Google's Videos tab (udm=7) searching for the highlights of a real game, as in the basketball app. Only a link. */
export function highlightsUrl(away: string, home: string, day: string) {
  const date = new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return `https://www.google.com/search?udm=7&q=${encodeURIComponent(`${away} at ${home} game highlights ${date}`)}`;
}

/** A real result: both teams facing each other with their W-L and the arrow towards the winner. The pitchers of the decision are on its page. */
function ResultCard({ franchise, g, mine, records, onOpen }: {
  franchise: Franchise; g: RealGame; mine: boolean; records: Rows; onOpen: () => void;
}) {
  const me = myTeam(franchise);
  // Your result of the same game, when you noted it.
  let noted: [number, number] | null = null;
  let realWon = false;
  if (mine && me) {
    const key = gameKey({ date: g.date, rival: g.away === me.abbr ? g.home : g.away, away: g.away === me.abbr, runs: null, rivalRuns: null, n: g.n });
    noted = franchise.results?.[key] ?? null;
    realWon = g.away === me.abbr ? g.awayRuns > g.homeRuns : g.homeRuns > g.awayRuns;
  }
  const away = nameOf(franchise, g.away), home = nameOf(franchise, g.home);
  const awayWon = g.awayRuns > g.homeRuns;
  const team = (abbr: string) => (
    <span className="rs-team"><TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" /><strong>{nameOf(franchise, abbr)}</strong><small>{records[abbr]?.join('-')}</small></span>
  );
  return (
    <div className={`rc opens ${mine ? 'mine' : ''}`}>
      <div className="rs">
        {team(g.away)}
        <b className={awayWon ? 'won' : ''}>{g.awayRuns}</b>
        <span className="rs-mid">{awayWon && <Play size={10} className="flip" aria-hidden />}<span>{t('Final')}</span>{!awayWon && <Play size={10} aria-hidden />}</span>
        <b className={awayWon ? '' : 'won'}>{g.homeRuns}</b>
        {team(g.home)}
      </div>
      <div className="rc-links">
        <a className="rc-hl" href={highlightsUrl(away, home, g.date)} target="_blank" rel="noopener noreferrer"><PlayCircle size={15} aria-hidden />{t('Resumen')}<span className="sr-only"> ({t('abre una búsqueda de vídeos en Google')})</span></a>
        <button type="button" onClick={onOpen}>{t('Ver partido')}<span className="sr-only">: {away} - {home}</span><ChevronRight size={15} aria-hidden /></button>
      </div>
      {noted && (
        <p className={`rc-mine ${(noted[0] > noted[1]) === realWon ? 'same' : ''}`}>
          {t('En tu partida: {r}', { r: `${noted[0] > noted[1] ? t('Victoria') : t('Derrota')} ${noted[0]}-${noted[1]}` })}
          {' · '}{(noted[0] > noted[1]) === realWon ? t('igual que en la realidad') : t('distinto a la realidad')}
        </p>
      )}
    </div>
  );
}

/** The games of your save by day, played or to play, with the other games of that day. */
export function MyResults({ franchise, schedule, today, records, onChange }: {
  franchise: Franchise; schedule: Schedule; today: string; /** W-L of each team in your save */ records?: Rows; onChange: (f: Franchise) => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const games = useMemo(() => (me ? schedule[me] ?? [] : []), [schedule, me]);
  const days = useMemo(() => [...new Set(games.map((g) => g.date))], [games]);
  // Where your save is: your last game up to its day.
  const home = useMemo(() => days.filter((d) => d <= today).pop() ?? days[0], [days, today]);
  const [day, setDay] = useState(home);
  useEffect(() => setDay(home), [home]);
  const [scoring, setScoring] = useState<Game | null>(null);
  if (!me) return <p className="muted">{t('Elige tu equipo para ver aquí sus partidos.')}</p>;
  if (!day) return <p className="muted">{t('No hay partidos.')}</p>;
  const own = games.filter((g) => g.date === day);
  const others = fixturesOn(schedule, day).filter((g) => g.away !== me && g.home !== me);
  const played = (d: string) => games.some((g) => g.date === d && savedResult(franchise, g));
  return (
    <>
      <WeekStrip days={days} day={day} onPick={setDay} isPlayed={played} />
      <DayHeading day={day} note={others.length > 0 ? t('{n} partidos', { n: own.length + others.length }) : `${own.length === 1 ? t('Tu partido') : t('Tus {n} partidos', { n: own.length })}${played(day) ? '' : ` · ${t('por jugar')}`}`}
        back={day !== home ? { label: t('Volver a tu día'), go: () => setDay(home) } : undefined} />
      <div className="st-results">
        {own.map((g) => <MyGame key={g.n} franchise={franchise} g={g} me={me} past={day < today} records={records} onScore={() => setScoring(g)} />)}
        {others.map((g) => <FixtureCard key={g.home + g.n} franchise={franchise} g={g} records={records} />)}
      </div>
      {others.length > 0 && <p className="st-note">{t('De los demás equipos solo se guarda el balance, así que sus partidos no llevan marcador.')}</p>}
      {scoring && <ScoreSheet franchise={franchise} games={games} game={scoring} onChange={onChange} onClose={() => setScoring(null)} />}
    </>
  );
}

function MyGame({ franchise, g, me, past, records, onScore }: { franchise: Franchise; g: Game; me: string; past: boolean; records?: Rows; onScore: () => void }) {
  const saved = savedResult(franchise, g);
  // The real score shows once the game is behind you, or you have noted yours.
  const real = past || saved ? realResult(g) : null;
  return (
    <FixtureCard franchise={franchise} g={{ away: g.away ? me : g.rival, home: g.away ? g.rival : me, n: g.n, date: g.date }} mine records={records}
      score={saved ? (g.away ? saved : [saved[1], saved[0]]) : undefined}>
      <div className="rc-foot">
        <span>{real && <>{t('En la realidad')}: {real[0] > real[1] ? t('Victoria') : t('Derrota')} {real[0]}-{real[1]}</>}</span>
        <button onClick={onScore}><Ic as={Pencil} />{saved ? t('Editar') : t('Apuntar resultado')}</button>
      </div>
    </FixtureCard>
  );
}
