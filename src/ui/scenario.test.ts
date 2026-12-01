import { describe, expect, it } from 'vitest';
import { formatErrors } from './fileError';
import { newRow, tallerForm } from './model';
import type { FormState } from './model';
import { defaultGenForm } from './random';
import { formToScenario, parseScenario } from './scenario';

/** Formulario sin uid ni color (que se regeneran al cargar). */
const plain = (f: FormState) => ({
  ...f,
  processes: f.processes.map(({ memory, duration, arrival }) => ({ memory, duration, arrival })),
});

const load = (text: string) => {
  const r = parseScenario(text);
  if (!r.ok) throw new Error(formatErrors(r.errors).join('\n'));
  return r.value;
};
const errors = (text: string) => {
  const r = parseScenario(text);
  if (r.ok) throw new Error('se esperaba un error');
  return formatErrors(r.errors);
};

const scenario = (patch: Record<string, unknown> = {}) =>
  JSON.stringify({ ...JSON.parse(formToScenario(tallerForm())), ...patch }, null, 2);

describe('formToScenario', () => {
  it('guarda config y procesos con tiempos en segundos', () => {
    const data = JSON.parse(formToScenario(tallerForm()));
    expect(data).toEqual({
      formato: 'simulador-so/escenario',
      version: 1,
      config: {
        planificador: 'FCFS',
        quantum_s: 0.2,
        memoria: 'static',
        ajuste: 'worst',
        nucleos: 1,
        so_k: 10,
        memoria_libre_k: 30,
        particiones_k: [4, 10, 16],
      },
      procesos: [
        { memoria_k: 4, duracion_s: 0.3, llegada_s: 0 },
        { memoria_k: 2, duracion_s: 0.1, llegada_s: 0 },
        { memoria_k: 7, duracion_s: 0.5, llegada_s: 0 },
        { memoria_k: 15, duracion_s: 0.4, llegada_s: 0 },
        { memoria_k: 8, duracion_s: 0.8, llegada_s: 0 },
        { memoria_k: 12, duracion_s: 0.2, llegada_s: 0 },
      ],
    });
  });

  it('omite lo que no se usa y no es válido; con RR el quantum es obligatorio', () => {
    const dyn = { ...tallerForm(), memory: 'dynamic' as const, quantum: 'x', partitions: ['x'] };
    const { config } = JSON.parse(formToScenario(dyn));
    expect(config.quantum_s).toBeUndefined();
    expect(config.particiones_k).toBeUndefined();
    expect(() => formToScenario({ ...tallerForm(), scheduler: 'RR', quantum: 'x' })).toThrow(
      'El quantum no es un número.',
    );
    expect(() =>
      formToScenario({ ...tallerForm(), processes: [newRow([], '4', '0,15')] }),
    ).toThrow('P1: la duración debe ser múltiplo de 0,1 s.');
  });

  it('guarda el generador si es válido', () => {
    const data = JSON.parse(formToScenario(tallerForm(), defaultGenForm()));
    expect(data.generador).toEqual({
      semilla: 2026,
      cantidad: 8,
      memoria_k: [2, 16],
      duracion_s: [0.1, 1],
      llegada_s: [0, 1],
    });
    const bad = JSON.parse(formToScenario(tallerForm(), { ...defaultGenForm(), seed: '' }));
    expect(bad.generador).toBeUndefined();
  });
});

describe('parseScenario', () => {
  it('guardar y abrir da el mismo formulario y generador', () => {
    const form: FormState = {
      ...tallerForm(),
      scheduler: 'RR',
      quantum: '0.3',
      memory: 'dynamic',
      fit: 'best',
      cores: '2',
      processes: [newRow([], '4', '0.3', '1.5'), newRow([], '2', '2.1', '0')],
    };
    const gen = { ...defaultGenForm(), seed: '7', durMax: '2.5' };
    const loaded = load(formToScenario(form, gen));
    expect(plain(loaded.form)).toEqual(plain(form));
    expect(loaded.gen).toEqual(gen);
    expect(loaded.form.processes.map((r) => r.color)).toEqual([0, 1]);
  });

  it('acepta BOM y escenarios sin generador ni particiones en dinámica', () => {
    const text = scenario({
      config: { planificador: 'SJF', memoria: 'dynamic', ajuste: 'first', nucleos: 1, so_k: 0, memoria_libre_k: 20 },
      procesos: [{ memoria_k: 5, duracion_s: 1 }],
    });
    const { form, gen } = load('﻿' + text);
    expect(gen).toBeUndefined();
    expect(form.partitions).toEqual(['20']);
    expect(form.quantum).toBe('0.2');
    expect(form.processes[0]).toMatchObject({ memory: '5', duration: '1', arrival: '0' });
  });

  it('indica la línea de un error de sintaxis', () => {
    const text = '{\n  "formato": "simulador-so/escenario",\n  "version": 1\n  "config": {}\n}';
    const [e] = errors(text);
    expect(e).toMatch(/^Línea [34]: el JSON no es válido/);
    expect(errors('{\n  "procesos": [\n')[0]).toMatch(/^Línea \d+: /);
  });

  it('rechaza otros formatos y versiones', () => {
    expect(errors('[]')).toEqual([
      'No es un escenario del simulador (falta "formato": "simulador-so/escenario").',
    ]);
    expect(errors(scenario({ version: 2 }))).toEqual([
      'version: 2 no está soportada (se admite la 1).',
    ]);
  });

  it('indica la ruta (y el pid) de cada error de estructura', () => {
    const text = scenario({
      config: { planificador: 'LIFO', memoria: 'static', ajuste: 'worst', nucleos: '1', so_k: 10, memoria_libre_k: 30 },
      procesos: [
        { memoria_k: 4, duracion_s: 0.3 },
        { memoria_k: 'x', duracion_s: 0.1 },
        { memoria_k: 3, duracion_s: 0.25, llegada_s: -1 },
        7,
      ],
      generador: { semilla: 1, cantidad: 2, memoria_k: [1], duracion_s: [0.1, 1], llegada_s: [0, 1] },
    });
    expect(errors(text)).toEqual([
      'config.planificador: debe ser uno de FCFS, SJF, SRTF, RR.',
      'config.nucleos: falta o no es un número.',
      'config.particiones_k: falta o no es una lista de números (es obligatoria en estática).',
      'procesos[1] (P2).memoria_k: falta o no es un número.',
      'procesos[2] (P3): duracion_s debe ser múltiplo de 0,1 s (es 0,25).',
      'procesos[2] (P3): llegada_s debe ser ≥ 0 (es -1).',
      'procesos[3] (P4): no es un objeto.',
      'generador.memoria_k: debe ser [mínimo, máximo].',
    ]);
  });

  it('lee titulo y descripcion opcionales', () => {
    const loaded = load(scenario({ titulo: 'Demo', descripcion: 'Qué muestra.' }));
    expect([loaded.title, loaded.description]).toEqual(['Demo', 'Qué muestra.']);
    expect(load(scenario()).title).toBeUndefined();
    expect(errors(scenario({ titulo: 3 }))).toEqual(['titulo: debe ser un texto.']);
  });

  it('con RR exige quantum_s', () => {
    const base = JSON.parse(scenario());
    delete base.config.quantum_s;
    base.config.planificador = 'RR';
    expect(errors(JSON.stringify(base))).toEqual([
      'config.quantum_s: falta o no es un número (es obligatorio con RR).',
    ]);
  });
});
