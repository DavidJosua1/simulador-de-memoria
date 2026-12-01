import type { CSSProperties, MouseEvent } from 'react';
import type { GanttSegment } from '../gantt';
import { secs } from '../format';

interface Props {
  rows: GanttSegment[][];
  endTick: number;
  tick: number;
  colors: Map<string, string>;
  onSeek: (t: number) => void;
  activePid: string | null;
  onHoverPid: (pid: string | null) => void;
  onSelectPid: (pid: string) => void;
  schedulerInfo?: string;
}

/** Cada cuántos ticks se rotula el eje para que no se amontone. */
function axisStep(span: number): number {
  for (const s of [1, 2, 5, 10, 20, 50, 100, 200, 500]) if (span / s <= 12) return s;
  return 1000;
}

export function Gantt({
  rows,
  endTick,
  tick,
  colors,
  onSeek,
  activePid,
  onHoverPid,
  onSelectPid,
  schedulerInfo,
}: Props) {
  const span = Math.max(endTick, 1);
  const left = (t: number) => `${(t / span) * 100}%`;
  const step = axisStep(span);
  const marks: number[] = [];
  for (let t = 0; t <= endTick; t += step) marks.push(t);

  const trackStyle = { '--tick-w': span <= 80 ? `${100 / span}%` : '100%' } as CSSProperties;

  const seekFromClick = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(((e.clientX - r.left) / r.width) * span);
  };

  return (
    <figure className="gantt" aria-label="Planificación de CPU">
      <div className="section-heading">
        <h2>Planificación de CPU</h2>
        {schedulerInfo && <span className="section-sub mono">{schedulerInfo}</span>}
      </div>
      <hr className="section-divider" />

      <div className="gantt-grid">
        {rows.map((row, core) => (
          <div className="gantt-row" key={core}>
            <span className="core-label">Núcleo {core + 1}</span>
            <div className="track" style={trackStyle} onClick={seekFromClick}>
              {row.map((s) => {
                const segColor = colors.get(s.pid) ?? '#4e79a7';
                const isCurrent = tick >= s.from && tick < s.to;
                const isFuture = tick < s.from;
                const isHighlighted = activePid === s.pid;
                const isDimmed = activePid !== null && activePid !== s.pid;

                return (
                  <div
                    key={`${s.pid}-${s.from}`}
                    className={`seg${isCurrent ? ' current' : isFuture ? ' future' : ''}${
                      isHighlighted ? ' highlighted' : ''
                    }${isDimmed ? ' dimmed' : ''}`}
                    style={
                      {
                        left: left(s.from),
                        width: left(s.to - s.from),
                        background: segColor,
                        '--seg-color': segColor,
                      } as CSSProperties
                    }
                    title={`${s.pid}: ${secs(s.from, 1)} → ${secs(s.to, 1)} (${s.to - s.from} ticks)`}
                    onMouseEnter={() => onHoverPid(s.pid)}
                    onMouseLeave={() => onHoverPid(null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPid(s.pid);
                      onSeek(s.from);
                    }}
                  >
                    <span>{s.pid}</span>
                  </div>
                );
              })}

              <div className="marker" style={{ left: left(tick) }} aria-hidden="true">
                {core === 0 && <span className="marker-badge">t = {tick}</span>}
              </div>
            </div>
          </div>
        ))}

        <div className="gantt-row axis">
          <span className="core-label">tick</span>
          <div className="track">
            {marks.map((t) => (
              <span key={t} className="mark" style={{ left: left(t) }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
