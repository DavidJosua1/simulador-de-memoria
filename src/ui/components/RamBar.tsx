import type { CSSProperties } from 'react';
import type { MemoryKind, TickSnapshot } from '../../engine';
import { num } from '../format';

interface Props {
  snapshot: TickSnapshot;
  osSize: number;
  memoryKind: MemoryKind;
  colors: Map<string, string>;
  activePid: string | null;
  onHoverPid: (pid: string | null) => void;
  onSelectPid: (pid: string) => void;
}

const pct = (k: number, total: number) => `${(k / total) * 100}%`;

/** Bloques muy angostos ocultan su etiqueta interna (queda en el tooltip). */
const tiny = (k: number, total: number) => (k / total < 0.042 ? ' tiny' : '');

/** Barra vertical de RAM: SO arriba y después los bloques en orden de dirección. */
export function RamBar({
  snapshot,
  osSize,
  memoryKind,
  colors,
  activePid,
  onHoverPid,
  onSelectPid,
}: Props) {
  const total = snapshot.total;
  const hasExtFrag = snapshot.externalFrag > 0;
  const show1kGrid = total > 0 && total <= 80;
  const ramBarStyle = (show1kGrid ? { '--unit-h': `${440 / total}px` } : {}) as CSSProperties;

  return (
    <figure className="ram" aria-label="Memoria RAM">
      <div className="ram-head">
        <h2>Memoria RAM, {num(total)}k</h2>
        <p>{show1kGrid ? 'Cada fila es 1k' : `Escala proporcional · ${num(total)}k totales`}</p>
      </div>

      <div
        className={`ram-bar${show1kGrid ? ' with-1k-grid' : ''}${
          hasExtFrag ? ' has-external-frag' : ''
        }`}
        style={ramBarStyle}
      >
        {osSize > 0 && (
          <div className="block os" style={{ height: pct(osSize, total) }} title={`SO: ${osSize}k`}>
            <span className="addr">0k</span>
            <span className="label">Sistema operativo, {num(osSize)}k</span>
          </div>
        )}

        {snapshot.partitions.map((part) => {
          const addr = <span className="addr">{num(part.start)}k</span>;
          if (part.pid === null) {
            const hole = memoryKind === 'dynamic';
            const extClass = hasExtFrag ? ' ext-frag' : '';
            return (
              <div
                key={part.key}
                className={`block ${hole ? 'hole' : 'free'}${extClass}${tiny(part.size, total)}`}
                style={{ height: pct(part.size, total) }}
                title={`${hole ? 'Hueco' : `Partición ${part.id + 1} libre`}: ${part.size}k${
                  hasExtFrag ? ' (fragmentación externa)' : ''
                }`}
              >
                {addr}
                <span className="label">
                  {hasExtFrag ? 'F.E.' : hole ? 'hueco' : 'libre'} {num(part.size)}k
                </span>
              </div>
            );
          }

          const fi = part.size - part.used;
          const isHighlighted = activePid === part.pid;
          const isDimmed = activePid !== null && activePid !== part.pid;

          return (
            <div
              key={part.key}
              className={`block busy${isHighlighted ? ' highlighted' : ''}${
                isDimmed ? ' dimmed' : ''
              }`}
              style={{ height: pct(part.size, total) }}
              title={`${part.pid}: usa ${part.used}k de ${part.size}k${
                fi > 0 ? `, F.I. ${fi}k` : ''
              } (clic para fijar resaltado)`}
              onMouseEnter={() => onHoverPid(part.pid)}
              onMouseLeave={() => onHoverPid(null)}
              onClick={() => part.pid && onSelectPid(part.pid)}
            >
              {addr}
              <div
                className={`used${tiny(part.used, total)}`}
                style={{ height: pct(part.used, part.size), background: colors.get(part.pid) }}
              >
                <span className="label">
                  {part.pid}, {num(part.used)}k
                </span>
              </div>
              {fi > 0 && (
                <div className={`fi${tiny(fi, total)}`} style={{ height: pct(fi, part.size) }}>
                  <span className="label">F.I. {num(fi)}k</span>
                </div>
              )}
            </div>
          );
        })}
        <span className="addr end">{num(total)}k</span>
      </div>

      <figcaption>
        {num(total)}k = SO {num(osSize)}k + libre {num(total - osSize)}k
      </figcaption>
      <ul className="legend">
        <li>
          <i className="l-os" /> SO
        </li>
        {memoryKind === 'static' ? (
          <>
            <li>
              <i className="l-free" /> Partición libre
            </li>
            <li>
              <i className="l-fi" /> F.I.
            </li>
          </>
        ) : (
          <li>
            <i className="l-hole" /> Hueco
          </li>
        )}
        <li>
          <i className="l-fe" /> F.E.
        </li>
      </ul>
    </figure>
  );
}
