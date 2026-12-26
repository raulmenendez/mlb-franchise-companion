import { Ic } from './Icon';
import { Camera, Images } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { isMine, isRetired, type Franchise, type Player, type Position } from '../types';
import { DEFAULT_PREP, loadImage, recognizeTable } from '../ocr';
import { readRoster } from '../rosterOcr';
import { closestPlayer } from '../players';
import { newId } from '../storage';
import { isTouch } from './SyncPhotos';
import { t } from '../i18n';

interface Row { side: 'give' | 'get' | 'skip'; player: Player; known: boolean; raw: string }

/** Reads a trade offer screen: names that match your roster go to "Das", the rest to "Recibes". */
export default function TradeFromPhoto({ franchise, onRead }: { franchise: Franchise; onRead: (giveIds: string[], get: Player[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const touch = isTouch();

  const read = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError(''); setRows([]);
    try {
      const img = await loadImage(file);
      const [a, b] = await recognizeTable(img, DEFAULT_PREP, setProgress);
      const mine = franchise.players.filter(isMine);
      const others = franchise.players.filter((p) => !isMine(p) && !isRetired(p));
      const parsed = readRoster([a.text, b.text]).rows.filter((r) => r.name.length >= 3);
      setRows(parsed.map((r) => {
        const m = closestPlayer(r.name, mine);
        if (m) return { side: 'give', player: m, known: true, raw: r.raw };
        const o = closestPlayer(r.name, others);
        if (o) return { side: 'get', player: o, known: true, raw: r.raw };
        const p: Player = {
          id: newId(), name: r.name, primaryPosition: (r.pos || 'DH') as Position, secondaryPositions: [], age: r.age ?? 27,
          overall: r.ovr ?? 70, potential: r.potential, bats: r.bats ?? 'R', throws: r.throws ?? 'R', level: 'MLB', ratings: {},
          contract: { salary: r.salary ?? 0, yearsLeft: r.years ?? 1, status: 'Firmado' }, team: t('Otro equipo'),
        };
        return { side: 'get', player: p, known: false, raw: r.raw };
      }));
      if (!parsed.length) setError(t('No he reconocido jugadores en la foto. Prueba con una foto más recta y cercana a la tabla.'));
    } catch {
      setError(t('El lector de texto ha fallado con esta imagen.'));
    } finally { setBusy(false); }
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void read(file);
  };

  const apply = () => {
    onRead(rows.filter((r) => r.side === 'give').map((r) => r.player.id), rows.filter((r) => r.side === 'get').map((r) => r.player));
    setRows([]);
  };

  return (
    <section className="card">
      <div className="row" style={{ margin: 0 }}>
        <input ref={input} type="file" accept="image/*" hidden onChange={onFile} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <button type="button" disabled={busy} onClick={() => (touch ? camera : input).current?.click()}>
          {busy ? `${t('Leyendo…')} ${Math.round(progress * 100)}%` : <><Ic as={Camera} />{t('Leer oferta desde foto')}</>}
        </button>
        {touch && !busy && <button type="button" onClick={() => input.current?.click()}><Ic as={Images} />{t('Galería')}</button>}
        <span className="muted">{t('Haz una foto a la pantalla de la oferta de traspaso.')}</span>
      </div>
      {error && <p className="error">{error}</p>}
      {rows.length > 0 && (
        <>
          <ul className="chiplist">
            {rows.map((r, i) => (
              <li key={i}>
                <select value={r.side} style={{ width: 'auto' }} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, side: e.target.value as Row['side'] } : x)))}>
                  <option value="give">{t('Das')}</option><option value="get">{t('Recibes')}</option><option value="skip">{t('Ignorar')}</option>
                </select>
                <span className="ovr">{r.player.overall}</span> {r.player.name}
                <span className="muted">{r.player.primaryPosition}{r.known ? '' : ` · ${t('nuevo, revisa sus datos')}`}</span>
              </li>
            ))}
          </ul>
          <button className="primary" onClick={apply}>{t('Añadir al traspaso')}</button>
        </>
      )}
    </section>
  );
}
