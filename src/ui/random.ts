import { parseNumber, parseSeconds } from './model';
import type { FormState, ProcessValues } from './model';

/** Parámetros del generador tal como se escriben en la interfaz. */
export interface GenForm {
  seed: string;
  count: string;
  /** Memoria en k. */
  memMin: string;
  memMax: string;
  /** Duración en segundos. */
  durMin: string;
  durMax: string;
  /** Llegada en segundos. */
  arrMin: string;
  arrMax: string;
}

/** Parámetros validados: memoria en k, tiempos en ticks; rangos con extremos incluidos. */
export interface GenParams {
  seed: number;
  count: number;
  memory: [min: number, max: number];
  burst: [min: number, max: number];
  arrival: [min: number, max: number];
}

export const MAX_COUNT = 100;
export const MAX_SEED = 0xffff_ffff;

export function defaultGenForm(): GenForm {
  return {
    seed: '2026',
    count: '8',
    memMin: '2',
    memMax: '16',
    durMin: '0.1',
    durMax: '1',
    arrMin: '0',
    arrMax: '1',
  };
}

/**
 * Mulberry32: PRNG de 32 bits, determinista. Devuelve números en [0, 1).
 * La misma semilla da siempre la misma secuencia en cualquier navegador.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Entero uniforme en [min, max] (ambos incluidos). */
const intIn = (rng: () => number, [min, max]: [number, number]) =>
  min + Math.floor(rng() * (max - min + 1));

function parseInteger(text: string, what: string): number {
  const n = parseNumber(text, what);
  if (!Number.isInteger(n)) throw new Error(`${what} debe ser un entero.`);
  return n;
}

function range(min: number, max: number, what: string): [number, number] {
  if (min > max) throw new Error(`${what}: el mínimo es mayor que el máximo.`);
  return [min, max];
}

/** Formulario del generador → parámetros; lanza Error con un mensaje claro. */
export function parseGenForm(g: GenForm): GenParams {
  const seed = parseInteger(g.seed, 'La semilla');
  if (seed < 0 || seed > MAX_SEED) {
    throw new Error(`La semilla debe ser un entero entre 0 y ${MAX_SEED}.`);
  }
  const count = parseInteger(g.count, 'La cantidad');
  if (count < 1 || count > MAX_COUNT) {
    throw new Error(`La cantidad debe estar entre 1 y ${MAX_COUNT}.`);
  }
  const memMin = parseInteger(g.memMin, 'La memoria mínima');
  const memMax = parseInteger(g.memMax, 'La memoria máxima');
  if (memMin < 1) throw new Error('La memoria mínima debe ser ≥ 1k.');
  const durMin = parseSeconds(g.durMin, 'La duración mínima');
  const durMax = parseSeconds(g.durMax, 'La duración máxima');
  if (durMin < 1) throw new Error('La duración mínima debe ser ≥ 0,1 s.');
  const arrMin = parseSeconds(g.arrMin, 'La llegada mínima');
  const arrMax = parseSeconds(g.arrMax, 'La llegada máxima');
  if (arrMin < 0) throw new Error('La llegada mínima debe ser ≥ 0.');
  return {
    seed,
    count,
    memory: range(memMin, memMax, 'Memoria'),
    burst: range(durMin, durMax, 'Duración'),
    arrival: range(arrMin, arrMax, 'Llegada'),
  };
}

/** Bloque más grande que puede pedir un proceso con la configuración actual. */
export interface MemoryLimit {
  k: number;
  /** De dónde sale el límite, para mostrarlo. */
  source: string;
}

/** Partición más grande (estática) o memoria libre (dinámica); lanza Error si no es válida. */
export function memoryLimit(form: FormState): MemoryLimit {
  const [k, source] =
    form.memory === 'static'
      ? [
          Math.max(...form.partitions.map((p, i) => parseNumber(p, `La partición ${i + 1}`))),
          'partición más grande',
        ]
      : [parseNumber(form.freeMemory, 'La memoria libre'), 'memoria libre'];
  const limit = Math.floor(k);
  if (!(limit >= 1)) throw new Error('No hay memoria para procesos en la configuración actual.');
  return { k: limit, source };
}

/**
 * Genera `count` procesos. Por cada proceso sortea, en este orden, memoria,
 * duración y llegada; después los ordena por llegada (orden estable). Con la
 * misma semilla, parámetros y límite el resultado es siempre el mismo.
 *
 * La memoria máxima se recorta a `limitK`; si la mínima no cabe, lanza Error.
 */
export function generateProcesses(p: GenParams, limitK: number): ProcessValues[] {
  if (p.memory[0] > limitK) {
    throw new Error(
      `La memoria mínima (${p.memory[0]}k) no cabe: el límite actual es ${limitK}k.`,
    );
  }
  const memory: [number, number] = [p.memory[0], Math.min(p.memory[1], limitK)];
  const rng = mulberry32(p.seed);
  const out: ProcessValues[] = [];
  for (let i = 0; i < p.count; i++) {
    out.push({
      memory: intIn(rng, memory),
      burst: intIn(rng, p.burst),
      arrival: intIn(rng, p.arrival),
    });
  }
  return out.sort((a, b) => a.arrival - b.arrival);
}
