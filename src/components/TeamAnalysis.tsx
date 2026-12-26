import { Cross } from 'lucide-react';
import { isInjured } from '../starters';
import { Ic } from './Icon';
import { teamLabel, type Franchise, type Player } from '../types';
import { teamDepth, teamSummary, SLOTS, type PositionDepth } from '../analysis';
import type { Gem } from '../gems';
import { GemBadge } from './Gems';
import { t } from '../i18n';

/** Numbers of a team at a glance. `budget` only exists for yours. */
export function TeamStats({ players, budget }: { players: Player[]; budget?: number }) {
  const s = teamSummary(players);
  return (
    <section className="stats teamstats">
      <Stat label={t('Primer equipo')} value={`${s.mlbCount}/26`} />
      <Stat label={t('Media OVR')} value={s.avgOvr ? s.avgOvr.toFixed(1) : '—'} />
      <Stat label={t('Edad media')} value={s.avgAge ? s.avgAge.toFixed(1) : '—'} />
      {/* Contracts come from a photo or by hand: without them there is nothing to add up */}
      {s.contracts && <>
        <Stat
          label={t('Nómina')}
          value={`${s.payroll.toFixed(1)} M$`}
          sub={budget ? t('de {n} M$', { n: budget }) : undefined}
          warn={!!budget && s.payroll > budget}
        />
        <Stat label={t('Contratos que acaban')} value={String(s.expiring)} />
      </>}
    </section>
  );
}

/** What a team lacks and who plays where. `gemsAt`: hidden gems who would start at a weak spot. */
export function TeamPositions({ franchise, depth, gemsAt, onSelect }: { franchise: Franchise; depth: PositionDepth[]; gemsAt: (d: PositionDepth) => Gem[]; onSelect: (p: Player) => void }) {
  const needs = depth.filter((d) => d.flags.length);
  return (
    <>
      <h2>{t('Puntos a reforzar')}</h2>
      {needs.length === 0 ? <p className="muted">{t('No veo huecos claros con los datos actuales.')}</p> : (
        <ul className="needs">
          {needs.map((d) => (
            <li key={d.position}><span className="pos">{d.position}</span> {d.flags.join(' · ')}
              {gemsAt(d).map((g) => (
                <button key={g.player.id} className="needgem" onClick={() => onSelect(g.player)}>
                  <GemBadge /> <b>{g.player.name}</b> <small>{g.player.overall} · {t('rinde como {n}', { n: g.merit })} · {teamLabel(g.player)}</small>
                </button>
              ))}
            </li>
          ))}
        </ul>
      )}

      <h2>{t('Profundidad por posición')}</h2>
      <div className="depth">
        {depth.map((d) => (
          <div key={d.position} className={`card depthcard ${d.flags.length ? 'flagged' : ''}`}>
            <div className="depthhead">
              <span className="pos">{d.position}</span>
              <span className="muted">{d.starterAvg !== null ? `${t('media')} ${d.starterAvg.toFixed(0)}` : t('vacío')} · {t('{n} plaza(s)', { n: SLOTS[d.position] })}</span>
            </div>
            <ol>
              {d.players.slice(0, SLOTS[d.position] + 2).map((p) => (
                <li key={p.id} className={d.starters.includes(p) ? '' : 'bench'} onClick={() => onSelect(p)}>
                  <span className="ovr">{p.overall || '—'}</span> {p.name}{isInjured(franchise, p.id) && <Ic as={Cross} className="stt-x" aria-hidden={false} aria-label={t('Lesionado')} />}
                  <span className="muted"> · {p.age}{t('a')}{p.level !== 'MLB' ? ` · ${p.level}` : ''}{p.primaryPosition !== d.position ? ` · (${p.primaryPosition})` : ''}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </>
  );
}

export const weakSpots = (players: Player[]) => teamDepth(players).filter((d) => d.flags.length).length;

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`stat ${warn ? 'warn' : ''}`}>
      <span className="value">{value}</span>
      <span className="label">{label}{sub ? ` ${sub}` : ''}</span>
    </div>
  );
}
