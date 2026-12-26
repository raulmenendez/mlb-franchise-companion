import { Cross, HeartPulse, PenLine, Repeat } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { playsPosition } from '../analysis';
import { NINE, clearInjury, isInjured, rosterNine, rotationOf, setInRotation, setInjury, setStarter } from '../starters';
import { isPitcher, type Franchise, type Player } from '../types';
import { Ic } from './Icon';
import Overlay, { CloseButton } from './Overlay';
import { t } from '../i18n';

/**
 * What you can do with a player of a roster, as in the basketball app: note an injury and who starts
 * in his place, or change who starts. Game Day uses it.
 */
export default function StarterSheet({ franchise: f, player: p, onChange, onEdit, onClose }: {
  franchise: Franchise; player: Player; onChange: (f: Franchise) => void; onEdit: () => void; onClose: () => void;
}) {
  const [step, setStep] = useState<'menu' | 'sub' | 'rotation'>('menu');
  const { team } = p;
  const { nine, covers } = rosterNine(f, team);
  const { list: rotation, covers: spCovers } = rotationOf(f, team);
  const out = isInjured(f, p.id);
  const pos = NINE.find((x) => nine[x]?.id === p.id);
  const turn = rotation.findIndex((x) => x.id === p.id);
  // An injured starter keeps his spot in the usual line-up, for when he is back.
  const outAt = NINE.find((x) => covers[x]?.id === p.id);
  const outSp = [...spCovers].find(([, x]) => x.id === p.id);
  const starts = !!pos || turn >= 0;
  const save = (next: Franchise) => { onChange(next); onClose(); };
  const pitcher = isPitcher(p.primaryPosition);

  let title = p.name;
  let body: ReactNode;
  if (step === 'sub') {
    const asPitcher = turn >= 0 || !!outSp;
    const spot = asPitcher ? 'SP' : pos ?? outAt!;
    const busy = new Set([...NINE.map((x) => nine[x]?.id), ...rotation.map((x) => x.id)]);
    const covering = new Set([...NINE.flatMap((x) => (covers[x] && nine[x] ? [nine[x]!.id] : [])), ...spCovers.keys()]);
    // Whoever covers for him now can stay; a starter who plays there can move over, but not one covering for somebody else.
    const own = asPitcher ? outSp?.[0] : outAt && nine[outAt]?.id;
    const fits = (x: Player) => playsPosition(x, spot);
    const options = f.players
      .filter((x) => x.team === team && x.id !== p.id && !isInjured(f, x.id) && (x.id === own || !busy.has(x.id) || (!asPitcher && fits(x) && spot !== 'DH' && !covering.has(x.id))) && (asPitcher ? isPitcher(x.primaryPosition) || fits(x) : !isPitcher(x.primaryPosition) || fits(x)))
      .sort((a, b) => Number(b.level === 'MLB') - Number(a.level === 'MLB') || Number(fits(b)) - Number(fits(a)) || b.overall - a.overall);
    title = t('¿Quién juega en su lugar?');
    body = (
      <>
        <p className="stt-out"><Ic as={Cross} />{t('{name} lesionado', { name: p.name })} · {spot}</p>
        <button className="pk-reset" onClick={() => save(setInjury(f, p.id))}>{t('Que lo elija la app')}</button>
        <Options list={options} spotOf={(x) => NINE.find((y) => x.id !== own && nine[y]?.id === x.id)} selected={f.injured?.[p.id]?.sub} onPick={(id) => save(setInjury(f, p.id, id))} />
      </>
    );
  } else if (step === 'rotation') {
    const usual = rotationOf(f, team, false).list;
    title = t('¿De quién toma el turno?');
    body = (
      <>
        <p className="muted">{usual.some((x) => x.id === p.id) ? t('{name} cambia su turno con el que elijas.', { name: p.name }) : t('{name} entra en la rotación y el que elijas sale de ella.', { name: p.name })}</p>
        <ul className="pk-list">
          {usual.map((x, i) => x.id !== p.id && (
            <li key={x.id}><button onClick={() => save(setInRotation(f, team, p.id, x.id))}><b>{i + 1}</b><span>{x.name}</span><i>{x.overall || '—'}</i></button></li>
          ))}
        </ul>
      </>
    );
  } else {
    const fits = NINE.filter((x) => playsPosition(p, x));
    const spots = [...fits, ...(pitcher ? [] : NINE.filter((x) => !fits.includes(x)))];
    body = (
      <>
        <p className="muted stt-info">{[p.primaryPosition, ...p.secondaryPositions].join('/')} · {p.overall || '—'} OVR</p>
        <ul className="stt-menu">
          <li>
            {out
              ? <button className="ok" onClick={() => save(clearInjury(f, p.id))}><HeartPulse size={18} aria-hidden />{t('Ya está recuperado')}</button>
              : <button className="bad" onClick={() => (starts ? setStep('sub') : save(setInjury(f, p.id)))}><Cross size={18} aria-hidden />{t('Marcar como lesionado')}</button>}
          </li>
          {(outAt || outSp) && <li><button onClick={() => setStep('sub')}><Repeat size={18} aria-hidden />{t('Cambiar quién juega en su lugar')}</button></li>}
          {pitcher && !out && rotation.length > 0 && <li><button onClick={() => setStep('rotation')}><Repeat size={18} aria-hidden />{turn >= 0 ? t('Cambiar su turno en la rotación') : t('Poner en la rotación')}</button></li>}
          <li><button onClick={onEdit}><PenLine size={18} aria-hidden />{t('Editar jugador')}</button></li>
        </ul>
        {!out && spots.length > 0 && (
          <fieldset className="stt-spots">
            <legend>{pos ? t('Titular en {pos}. Ponerlo en:', { pos }) : t('Ponerlo de titular en:')}</legend>
            <div className="chips">
              {spots.map((x) => (
                <button type="button" key={x} className={`chip ${x === pos ? 'on' : ''} ${fits.includes(x) ? '' : 'far'}`} aria-pressed={x === pos} disabled={x === pos}
                  onClick={() => save(setStarter(f, team, x, p.id))}>
                  {x}<small>{x === pos ? t('ahora') : nine[x] ? surname(nine[x]!.name) : '—'}</small>
                </button>
              ))}
            </div>
            <p className="small-print muted">{t('Bajo cada posición, quién juega ahora. Para sentar a un titular, pon a otro en su posición.')}</p>
          </fieldset>
        )}
      </>
    );
  }
  return createPortal(
    <Overlay className="sheet pickersheet" label={title} onClose={onClose}>
      <div className="mn-head"><h2>{title}</h2><CloseButton onClick={onClose} /></div>
      {body}
    </Overlay>,
    document.body,
  );
}

const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;

function Options({ list, spotOf, selected, onPick }: { list: Player[]; /** Where he already starts */ spotOf: (p: Player) => string | undefined; selected?: string; onPick: (id: string) => void }) {
  if (!list.length) return <p className="muted">{t('No queda nadie sano en el banquillo.')}</p>;
  return (
    <ul className="pk-list">
      {list.map((x) => (
        <li key={x.id}>
          <button className={x.id === selected ? 'on' : ''} aria-pressed={x.id === selected} onClick={() => onPick(x.id)}>
            <b>{x.overall || '—'}</b><span>{x.name}{(x.level !== 'MLB' || spotOf(x)) && <small>{spotOf(x) ? t('Ahora juega de {pos}', { pos: spotOf(x)! }) : x.level}</small>}</span><i>{[x.primaryPosition, ...x.secondaryPositions].join('/')}</i>
          </button>
        </li>
      ))}
    </ul>
  );
}
