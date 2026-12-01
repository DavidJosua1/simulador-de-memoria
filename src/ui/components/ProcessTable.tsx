import { colorAt } from '../colors';
import { newRow, pidAt } from '../model';
import type { ProcessRow } from '../model';

interface Props {
  rows: ProcessRow[];
  onChange: (rows: ProcessRow[]) => void;
  activePid?: string | null;
}

const FIELDS: { key: 'memory' | 'duration' | 'arrival'; label: string; step: number }[] = [
  { key: 'memory', label: 'Memoria (k)', step: 1 },
  { key: 'duration', label: 'Duración (s)', step: 0.1 },
  { key: 'arrival', label: 'Llegada (s)', step: 0.1 },
];

export function ProcessTable({ rows, onChange, activePid = null }: Props) {
  const update = (uid: number, patch: Partial<ProcessRow>) =>
    onChange(rows.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));

  return (
    <section className="band-panel processes" aria-labelledby="procs-title">
      <h2 id="procs-title">Procesos</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Id</th>
            {FIELDS.map((f) => (
              <th scope="col" key={f.key}>
                {f.label}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Quitar</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const pid = pidAt(i);
            return (
              <tr key={row.uid} className={activePid === pid ? 'row-highlighted' : undefined}>
                <th scope="row">
                  <span className="swatch" style={{ background: colorAt(row.color) }} />
                  {pid}
                </th>
                {FIELDS.map((f) => (
                  <td key={f.key}>
                    <input
                      type="number"
                      min={0}
                      step={f.step}
                      aria-label={`${pid} ${f.label}`}
                      value={row[f.key]}
                      onChange={(e) => update(row.uid, { [f.key]: e.target.value })}
                    />
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Quitar ${pid}`}
                    onClick={() => onChange(rows.filter((r) => r.uid !== row.uid))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" className="link-btn" onClick={() => onChange([...rows, newRow(rows)])}>
        + Proceso
      </button>
    </section>
  );
}
