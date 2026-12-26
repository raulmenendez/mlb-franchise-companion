import { Ic, Baseball } from './Icon';
import { Camera, ChevronDown, Images, ListOrdered, Loader2, TriangleAlert, Trophy, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FREE_AGENT, type Franchise, type Player, type Position } from '../types';
import { myTeam, nickname, rivalTeams, teamByAbbr, teamsOf } from '../league';
import { shortDate, type Schedule } from '../schedule';
import { readSyncPhoto, type PhotoRead, type ResultRow, type StandRow } from '../photoSync';
import { bracketOf, fixScoreOf, joinReads, type BracketRead, type FixedScores } from '../bracketPhoto';
import { LEAGUE_KEYS, SEEDS, allSeries, leagueName, playoffsOf, sameSeeds, saveBracket, saveSeeds, standingsSeeds } from '../playoffs';
import { placed, saveRows, withRows } from '../saveStandings';
import { matchPlayer } from '../players';
import { resetStarters } from '../starters';
import { newId } from '../storage';
import { Crest, SeedPicks, nameOf, titleOf } from './Playoffs';
import TeamSelect from './TeamSelect';
import { t } from '../i18n';

/** Phone or tablet: the photo buttons open the camera straight away. */
export const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * «Sincroniza con fotos», as in the basketball app: one button for every screen of your save.
 * On a phone or tablet the camera opens straight away (with «Galería» beside it); on a PC, the files.
 * Several photos at once; the app tells which screen each one is and shows one review.
 */
export default function SyncPhotos({ franchise, schedule, onChange, compact = false }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const touch = isTouch();
  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length) setFiles(list);
  };
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFiles} />
      {compact ? (
        <button className="tool" onClick={() => (touch ? camera : input).current?.click()}><Ic as={Camera} />{t('Leer foto')}</button>
      ) : (
        <div className="syncbtn">
          <button className="sb-main" onClick={() => (touch ? camera : input).current?.click()}>
            <span className="sb-icon" aria-hidden><Camera size={22} strokeWidth={2} /></span>
            <span className="sb-text">
              <b>{t('Sincroniza con fotos')}</b>
              <small>{touch ? t('Haz una foto a la tele: clasificación, calendario, resultados, plantillas o playoffs') : t('Clasificación, calendario, resultados, plantillas y playoffs de tu partida, todo a la vez')}</small>
            </span>
          </button>
          {touch && <button className="sb-gallery" onClick={() => input.current?.click()}><Images size={20} strokeWidth={2} aria-hidden /><small>{t('Galería')}</small></button>}
        </div>
      )}
      {files && <SyncSheet franchise={franchise} schedule={schedule} onChange={onChange} files={files} onClose={() => setFiles(null)} />}
    </>
  );
}

interface Photo { url: string; status: 'waiting' | 'reading' | 'done' | 'error'; progress: number; read?: PhotoRead; found: number }
type Kind = NonNullable<PhotoRead['kind']>;

/**
 * One review for every photo, as in the basketball app: photos are read one after another
 * (you can add more while it reads), each one says which screen it is, and every kind of data
 * gets its own section that you can switch off before applying it all at once.
 */
