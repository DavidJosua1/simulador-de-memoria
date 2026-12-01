import type { FitStrategy, MemoryKind, SchedulerKind } from '../engine';
import type { FileError, FileResult } from './fileError';
import {
  buildInput,
  checkProcess,
  parseNumber,
  parseSeconds,
  pidAt,
  rowsFromValues,
} from './model';
import type { FormState, ProcessValues } from './model';
import { parseGenForm } from './random';
import type { GenForm } from './random';

export const SCENARIO_FORMAT = 'simulador-so/escenario';
export const SCENARIO_VERSION = 1;

const SCHEDULERS: SchedulerKind[] = ['FCFS', 'SJF', 'SRTF', 'RR'];
const MEMORIES: MemoryKind[] = ['static', 'dynamic'];
const FITS: FitStrategy[] = ['first', 'best', 'worst'];

/** Escenario guardado. Memoria en k y tiempos en segundos, como en la interfaz. */
export interface ScenarioFile {
  formato: typeof SCENARIO_FORMAT;
  version: typeof SCENARIO_VERSION;
  config: {
    planificador: SchedulerKind;
    /** Obligatorio con RR; con los demás se guarda si es válido. */
    quantum_s?: number;
    memoria: MemoryKind;
    ajuste: FitStrategy;
    nucleos: number;
    so_k: number;
    memoria_libre_k: number;
    /** Obligatorio en estática; en dinámica se guarda si es válido. */
    particiones_k?: number[];
  };
  procesos: { memoria_k: number; duracion_s: number; llegada_s: number }[];
  /** Título y descripción opcionales (los usan los ejemplos). */
  titulo?: string;
  descripcion?: string;
  /** Parámetros del generador aleatorio, para reproducir el escenario. */
  generador?: {
    semilla: number;
    cantidad: number;
    memoria_k: [number, number];
    duracion_s: [number, number];
    llegada_s: [number, number];
  };
}

/** Escenario leído: formulario y, si el archivo los trae, generador, título y descripción. */
export interface LoadedScenario {
  form: FormState;
  gen?: GenForm;
  title?: string;
  description?: string;
}

/** Ejecuta `f`; si lanza, devuelve undefined. */
function attempt<T>(f: () => T): T | undefined {
  try {
    return f();
  } catch {
    return undefined;
  }
}

const sec = (ticks: number) => ticks / 10;

/**
 * Formulario (+ generador) → JSON del escenario. Lanza Error si un campo que
 * hace falta no es un número; los campos que no se usan con la configuración
 * actual (quantum sin RR, particiones en dinámica, generador) se guardan solo
 * si son válidos.
 */
export function formToScenario(form: FormState, gen?: GenForm): string {
  const { config, processes } = buildInput(form);
  const quantum =
    config.quantum ?? attempt(() => parseSeconds(form.quantum, 'El quantum'));
  const partitions =
    config.partitions ??
    attempt(() => form.partitions.map((p, i) => parseNumber(p, `La partición ${i + 1}`)));
  const g = gen && attempt(() => parseGenForm(gen));

  const file: ScenarioFile = {
    formato: SCENARIO_FORMAT,
    version: SCENARIO_VERSION,
    config: {
      planificador: config.scheduler,
      ...(quantum !== undefined && { quantum_s: sec(quantum) }),
      memoria: form.memory,
      ajuste: config.fit,
      nucleos: config.cores ?? 1,
      so_k: config.osSize,
      memoria_libre_k: config.freeMemory,
      ...(partitions !== undefined && { particiones_k: partitions }),
    },
    procesos: processes.map((p) => ({
      memoria_k: p.memory,
      duracion_s: sec(p.burst),
      llegada_s: sec(p.arrival ?? 0),
    })),
    ...(g && {
      generador: {
        semilla: g.seed,
        cantidad: g.count,
        memoria_k: g.memory,
        duracion_s: [sec(g.burst[0]), sec(g.burst[1])],
        llegada_s: [sec(g.arrival[0]), sec(g.arrival[1])],
      },
    }),
  };
  return JSON.stringify(file, null, 2) + '\n';
}

/** Línea (desde 1) de la posición `pos` de `text`. */
const lineAt = (text: string, pos: number) => text.slice(0, pos).split('\n').length;

/**
 * Línea y columna de un SyntaxError de JSON.parse. V8 da "position N" (y en
 * versiones recientes "line L column C"); Firefox, "line L column C".
 */
