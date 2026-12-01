import { secondsToTicks } from '../engine';
import type { FitStrategy, MemoryKind, ProcessSpec, SchedulerKind, SimConfig } from '../engine';
import { num } from './format';

/** Fila de la tabla de procesos. Los valores son texto tal como se escriben. */
export interface ProcessRow {
  /** Identidad estable de la fila (para React), independiente del pid. */
  uid: number;
  /**
   * Índice de la paleta, fijado al crear la fila: borrar otras filas no cambia
   * el color de esta (aunque su pid se renumere).
   */
  color: number;
  /** Memoria en k. */
  memory: string;
  /** Duración en segundos. */
  duration: string;
  /** Llegada en segundos. */
  arrival: string;
}

/** Estado del formulario: texto sin convertir, para no perder lo que se escribe. */
export interface FormState {
  scheduler: SchedulerKind;
  /** Quantum de RR en segundos (solo se usa con RR). */
  quantum: string;
  memory: MemoryKind;
  fit: FitStrategy;
  cores: string;
  osSize: string;
  freeMemory: string;
  partitions: string[];
  processes: ProcessRow[];
}

export interface SimInput {
  config: SimConfig;
  processes: ProcessSpec[];
}

/** Id del proceso según su posición en la tabla: P1, P2, … */
export const pidAt = (index: number) => `P${index + 1}`;

let nextUid = 1;
/** Nueva fila con el primer color de la paleta que no use ninguna de `existing`. */
export function newRow(
  existing: ProcessRow[],
  memory = '',
  duration = '',
  arrival = '0',
): ProcessRow {
  const used = new Set(existing.map((r) => r.color));
  let color = 0;
  while (used.has(color)) color++;
  return { uid: nextUid++, color, memory, duration, arrival };
}

/** Caso de validación del taller (CLAUDE.md). */
export function tallerForm(): FormState {
  const procs: [number, number][] = [
    [4, 0.3],
    [2, 0.1],
    [7, 0.5],
    [15, 0.4],
    [8, 0.8],
    [12, 0.2],
  ];
  return {
    scheduler: 'FCFS',
    quantum: '0.2',
    memory: 'static',
    fit: 'worst',
    cores: '1',
    osSize: '10',
    freeMemory: '30',
    partitions: ['4', '10', '16'],
    processes: procs.reduce<ProcessRow[]>(
      (rows, [m, d]) => [...rows, newRow(rows, String(m), String(d), '0')],
      [],
    ),
  };
}

/** Convierte texto a número aceptando coma decimal; lanza Error si no es un número. */
export function parseNumber(text: string, what: string): number {
  const s = text.trim().replace(',', '.');
  const n = Number(s);
  if (s === '' || !Number.isFinite(n)) throw new Error(`${what} no es un número.`);
  return n;
}

/** Segundos → ticks, exigiendo múltiplos de 0,1 s (el motor trabaja en ticks enteros). */
export function parseSeconds(text: string, what: string): number {
  const sec = parseNumber(text, what);
  const ticks = secondsToTicks(sec);
  if (Math.abs(sec * 10 - ticks) > 1e-9) {
    throw new Error(`${what} debe ser múltiplo de 0,1 s.`);
  }
  return ticks;
}

/**
 * Formulario → entrada del motor. Solo comprueba que los campos sean números;
 * las reglas de negocio (enteros, sumas, tamaños) las valida el motor.
 */
export function buildInput(form: FormState): SimInput {
  const config: SimConfig = {
    scheduler: form.scheduler,
    memory: form.memory,
    fit: form.fit,
    cores: parseNumber(form.cores, 'Núcleos'),
    osSize: parseNumber(form.osSize, 'El tamaño del SO'),
    freeMemory: parseNumber(form.freeMemory, 'La memoria libre'),
  };
  if (form.scheduler === 'RR') {
    config.quantum = parseSeconds(form.quantum, 'El quantum');
  }
  if (form.memory === 'static') {
    config.partitions = form.partitions.map((p, i) =>
      parseNumber(p, `La partición ${i + 1}`),
    );
  }
  const processes: ProcessSpec[] = form.processes.map((row, i) => {
    const id = pidAt(i);
    return {
      id,
      memory: parseNumber(row.memory, `${id}: la memoria`),
      burst: parseSeconds(row.duration, `${id}: la duración`),
      arrival: parseSeconds(row.arrival, `${id}: la llegada`),
    };
  });
  return { config, processes };
}

/** Valores de un proceso ya validados: memoria en k, tiempos en ticks. */
export interface ProcessValues {
  memory: number;
  burst: number;
  arrival: number;
}

/** Ticks → texto en segundos para un `<input type="number">` (punto decimal). */
export const ticksText = (ticks: number) => String(ticks / 10);

/** Filas nuevas (colores 0, 1, 2, …) a partir de valores validados. */
export function rowsFromValues(values: ProcessValues[]): ProcessRow[] {
  return values.reduce<ProcessRow[]>(
    (rows, v) => [
      ...rows,
      newRow(rows, String(v.memory), ticksText(v.burst), ticksText(v.arrival)),
    ],
    [],
  );
}

/** Segundos → ticks si es múltiplo exacto de 0,1 s; si no, null. */
function exactTicks(seconds: number): number | null {
  const ticks = Math.round(seconds * 10);
  return Math.abs(seconds * 10 - ticks) > 1e-9 ? null : ticks;
}

/**
 * Valida un proceso leído de un archivo (memoria en k, tiempos en segundos).
 * Los mensajes usan los nombres de columna de los archivos: memoria_k,
 * duracion_s y llegada_s. Que el proceso quepa en la memoria lo valida el motor.
 */
export function checkProcess(
  memoryK: number,
  durationS: number,
  arrivalS: number,
): { ok: true; value: ProcessValues } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!Number.isInteger(memoryK) || memoryK <= 0) {
    errors.push(`memoria_k debe ser un entero > 0 (es ${num(memoryK, 6)}).`);
  }
  const burst = exactTicks(durationS);
  if (durationS <= 0) errors.push(`duracion_s debe ser > 0 (es ${num(durationS, 6)}).`);
  else if (burst === null) {
    errors.push(`duracion_s debe ser múltiplo de 0,1 s (es ${num(durationS, 6)}).`);
  }
  const arrival = exactTicks(arrivalS);
  if (arrivalS < 0) errors.push(`llegada_s debe ser ≥ 0 (es ${num(arrivalS, 6)}).`);
  else if (arrival === null) {
    errors.push(`llegada_s debe ser múltiplo de 0,1 s (es ${num(arrivalS, 6)}).`);
  }
  if (errors.length > 0 || burst === null || arrival === null) return { ok: false, errors };
  return { ok: true, value: { memory: memoryK, burst, arrival } };
}