function SyncSheet({ franchise, schedule, onChange, files, onClose }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; files: File[]; onClose: () => void;
}) {
  const me = myTeam(franchise);
  const games = useMemo(() => (me ? schedule[me.abbr] ?? [] : []), [schedule, me]);
  const saved = saveRows(franchise, games) ?? {};
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [stand, setStand] = useState<StandRow[]>([]);
  /** Teams of each photo of the standings, from top to bottom: level teams are saved in that order. */
  const [tables, setTables] = useState<string[][]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [rosters, setRosters] = useState<{ team: string; rows: PhotoRead['roster']; lineups?: PhotoRead['lineups'] }[]>([]);
  const [bracket, setBracket] = useState<BracketRead | null>(null);
  const [scores, setScores] = useState<FixedScores>({});
  const [use, setUse] = useState<Record<Kind, boolean>>({ standings: true, results: true, calendar: true, roster: true, playoffs: true });
  const [open, setOpen] = useState<Record<Kind, boolean>>({ standings: false, results: true, calendar: true, roster: false, playoffs: false });
  const [done, setDone] = useState('');
  const touch = isTouch();

  const queue = useRef<{ file: File; index: number }[]>([]);
  const count = useRef(0);
  const busy = useRef(false);
  const alive = useRef(true);
  const urls = useRef<string[]>([]);
  const more = useRef<HTMLInputElement>(null);
  const moreCamera = useRef<HTMLInputElement>(null);
  // The reading loop outlives renders: it reads the latest franchise from here.
  const latest = useRef({ franchise, games });
  latest.current = { franchise, games };

  const patch = (i: number, p: Partial<Photo>) => setPhotos((prev) => prev.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const take = (read: PhotoRead) => {
    if (read.kind === 'standings') {
      setStand((prev) => [...prev.filter((x) => !read.standings.some((r) => r.abbr === x.abbr)), ...read.standings]);
      setTables((prev) => [...prev, read.standings.map((r) => r.abbr)]);
    }
    if (read.kind === 'results' || read.kind === 'calendar') setResults((prev) => [...prev, ...read.results.filter((r) => !prev.some((x) => x.key === r.key))]);
    if (read.bracket) setBracket((prev) => joinReads(prev, read.bracket!));
    if (read.kind === 'roster') {
      const { franchise: f, games: gs } = latest.current;
      const next = gs.find((g) => g.date >= (f.currentDate ?? ''));
      const team = read.rosterTeam ?? (gs.length && next ? teamByAbbr(f, next.rival)?.name : undefined) ?? '';
      setRosters((prev) => [...prev, { team, rows: read.roster, lineups: read.lineups }]);
    }
  };

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    while (queue.current.length && alive.current) {
      const { file, index } = queue.current.shift()!;
      patch(index, { status: 'reading' });
      try {
        const { franchise: f, games: gs } = latest.current;
        const read = await readSyncPhoto(file, f, gs, (pr) => alive.current && patch(index, { progress: pr }));
        if (!alive.current) break;
        const found = read.kind === 'standings' ? read.standings.length : read.kind === 'results' || read.kind === 'calendar' ? read.results.length : read.kind === 'roster' ? read.roster.length : read.bracket ? Object.keys(read.bracket.wins).length : 0;
        patch(index, { status: 'done', progress: 1, read, found });
        take(read);
      } catch {
        if (alive.current) patch(index, { status: 'error' });
      }
    }
    busy.current = false;
  };

  const enqueue = (list: File[]) => {
    const added = list.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { file, index: count.current++, url };
    });
    setPhotos((prev) => [...prev, ...added.map(({ url }) => ({ url, status: 'waiting' as const, progress: 0, found: 0 }))]);
    queue.current.push(...added.map(({ file, index }) => ({ file, index })));
    void run();
  };

  useEffect(() => {
    alive.current = true;
    enqueue(files);
    return () => {
      alive.current = false;
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onMore = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length) enqueue(list);
  };

  // Standings: folded, only what needs a look (doubtful readings first, then the teams that change).
  const setRow = (abbr: string, p: Partial<StandRow>) => setStand((prev) => prev.map((r) => (r.abbr === abbr ? { ...r, ...p } : r)));
  const doubtful = stand.filter((r) => r.status === 'check');
  const changed = stand.filter((r) => { const b = saved[r.abbr]; return !b || b[0] !== r.w || b[1] !== r.l; });
  const standShown = open.standings ? stand : [...doubtful, ...changed.filter((r) => !doubtful.includes(r))].slice(0, Math.max(3, doubtful.length));
  const resultsToSave = results.filter((r) => r.include && r.game);
  const rosterRows = rosters.reduce((n, r) => n + r.rows.filter((x) => x.include).length, 0);

  const reading = photos.some((p) => p.status === 'waiting' || p.status === 'reading');
  const standToSave = stand.filter((r) => r.include);
  const willApply = (use.standings && standToSave.length > 0) || (use.results && resultsToSave.length > 0) || (use.roster && rosterRows > 0) || (use.playoffs && !!bracket);

  const apply = () => {
    let f = { ...franchise };
    let n = 0;
    if (use.standings && standToSave.length) {
      const rows = Object.fromEntries(standToSave.map((r) => [r.abbr, [r.w, r.l] as [number, number]]));
      const lists = tables.map((l) => l.filter((x) => rows[x]));
      // A photo with your team says how many of your games it holds; without it, the results noted so far count as held.
      f = me && rows[me.abbr]
        ? { ...f, saveStandings: { date: franchise.currentDate ?? '', rows: placed({ ...franchise.saveStandings?.rows, ...rows }, teamsOf(franchise), lists) } }
        : withRows(f, { ...saved, ...rows }, lists);
      n += standToSave.length;
    }
    if (use.results && resultsToSave.length) {
      f.results = { ...(f.results ?? {}), ...Object.fromEntries(resultsToSave.map((r) => [r.key, [r.mine, r.theirs] as [number, number]])) };
      n += resultsToSave.length;
    }
    if (use.playoffs && bracket) {
      const was = playoffsOf(f);
      const rows = saveRows(f, games);
      const seeds = saveSeeds(was, rows, teamsOf(f));
      const same = LEAGUE_KEYS.every((k) => sameSeeds(seeds[k], bracket.seeds[k]));
      const now = allSeries(saveBracket(was, bracket.seeds));
      const changed = allSeries(bracketOf(bracket, scores).bracket).filter((s, i) => s.x + s.y > 0 && (now[i].a !== s.a || now[i].b !== s.b || now[i].x !== s.x || now[i].y !== s.y));
      f.playoffs = {
        ...was,
        // Other seeds than the ones of the standings are kept like the ones corrected by hand.
        ...(same ? { seeds, auto: was.seeds ? was.auto : true } : { seeds: bracket.seeds, auto: false, seen: standingsSeeds(was, rows, teamsOf(f)) }),
        series: { ...was.series, ...Object.fromEntries(changed.map((s) => [s.key, { a: s.a!, b: s.b!, x: s.x, y: s.y }])) },
      };
      n += changed.length + (same ? 0 : 1);
    }
    if (use.roster) for (const r of rosters) {
      const mine = r.team === '' || r.team === me?.name;
      const team = mine ? undefined : r.team;
      const ls = r.lineups;
      const ids: string[] = [];
      const posList: string[] = [];
      let players = [...f.players];
      for (const x of r.rows.filter((x) => x.include)) {
        posList.push(x.pos);
        const own = players.filter((p) => p.team === team);
        const old = matchPlayer(x.name, own, players);
        if (old) {
          // Keep what you already had (position, ratings) and what the photo does not show.
          const upd: Player = { ...old, seen: f.season, potential: x.potential ?? old.potential, contract: contractOf(x, old, team), overall: x.ovr ?? old.overall, age: x.age ?? old.age, bats: ls?.rotation ? old.bats : x.bats ?? old.bats, throws: x.throws ?? old.throws, team };
          players = players.map((p) => (p.id === old.id ? upd : p));
          ids.push(old.id);
        } else {
          const p: Player = {
            id: newId(), name: x.name, primaryPosition: (x.pos || 'DH') as Position, secondaryPositions: [], age: x.age ?? 27, overall: x.ovr ?? 60,
            potential: x.potential, bats: x.bats ?? 'R', throws: x.throws ?? 'R', level: 'MLB', ratings: {},
            contract: contractOf(x, undefined, team), team, seen: f.season,
          };
          players = [...players, p];
          ids.push(p.id);
        }
      }
      f = { ...f, players };
      // Your batting order vs right- or left-handers, or your rotation, as set in the game.
      if (mine && ls && (ls.vs || ls.rotation) && ids.length >= 3) {
        const cur = f.myLineups ?? {};
        // The photo is newer than what you changed by hand.
        f = resetStarters(f, undefined, ls.rotation ? 'rotation' : 'at');
        f.myLineups = ls.rotation ? { ...cur, rotation: ids } : { ...cur, [ls.vs!]: ids, pos: { ...(cur.pos ?? {}), [ls.vs!]: posList } };
      }
      n += ids.length;
    }
    onChange(f);
    setDone(t('Listo: {n} datos actualizados.', { n }));
  };

  const foundLabel = (p: Photo) =>
    p.read?.kind === 'standings' || p.read?.kind === 'playoffs' ? t('{n} equipos leídos', { n: p.found })
      : p.read?.kind === 'results' || p.read?.kind === 'calendar' ? t('{n} resultados leídos', { n: p.found })
        : p.read?.kind === 'roster' ? t('{n} jugadores leídos', { n: p.found })
          : t('No reconocida');

  return createPortal(
    <div className="modal top hw" onClick={onClose}>
      <div className="sheet syncsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('Revisa la sincronización')}>
        <div className="sy-top">
          <div className="calhead">
            <h2>{t('Revisa la sincronización')}</h2>
            <button className="ghost-dark close" onClick={onClose} aria-label={t('Cerrar')}><X size={20} aria-hidden /></button>
          </div>
          <p className="calsub">{t('Una sola revisión para todas las fotos. Corrige lo que haga falta y aplícalo todo de una vez.')}</p>
        </div>

        <div className="sy-body">
          <div className="sy-strip">
            {photos.map((p, i) => (
              <figure key={i} className="sy-photo">
                <div className="sy-thumb">
                  <img src={p.url} alt="" />
                  {p.status !== 'done' ? (
                    <div className="sy-over">
                      {p.status === 'error'
                        ? <><TriangleAlert size={16} aria-hidden />{t('No se pudo leer')}</>
                        : <><Loader2 size={16} className="spin" aria-hidden />{p.status === 'waiting' ? t('En cola') : `${Math.round(p.progress * 100)}%`}</>}
                    </div>
                  ) : (
                    <span className={`sy-kind ${p.read?.kind ? '' : 'warn'}`}>{p.read?.kind ? KIND_LABEL[p.read.kind]() : '?'}</span>
                  )}
                </div>
                <figcaption className={p.status === 'done' && !p.read?.kind ? 'warn' : ''}>
                  {p.status === 'done' ? foundLabel(p) : p.status === 'error' ? t('Prueba otra vez') : t('Leyendo…')}
                </figcaption>
              </figure>
            ))}
            <input ref={more} type="file" accept="image/*" multiple hidden onChange={onMore} />
            <input ref={moreCamera} type="file" accept="image/*" capture="environment" hidden onChange={onMore} />
            <button className="sy-add" onClick={() => (touch ? moreCamera : more).current?.click()}>
              <Camera size={16} aria-hidden />{touch ? t('Hacer otra') : t('Otra foto')}
            </button>
            {touch && <button className="sy-add narrow" onClick={() => more.current?.click()}><Images size={16} aria-hidden />{t('Galería')}</button>}
          </div>

          {photos.some((p) => p.status === 'done' && !p.read?.kind) && (
            <p className="sy-hint">{t('Una foto no se ha reconocido. Hazla más recta y cerca de la tele: la clasificación, el calendario con tus resultados, una plantilla o el cuadro de playoffs.')}</p>
          )}

          {stand.length > 0 && (
            <Section icon={<ListOrdered size={16} aria-hidden />} title={t('Clasificación')}
              badge={doubtful.length ? { text: t('{n} por revisar', { n: doubtful.length }), tone: 'warn' } : { text: t('{n} equipos', { n: stand.length }), tone: 'ok' }}
              summary={t('{n} de 30 equipos · cambian {c}', { n: stand.length, c: changed.length })}
              on={use.standings} onToggle={(v) => setUse((u) => ({ ...u, standings: v }))}>
              <ul className="sy-rows">
                {standShown.map((r) => {
                  const tm = teamByAbbr(franchise, r.abbr);
                  const b = saved[r.abbr];
                  return (
                    <li key={r.abbr} className={`${r.include ? '' : 'off'} ${r.status === 'check' ? 'check' : ''}`}>
                      <input type="checkbox" checked={r.include} onChange={(e) => setRow(r.abbr, { include: e.target.checked })} aria-label={tm?.name ?? r.abbr} />
                      <span className="sy-team">{tm ? nickname(tm) : r.abbr}{b && <small>{t('antes')} {b[0]}-{b[1]}</small>}</span>
                      <input type="number" inputMode="numeric" value={r.w} onChange={(e) => setRow(r.abbr, { w: Number(e.target.value), status: 'unchecked', suggestion: undefined })} aria-label={t('Ganados')} />
                      <span className="sy-dash">-</span>
                      <input type="number" inputMode="numeric" value={r.l} onChange={(e) => setRow(r.abbr, { l: Number(e.target.value), status: 'unchecked', suggestion: undefined })} aria-label={t('Perdidos')} />
                      {r.status === 'check' && (
                        r.suggestion
                          ? <button className="sy-fix" onClick={() => setRow(r.abbr, { w: r.suggestion!.w, l: r.suggestion!.l, status: 'ok', suggestion: undefined })}>{t('¿{w}-{l}?', { w: r.suggestion.w, l: r.suggestion.l })}</button>
                          : <span className="sy-warn" title={t('No cuadra con el porcentaje: revísalo')}><TriangleAlert size={15} aria-hidden /></span>
                      )}
                    </li>
                  );
                })}
              </ul>
              {(stand.length > standShown.length || open.standings) && (
                <MoreButton open={open.standings} onClick={() => setOpen((o) => ({ ...o, standings: !o.standings }))}>
                  {open.standings ? t('Ver menos') : t('Ver los {n} equipos', { n: stand.length })}
                </MoreButton>
              )}
            </Section>
          )}

          {results.length > 0 && (
            <Section icon={<Ic as={Baseball} />} title={t('Resultados')}
              badge={results.some((r) => r.check) ? { text: t('{n} por revisar', { n: results.filter((r) => r.check).length }), tone: 'warn' } : { text: resultsToSave.length === 1 ? t('1 nuevo') : t('{n} nuevos', { n: resultsToSave.length }), tone: 'ok' }}
              summary={!me ? t('Elige tu equipo para apuntar tus resultados.') : undefined}
              on={use.results} onToggle={(v) => setUse((u) => ({ ...u, results: v }))}>
              <ul className="syncresults">
                {results.map((r, i) => (
                  <li key={r.key} className={r.include ? '' : 'off'}>
                    <input type="checkbox" disabled={!r.game} checked={r.include} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, include: e.target.checked } : x)))} />
                    <span>{r.game ? `${shortDate(r.date)} · ${r.game.away ? '@' : 'vs'} ${r.rival}` : <span className="muted">{t('Sin partido que encaje')} · “{r.raw.trim()}”</span>}</span>
                    {r.check ? (
                      <span className="sy-fixscore" title={t('La G/P de la casilla no cuadra con el marcador leído: revísalo')}>
                        <TriangleAlert size={15} aria-hidden />
                        <input type="number" inputMode="numeric" value={r.mine} aria-label={t('Tus carreras')} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, mine: Number(e.target.value) } : x)))} />
                        -
                        <input type="number" inputMode="numeric" value={r.theirs} aria-label={t('Carreras del rival')} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, theirs: Number(e.target.value) } : x)))} />
                      </span>
                    ) : (
                      <b className={r.mine > r.theirs ? 'w' : 'l'}>{r.mine > r.theirs ? t('G') : t('P')} {r.mine}-{r.theirs}</b>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {bracket && (
            <BracketReview franchise={franchise} read={bracket} fixed={scores} onRead={setBracket} onFix={setScores} all={open.playoffs} onAll={() => setOpen((o) => ({ ...o, playoffs: !o.playoffs }))}
              on={use.playoffs} onToggle={(v) => setUse((u) => ({ ...u, playoffs: v }))} />
          )}

          {rosters.length > 0 && (
            <Section icon={<Users size={16} aria-hidden />} title={t('Plantillas')}
              badge={{ text: t('{n} jugadores', { n: rosterRows }), tone: 'ok' }}
              summary={rosters.map((r) => (r.team === FREE_AGENT ? t('Agentes libres') : r.team && r.team !== me?.name ? r.team : t('Mi equipo'))).join(' · ')}
              on={use.roster} onToggle={(v) => setUse((u) => ({ ...u, roster: v }))}>
              {rosters.map((r, i) => (
                <div key={i} className="sy-roster">
                  <label className="row" style={{ margin: '0.2rem 0 0.2rem' }}>{t('Equipo')}{' '}
                    <TeamSelect teams={rivalTeams(franchise)} value={r.team === me?.name ? '' : r.team} placeholder={t('Mi equipo')} extra={[{ value: FREE_AGENT, label: t('Agentes libres') }]}
                      onChange={(v) => setRosters(rosters.map((x, k) => (k === i ? { ...x, team: v } : x)))} />
                  </label>
                  {r.lineups && (r.lineups.vs || r.lineups.rotation) && (
                    <p className="small-print muted">
                      {r.lineups.rotation ? t('Rotación de abridores: la app la usará para los abridores probables.') : r.lineups.vs === 'RHP' ? t('Orden de bateo contra diestros: la app lo usará en tus partidos contra abridores diestros.') : t('Orden de bateo contra zurdos: la app lo usará en tus partidos contra abridores zurdos.')}
                    </p>
                  )}
                  {open.roster && (
                    <ul className="chiplist">
                      {r.rows.map((x, j) => (
                        <li key={j}>
                          <input type="checkbox" checked={x.include} onChange={(e) => setRosters(rosters.map((y, k) => (k === i ? { ...y, rows: y.rows.map((z, m) => (m === j ? { ...z, include: e.target.checked } : z)) } : y)))} />
                          <span className="ovr">{x.ovr ?? '?'}</span> {x.name} <span className="muted">{[x.pos, x.age ? `${x.age}${t('a')}` : '', x.potential ? `pot ${x.potential}` : '', x.salary !== undefined ? `${x.salary} M$` : '', x.years !== undefined ? t('{n} años', { n: x.years }) : ''].filter(Boolean).join(' · ')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              <MoreButton open={open.roster} onClick={() => setOpen((o) => ({ ...o, roster: !o.roster }))}>
                {open.roster ? t('Ver menos') : t('Revisar jugador a jugador')}
              </MoreButton>
            </Section>
          )}

          {!reading && photos.length > 0 && !stand.length && !results.length && !rosters.length && !bracket && (
            <p className="error">{t('No he reconocido ninguna pantalla. Prueba con una foto más recta y cercana, sin reflejos.')}</p>
          )}
          <p className="small-print muted sy-note">{t('Las fotos se leen en tu dispositivo, gratis, y no se guardan ni se envían. La primera vez se descarga el lector (unos 7 MB).')}</p>
        </div>

        <div className="sy-foot">
          {done ? (
            <>
              <p className="toast-inline">✓ {done}</p>
              <button className="iamon" onClick={onClose}>{t('Cerrar')}</button>
            </>
          ) : (
            <>
              <button className="sy-discard" onClick={onClose}>{t('Descartar')}</button>
              <button className="iamon" disabled={reading || !willApply} onClick={apply}>{reading ? t('Leyendo…') : t('Aplicar todo')}</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The bracket of the photo: first the series to look at; every score and every team can be corrected. */
function BracketReview({ franchise, read, fixed, onRead, onFix, all, onAll, on, onToggle }: {
  franchise: Franchise; read: BracketRead; fixed: FixedScores; onRead: (r: BracketRead) => void; onFix: (f: FixedScores) => void; all: boolean; onAll: () => void; on: boolean; onToggle: (on: boolean) => void;
}) {
  const missing = read.leagues.reduce((n, k) => n + SEEDS - read.seeds[k].filter(Boolean).length, 0);
  const [teams, setTeams] = useState(missing > 0);
  const { bracket, doubtful } = bracketOf(read, fixed);
  const list = allSeries(bracket).filter((s) => s.a && s.b);
  const shown = all ? list : list.filter((s) => doubtful.includes(s.key));
  return (
    <Section icon={<Trophy size={16} aria-hidden />} title={t('Playoffs')} badge={missing ? { text: missing === 1 ? t('Falta 1 equipo') : t('Faltan {n} equipos', { n: missing }), tone: 'warn' } : doubtful.length ? { text: t('{n} por revisar', { n: doubtful.length }), tone: 'warn' } : { text: t('{n} series', { n: list.length }), tone: 'ok' }}
      summary={t('Comprueba los marcadores con tu partida antes de aplicarlos.')} on={on} onToggle={onToggle}>
      <ul className="sy-series">
        {shown.map((s) => {
          const score = (side: 'x' | 'y', id: string) => (
            <select value={s[side]} aria-label={t('Victorias de {team}', { team: nameOf(franchise, id) })} onChange={(e) => {
              const n = Number(e.target.value);
              // Only one of the two can win it.
              const other = Math.min(side === 'x' ? s.y : s.x, n === s.need ? s.need - 1 : s.need);
              onFix(fixScoreOf(fixed, s, side === 'x' ? [n, other] : [other, n]));
            }}>
              {Array.from({ length: s.need + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
            </select>
          );
          return (
            <li key={s.key} className={doubtful.includes(s.key) ? 'check' : ''}>
              <small>{doubtful.includes(s.key) && <TriangleAlert size={13} aria-hidden />}{titleOf(s)}</small>
              <div><Crest franchise={franchise} id={s.a} size={24} /><span>{nameOf(franchise, s.a)}</span>{score('x', s.a!)}<i aria-hidden>-</i>{score('y', s.b!)}<span>{nameOf(franchise, s.b)}</span><Crest franchise={franchise} id={s.b} size={24} /></div>
            </li>
          );
        })}
      </ul>
      <MoreButton open={all} onClick={onAll}>{all ? t('Ver menos') : t('Ver las {n} series', { n: list.length })}</MoreButton>
      <MoreButton open={teams} onClick={() => setTeams(!teams)}>{t('Corregir los puestos')}</MoreButton>
      {teams && LEAGUE_KEYS.map((k) => (
        <div key={k}>
          <p className="sy-sum">{t(leagueName(k))}</p>
          <SeedPicks franchise={franchise} league={k} value={read.seeds[k]} onChange={(v) => onRead({ ...read, seeds: { ...read.seeds, [k]: v } })} />
        </div>
      ))}
    </Section>
  );
}

/** The contract the photo shows on top of the one you had; signing or leaving free agency changes its status. */
function contractOf(x: PhotoRead['roster'][number], old: Player | undefined, team: string | undefined): Player['contract'] {
  const was = old?.contract ?? { salary: 0, yearsLeft: 0, status: 'Firmado' as const };
  const free = team === FREE_AGENT;
  const status = free ? 'Agente libre' : was.status === 'Agente libre' ? 'Firmado' : was.status;
  return { salary: x.salary ?? was.salary, yearsLeft: free ? 0 : x.years ?? was.yearsLeft, status };
}

function Section({ icon, title, badge, summary, on, onToggle, children }: {
  icon: ReactNode; title: string; badge: { text: string; tone: 'ok' | 'warn' }; summary?: string; on: boolean; onToggle: (on: boolean) => void; children: ReactNode;
}) {
  return (
    <section className="sy-sec">
      <div className="sy-sechead">
        <span className="sy-icon">{icon}</span>
        <b>{title}</b>
        <span className={`sy-badge ${badge.tone}`}>{badge.text}</span>
        <label className="sy-apply"><input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />{t('Aplicar')}</label>
      </div>
      {summary && <p className="sy-sum">{summary}</p>}
      <div className={on ? '' : 'sy-offsec'}>{children}</div>
    </section>
  );
}

function MoreButton({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className="sy-more" onClick={onClick}>
      {children}<ChevronDown size={16} className={open ? 'flip' : ''} aria-hidden />
    </button>
  );
}

const KIND_LABEL: Record<Kind, () => string> = {
  standings: () => t('Clasificación'),
  results: () => t('Resultados'),
  calendar: () => t('Calendario'),
  roster: () => t('Plantilla'),
  playoffs: () => t('Playoffs'),
};
