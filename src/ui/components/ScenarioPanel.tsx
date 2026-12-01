import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import { parseProcessCsv } from '../csv';
import { formatErrors } from '../fileError';
import { downloadText, randomSeed, readText } from '../files';
import { rowsFromValues } from '../model';
import type { FormState, ProcessRow } from '../model';
import { generateProcesses, MAX_COUNT, memoryLimit, parseGenForm } from '../random';
import type { GenForm } from '../random';
import { formToScenario, parseScenario } from '../scenario';
import type { LoadedScenario } from '../scenario';

/** Último escenario cargado (ejemplo o archivo), para mostrar su descripción. */
export interface Loaded extends LoadedScenario {
  /** Id del ejemplo; null si vino de un archivo. */
  id: string | null;
}

/** Error de una acción del panel, para el ErrorBox. */
export interface PanelError {
  title: string;
  lines: string[];
}

interface Props {
  form: FormState;
  gen: GenForm;
  loaded: Loaded | null;
  onGen: (patch: Partial<GenForm>) => void;
  onProcesses: (rows: ProcessRow[]) => void;
  onScenario: (s: Loaded) => void;
  /** null = la última acción salió bien. */
  onError: (e: PanelError | null) => void;
}

const RANGES: { label: string; min: keyof GenForm; max: keyof GenForm; step: number }[] = [
  { label: 'Memoria (k)', min: 'memMin', max: 'memMax', step: 1 },
  { label: 'Duración (s)', min: 'durMin', max: 'durMax', step: 0.1 },
  { label: 'Llegada (s)', min: 'arrMin', max: 'arrMax', step: 0.1 },
];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ScenarioPanel(props: Props) {
  const { form, gen, loaded, onGen, onProcesses, onScenario, onError } = props;
  const csvInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);

  let limitText: string;
  try {
    const l = memoryLimit(form);
    limitText = `Memoria por proceso: hasta ${l.k}k (${l.source}).`;
  } catch (e) {
    limitText = message(e);
  }

  const generate = () => {
    try {
      const values = generateProcesses(parseGenForm(gen), memoryLimit(form).k);
      onProcesses(rowsFromValues(values));
      onError(null);
    } catch (e) {
      onError({ title: 'No se pudo generar:', lines: [message(e)] });
    }
  };

  /** Lee el archivo elegido y vacía el input, para poder elegir otra vez el mismo. */
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    return file && { name: file.name, text: await readText(file) };
  };

  const importCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = await pick(e);
    if (!file) return;
    const r = parseProcessCsv(file.text);
    if (r.ok) {
      onProcesses(rowsFromValues(r.value));
      onError(null);
    } else {
      onError({ title: `No se pudo importar ${file.name}:`, lines: formatErrors(r.errors) });
    }
  };

  const openScenario = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = await pick(e);
    if (!file) return;
    const r = parseScenario(file.text);
    if (r.ok) {
      onScenario({ ...r.value, id: null });
      onError(null);
    } else {
      onError({ title: `No se pudo abrir ${file.name}:`, lines: formatErrors(r.errors) });
    }
  };

  const saveScenario = () => {
    try {
      downloadText('escenario.json', formToScenario(form, gen), 'application/json');
      onError(null);
    } catch (e) {
      onError({ title: 'No se pudo guardar:', lines: [message(e)] });
    }
  };

  const modified = loaded !== null && loaded.form !== form;

  return (
    <section className="band-panel scenario" aria-labelledby="scenario-title">
      <h2 id="scenario-title">Escenarios</h2>

      {loaded && (
        <div className="panel-section">
          <strong className="subhead" style={{ marginBottom: 4 }}>
            {loaded.title ?? 'Escenario personalizado'}
          </strong>
          {loaded.description && (
            <p className="hint muted" style={{ marginTop: 0 }}>
              {modified && <em>Modificado desde «{loaded.title ?? 'el escenario'}». </em>}
              {loaded.description}
            </p>
          )}
        </div>
      )}

      <div className="panel-section" role="group" aria-labelledby="gen-title">
        <h3 id="gen-title" className="subhead">
          Procesos aleatorios
        </h3>
        <div className="fields gen-fields">
          <label>
            Semilla
            <span className="seed">
              <input
                type="number"
                min={0}
                step={1}
                value={gen.seed}
                onChange={(e) => onGen({ seed: e.target.value })}
              />
              <button
                type="button"
                title="Nueva semilla"
                aria-label="Nueva semilla"
                onClick={() => onGen({ seed: String(randomSeed()) })}
              >
                🎲
              </button>
            </span>
          </label>
          <label>
            Cantidad
            <input
              type="number"
              min={1}
              max={MAX_COUNT}
              step={1}
              value={gen.count}
              onChange={(e) => onGen({ count: e.target.value })}
            />
          </label>
        </div>
        <div className="ranges">
          <span />
          <span className="ranges-head">mín.</span>
          <span />
          <span className="ranges-head">máx.</span>
          {RANGES.map((r) => (
            <RangeRow key={r.label} {...r} gen={gen} onGen={onGen} />
          ))}
        </div>
        <p className="hint muted">{limitText}</p>
        <div className="actions">
          <button type="button" className="primary" onClick={generate}>
            Generar
          </button>
          <span className="hint muted">Reemplaza los procesos, ordenados por llegada.</span>
        </div>
      </div>

      <div className="panel-section" role="group" aria-labelledby="files-title">
        <h3 id="files-title" className="subhead">
          Archivos
        </h3>
        <div className="actions">
          <button type="button" onClick={() => csvInput.current?.click()}>
            Importar CSV
          </button>
          <button type="button" onClick={() => jsonInput.current?.click()}>
            Abrir escenario
          </button>
          <button type="button" onClick={saveScenario}>
            Guardar escenario
          </button>
        </div>
        <p className="hint muted">
          CSV con columnas memoria_k, duracion_s y llegada_s, con o sin cabecera, separadas
          por «;» o «,».
        </p>
        <input
          ref={csvInput}
          type="file"
          accept=".csv,text/csv,text/plain"
          hidden
          onChange={importCsv}
        />
        <input
          ref={jsonInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={openScenario}
        />
      </div>
    </section>
  );
}

function RangeRow(props: {
  label: string;
  min: keyof GenForm;
  max: keyof GenForm;
  step: number;
  gen: GenForm;
  onGen: (patch: Partial<GenForm>) => void;
}) {
  const { label, min, max, step, gen, onGen } = props;
  return (
    <>
      <span className="ranges-label">{label}</span>
      <input
        type="number"
        min={0}
        step={step}
        aria-label={`${label}: mínimo`}
        value={gen[min]}
        onChange={(e) => onGen({ [min]: e.target.value })}
      />
      <span className="dash" aria-hidden="true">
        –
      </span>
      <input
        type="number"
        min={0}
        step={step}
        aria-label={`${label}: máximo`}
        value={gen[max]}
        onChange={(e) => onGen({ [max]: e.target.value })}
      />
    </>
  );
}