function syntaxErrorAt(text: string, e: unknown): FileError {
  const msg = e instanceof Error ? e.message : '';
  const lc = /line (\d+) column (\d+)/.exec(msg);
  if (lc) {
    return { line: Number(lc[1]), message: `el JSON no es válido (columna ${lc[2]}).` };
  }
  const pos = /position (\d+)/.exec(msg);
  if (pos) return { line: lineAt(text, Number(pos[1])), message: 'el JSON no es válido.' };
  if (/unexpected end/i.test(msg)) {
    return { line: lineAt(text, text.length), message: 'el JSON termina antes de tiempo.' };
  }
  return { message: 'El JSON no es válido.' };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every(isNum);

/**
 * JSON del escenario → formulario (+ generador, si lo trae). Los errores de
 * sintaxis indican la línea; los de estructura, la ruta del campo (y el pid
 * en los procesos).
 */
export function parseScenario(
  text: string,
): FileResult<LoadedScenario> {
  const clean = text.replace(/^﻿/, '');
  let data: unknown;
  try {
    data = JSON.parse(clean);
  } catch (e) {
    return { ok: false, errors: [syntaxErrorAt(clean, e)] };
  }

  const errors: FileError[] = [];
  const err = (path: string, message: string) => errors.push({ message: `${path}: ${message}` });

  if (!isObj(data) || data.formato !== SCENARIO_FORMAT) {
    return {
      ok: false,
      errors: [
        { message: `No es un escenario del simulador (falta "formato": "${SCENARIO_FORMAT}").` },
      ],
    };
  }
  if (data.version !== SCENARIO_VERSION) {
    return {
      ok: false,
      errors: [
        {
          message: `version: ${JSON.stringify(data.version)} no está soportada (se admite la ${SCENARIO_VERSION}).`,
        },
      ],
    };
  }

  // Configuración.
  const c = data.config;
  let form: Omit<FormState, 'processes'> | undefined;
  if (!isObj(c)) err('config', 'falta o no es un objeto.');
  else {
    const scheduler = c.planificador as SchedulerKind;
    if (!SCHEDULERS.includes(scheduler)) {
      err('config.planificador', `debe ser uno de ${SCHEDULERS.join(', ')}.`);
    }
    const memory = c.memoria as MemoryKind;
    if (!MEMORIES.includes(memory)) {
      err('config.memoria', `debe ser uno de ${MEMORIES.join(', ')}.`);
    }
    const fit = c.ajuste as FitStrategy;
    if (!FITS.includes(fit)) err('config.ajuste', `debe ser uno de ${FITS.join(', ')}.`);
    for (const k of ['nucleos', 'so_k', 'memoria_libre_k'] as const) {
      if (!isNum(c[k])) err(`config.${k}`, 'falta o no es un número.');
    }
    if (c.quantum_s !== undefined ? !isNum(c.quantum_s) : scheduler === 'RR') {
      err('config.quantum_s', 'falta o no es un número (es obligatorio con RR).');
    }
    const parts = c.particiones_k;
    if (parts !== undefined ? !Array.isArray(parts) || !parts.every(isNum) : memory === 'static') {
      err('config.particiones_k', 'falta o no es una lista de números (es obligatoria en estática).');
    }
    if (errors.length === 0) {
      form = {
        scheduler,
        quantum: c.quantum_s === undefined ? '0.2' : String(c.quantum_s),
        memory,
        fit,
        cores: String(c.nucleos),
        osSize: String(c.so_k),
        freeMemory: String(c.memoria_libre_k),
        partitions: ((parts as number[] | undefined) ?? [c.memoria_libre_k as number]).map(String),
      };
    }
  }

  // Procesos.
  const values: ProcessValues[] = [];
  if (!Array.isArray(data.procesos)) err('procesos', 'falta o no es una lista.');
  else {
    data.procesos.forEach((p: unknown, i) => {
      const path = `procesos[${i}] (${pidAt(i)})`;
      if (!isObj(p)) {
        err(path, 'no es un objeto.');
        return;
      }
      let bad = false;
      for (const k of ['memoria_k', 'duracion_s'] as const) {
        if (!isNum(p[k])) {
          err(`${path}.${k}`, 'falta o no es un número.');
          bad = true;
        }
      }
      if (p.llegada_s !== undefined && !isNum(p.llegada_s)) {
        err(`${path}.llegada_s`, 'no es un número.');
        bad = true;
      }
      if (bad) return;
      const r = checkProcess(
        p.memoria_k as number,
        p.duracion_s as number,
        (p.llegada_s as number | undefined) ?? 0,
      );
      if (r.ok) values.push(r.value);
      else for (const m of r.errors) err(path, m);
    });
  }

  // Título y descripción (opcionales; los usan los ejemplos).
  for (const k of ['titulo', 'descripcion'] as const) {
    if (data[k] !== undefined && typeof data[k] !== 'string') err(k, 'debe ser un texto.');
  }

  // Generador (opcional).
  let gen: GenForm | undefined;
  const g = data.generador;
  if (g !== undefined) {
    if (!isObj(g)) err('generador', 'no es un objeto.');
    else {
      const before = errors.length;
      for (const k of ['semilla', 'cantidad'] as const) {
        if (!isNum(g[k])) err(`generador.${k}`, 'falta o no es un número.');
      }
      for (const k of ['memoria_k', 'duracion_s', 'llegada_s'] as const) {
        if (!isPair(g[k])) err(`generador.${k}`, 'debe ser [mínimo, máximo].');
      }
      if (errors.length === before) {
        const [mem, dur, arr] = [g.memoria_k, g.duracion_s, g.llegada_s] as [number, number][];
        gen = {
          seed: String(g.semilla),
          count: String(g.cantidad),
          memMin: String(mem[0]),
          memMax: String(mem[1]),
          durMin: String(dur[0]),
          durMax: String(dur[1]),
          arrMin: String(arr[0]),
          arrMax: String(arr[1]),
        };
      }
    }
  }

  if (errors.length > 0 || form === undefined) return { ok: false, errors };
  return {
    ok: true,
    value: {
      form: { ...form, processes: rowsFromValues(values) },
      ...(gen && { gen }),
      ...(typeof data.titulo === 'string' && { title: data.titulo }),
      ...(typeof data.descripcion === 'string' && { description: data.descripcion }),
    },
  };
}
