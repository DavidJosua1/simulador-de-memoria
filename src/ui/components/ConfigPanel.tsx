import type { FitStrategy, MemoryKind, SchedulerKind } from '../../engine';
import type { FormState } from '../model';
import { num } from '../format';

interface Props {
  form: FormState;
  onChange: (patch: Partial<FormState>) => void;
}

const SCHEDULERS: [SchedulerKind, string][] = [
  ['FCFS', 'FCFS'],
  ['SJF', 'SJF'],
  ['SRTF', 'SRTF'],
  ['RR', 'RR'],
];
const MEMORIES: [MemoryKind, string][] = [
  ['static', 'Estática'],
  ['dynamic', 'Dinámica'],
];
const FITS: [FitStrategy, string][] = [
  ['first', 'Primer ajuste'],
  ['best', 'Mejor ajuste'],
  ['worst', 'Peor ajuste'],
];

function Segmented<T extends string>(props: {
  name: string;
  label: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="segmented">
      <legend>{props.label}</legend>
      {props.options.map(([v, text]) => (
        <label key={v} className={v === props.value ? 'on' : ''}>
          <input
            type="radio"
            name={props.name}
            value={v}
            checked={v === props.value}
            onChange={() => props.onChange(v)}
          />
          {text}
        </label>
      ))}
    </fieldset>
  );
}

export function ConfigPanel({ form, onChange }: Props) {
  const partSum = form.partitions.reduce((s, p) => s + (Number(p.replace(',', '.')) || 0), 0);
  const free = Number(form.freeMemory.replace(',', '.'));
  const setPart = (i: number, v: string) =>
    onChange({ partitions: form.partitions.map((p, j) => (j === i ? v : p)) });

  return (
    <section className="band-panel config" aria-labelledby="config-title">
      <h2 id="config-title">Configuración</h2>
      <Segmented
        name="scheduler"
        label="Planificador"
        options={SCHEDULERS}
        value={form.scheduler}
        onChange={(scheduler) => onChange({ scheduler })}
      />
      {form.scheduler === 'RR' && (
        <div className="fields" style={{ marginBottom: 14 }}>
          <label>
            Quantum (s)
            <input
              type="number"
              min={0.1}
              step={0.1}
              value={form.quantum}
              onChange={(e) => onChange({ quantum: e.target.value })}
            />
          </label>
        </div>
      )}
      <Segmented
        name="memory"
        label="Memoria"
        options={MEMORIES}
        value={form.memory}
        onChange={(memory) => onChange({ memory })}
      />
      <Segmented
        name="fit"
        label="Ajuste"
        options={FITS}
        value={form.fit}
        onChange={(fit) => onChange({ fit })}
      />

      <div className="fields">
        <label>
          Núcleos
          <input
            type="number"
            min={1}
            step={1}
            value={form.cores}
            onChange={(e) => onChange({ cores: e.target.value })}
          />
        </label>
        <label>
          SO (k)
          <input
            type="number"
            min={0}
            step={1}
            value={form.osSize}
            onChange={(e) => onChange({ osSize: e.target.value })}
          />
        </label>
        <label>
          Memoria libre (k)
          <input
            type="number"
            min={1}
            step={1}
            value={form.freeMemory}
            onChange={(e) => onChange({ freeMemory: e.target.value })}
          />
        </label>
      </div>

      {form.memory === 'static' && (
        <div className="partitions">
          <div className="partitions-head">
            <span>Particiones (k)</span>
            <span className={partSum === free ? 'sum ok' : 'sum bad'}>
              suman {num(partSum)}k de {form.freeMemory || '?'}k
            </span>
          </div>
          <ol>
            {form.partitions.map((p, i) => (
              <li key={i}>
                <input
                  type="number"
                  min={1}
                  step={1}
                  aria-label={`Partición ${i + 1}`}
                  value={p}
                  onChange={(e) => setPart(i, e.target.value)}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Quitar partición ${i + 1}`}
                  disabled={form.partitions.length <= 1}
                  onClick={() => onChange({ partitions: form.partitions.filter((_, j) => j !== i) })}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="link-btn"
            onClick={() => onChange({ partitions: [...form.partitions, ''] })}
          >
            + Partición
          </button>
        </div>
      )}
    </section>
  );
}
