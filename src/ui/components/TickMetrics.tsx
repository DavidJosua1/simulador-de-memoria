import type { TickSnapshot } from '../../engine';
import { num } from '../format';

interface ListProps {
  pids: (string | null)[];
  colors: Map<string, string>;
  activePid: string | null;
  onHoverPid: (pid: string | null) => void;
  onSelectPid: (pid: string) => void;
}

function PidBadges({ pids, colors, activePid, onHoverPid, onSelectPid }: ListProps) {
  if (pids.length === 0) return <span className="muted">—</span>;
  return (
    <span className="pid-list">
      {pids.map((pid, i) =>
        pid === null ? (
          <span key={`idle-${i}`} className="proc-badge idle">
            ocioso
          </span>
        ) : (
          <button
            type="button"
            key={`${pid}-${i}`}
            className={`proc-badge${activePid === pid ? ' highlighted' : ''}${
              activePid !== null && activePid !== pid ? ' dimmed' : ''
            }`}
            style={{ background: colors.get(pid) }}
            onMouseEnter={() => onHoverPid(pid)}
            onMouseLeave={() => onHoverPid(null)}
            onClick={() => onSelectPid(pid)}
            title={`Resaltar ${pid} en toda la vista`}
          >
            {pid}
          </button>
        ),
      )}
    </span>
  );
}

interface Props {
  s: TickSnapshot;
  colors: Map<string, string>;
  activePid: string | null;
  onHoverPid: (pid: string | null) => void;
  onSelectPid: (pid: string) => void;
}

export function TickMetrics({ s, colors, activePid, onHoverPid, onSelectPid }: Props) {
  const stats = [
    {
      key: 'occupied',
      label: 'Ocupado',
      k: num(s.occupied),
      pct: s.occupiedPct,
      color: 'var(--accent)',
      alert: false,
    },
    {
      key: 'free',
      label: 'Libre',
      k: num(s.free),
      pct: s.freePct,
      color: 'var(--ok)',
      alert: false,
    },
    {
      key: 'fi',
      label: 'Frag. interna',
      k: num(s.internalFrag),
      pct: s.internalPct,
      color: 'var(--fi-accent)',
      alert: false,
    },
    {
      key: 'fe',
      label: 'Frag. externa',
      k: num(s.externalFrag),
      pct: s.externalPct,
      color: 'var(--playhead)',
      alert: s.externalFrag > 0,
    },
  ];

  return (
    <section aria-labelledby="tick-title" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="section-heading">
        <h2 id="tick-title">Instante t = {s.tick}</h2>
        {activePid && (
          <button
            type="button"
            className="utility-btn"
            onClick={() => onSelectPid(activePid)}
            style={{ fontSize: 11.5 }}
          >
            Resaltado: {activePid} ×
          </button>
        )}
      </div>

      <dl className="kpi-strip">
        {stats.map((st) => (
          <div
            key={st.key}
            className={`kpi-cell${st.alert ? ' is-alert' : ''}`}
            data-stat={st.key}
          >
            <dt>{st.label}</dt>
            <dd>
              <span className="kpi-big">
                {st.k}
                <span className="unit">k</span>
              </span>
              <span className="kpi-sub">{num(st.pct)} %</span>
            </dd>
            <div className="kpi-meter" aria-hidden="true">
              <div
                className="kpi-meter-fill"
                style={{ width: `${Math.min(100, Math.max(0, st.pct))}%`, background: st.color }}
              />
            </div>
          </div>
        ))}
      </dl>

      <dl className="queues-strip">
        <div>
          <dt>En CPU</dt>
          <dd>
            <PidBadges
              pids={s.running}
              colors={colors}
              activePid={activePid}
              onHoverPid={onHoverPid}
              onSelectPid={onSelectPid}
            />
          </dd>
        </div>
        <div>
          <dt>Listos</dt>
          <dd>
            <PidBadges
              pids={s.ready}
              colors={colors}
              activePid={activePid}
              onHoverPid={onHoverPid}
              onSelectPid={onSelectPid}
            />
          </dd>
        </div>
        <div>
          <dt>Cola de memoria</dt>
          <dd>
            <PidBadges
              pids={s.memoryQueue}
              colors={colors}
              activePid={activePid}
              onHoverPid={onHoverPid}
              onSelectPid={onSelectPid}
            />
          </dd>
        </div>
      </dl>
    </section>
  );
}
