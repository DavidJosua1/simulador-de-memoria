import type { SimResult } from '../../engine';
import { resultsToCsv } from '../csv';
import { downloadText } from '../files';
import { num, secs } from '../format';

interface Props {
  result: SimResult;
  colors: Map<string, string>;
  activePid: string | null;
  onHoverPid: (pid: string | null) => void;
  onSelectPid: (pid: string) => void;
}

export function Results({ result, colors, activePid, onHoverPid, onSelectPid }: Props) {
  const summary = [
    { key: 'turnaround', label: 'Retorno medio', value: secs(result.avgTurnaround) },
    { key: 'waiting', label: 'Espera media', value: secs(result.avgWaiting) },
    { key: 'switches', label: 'Cambios de contexto', value: String(result.contextSwitches) },
    { key: 'preemptions', label: 'Expulsiones', value: String(result.preemptions) },
  ];

  return (
    <section className="surface-card top-rule" aria-labelledby="results-title">
      <div className="results-header">
        <h2 id="results-title">Resultados finales</h2>
        <button
          type="button"
          onClick={() =>
            downloadText('resultados.csv', resultsToCsv(result), 'text/csv;charset=utf-8')
          }
        >
          Exportar CSV
        </button>
      </div>

      <dl className="kpi-strip results-kpi">
        {summary.map((s) => (
          <div key={s.key} className="kpi-cell" data-stat={s.key}>
            <dt>{s.label}</dt>
            <dd>
              <span className="kpi-big">{s.value}</span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="table-scroll">
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Proceso</th>
              <th scope="col">Memoria</th>
              <th scope="col">Llegada</th>
              <th scope="col">Duración</th>
              <th scope="col">Entra a RAM</th>
              <th scope="col">1.ª CPU</th>
              <th scope="col">Fin</th>
              <th scope="col">Retorno</th>
              <th scope="col">Espera</th>
            </tr>
          </thead>
          <tbody>
            {result.processes.map((p) => (
              <tr
                key={p.id}
                className={activePid === p.id ? 'row-highlighted' : undefined}
                onMouseEnter={() => onHoverPid(p.id)}
                onMouseLeave={() => onHoverPid(null)}
                onClick={() => onSelectPid(p.id)}
                style={{ cursor: 'pointer' }}
              >
                <th scope="row">
                  <span className="swatch" style={{ background: colors.get(p.id) }} />
                  {p.id}
                </th>
                <td>{num(p.memory)}k</td>
                <td>{secs(p.arrival, 1)}</td>
                <td>{secs(p.burst, 1)}</td>
                <td>{secs(p.admitted, 1)}</td>
                <td>{secs(p.start, 1)}</td>
                <td>{secs(p.finish, 1)}</td>
                <td>{secs(p.turnaround, 1)}</td>
                <td>{secs(p.waiting, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
