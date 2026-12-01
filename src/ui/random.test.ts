import { describe, expect, it } from 'vitest';
import { simulate } from '../engine';
import { buildInput, tallerForm } from './model';
import type { ProcessValues } from './model';
import {
  defaultGenForm,
  generateProcesses,
  memoryLimit,
  mulberry32,
  parseGenForm,
} from './random';
import type { GenParams } from './random';

const params = (p: Partial<GenParams> = {}): GenParams => ({
  seed: 42,
  count: 6,
  memory: [2, 16],
  burst: [1, 10],
  arrival: [0, 10],
  ...p,
});

describe('mulberry32', () => {
  it('coincide con la implementación de referencia', () => {
    const rng = mulberry32(42);
    expect(rng()).toBe(0.6011037519201636);
    expect(rng()).toBe(0.44829055899754167);
  });

  it('da valores en [0, 1)', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const x = rng();
      expect(x >= 0 && x < 1).toBe(true);
    }
  });
});

describe('generateProcesses', () => {
  it('la misma semilla da siempre los mismos procesos', () => {
    expect(generateProcesses(params(), 16)).toEqual(generateProcesses(params(), 16));
  });

  it('salida fija para la semilla 42 (regresión)', () => {
    expect(generateProcesses(params(), 16)).toEqual([
      { memory: 13, burst: 4, arrival: 2 },
      { memory: 12, burst: 2, arrival: 5 },
      { memory: 9, burst: 7, arrival: 6 },
      { memory: 11, burst: 5, arrival: 9 },
      { memory: 6, burst: 7, arrival: 9 },
      { memory: 9, burst: 3, arrival: 9 },
    ]);
  });

  it('semillas distintas dan procesos distintos', () => {
    expect(generateProcesses(params({ seed: 1 }), 16)).not.toEqual(
      generateProcesses(params({ seed: 2 }), 16),
    );
  });

  it('respeta los rangos, con los extremos alcanzables, y da ticks enteros', () => {
    const out = generateProcesses(
      params({ count: 100, memory: [1, 3], burst: [1, 3], arrival: [5, 7] }),
      16,
    );
    expect(out).toHaveLength(100);
    const set = (k: keyof ProcessValues) => [...new Set(out.map((p) => p[k]))].sort();
    expect(set('memory')).toEqual([1, 2, 3]);
    expect(set('burst')).toEqual([1, 2, 3]);
    expect(set('arrival')).toEqual([5, 6, 7]);
    expect(out.every((p) => Object.values(p).every(Number.isInteger))).toBe(true);
  });

  it('ordena por llegada', () => {
    const arrivals = generateProcesses(params({ count: 50 }), 16).map((p) => p.arrival);
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
  });

  it('recorta la memoria máxima al límite', () => {
    const out = generateProcesses(params({ count: 100, memory: [10, 40] }), 16);
    expect(Math.max(...out.map((p) => p.memory))).toBe(16);
  });

  it('rechaza una memoria mínima que no cabe', () => {
    expect(() => generateProcesses(params({ memory: [20, 40] }), 16)).toThrow(
      'La memoria mínima (20k) no cabe: el límite actual es 16k.',
    );
  });

  it('el motor acepta lo generado, en estática y en dinámica', () => {
    for (const memory of ['static', 'dynamic'] as const) {
      const form = { ...tallerForm(), memory };
      const limit = memoryLimit(form).k;
      const values = generateProcesses(params({ count: 40, memory: [1, 40] }), limit);
      const { config } = buildInput(form);
      const processes = values.map((v, i) => ({ id: `P${i + 1}`, ...v }));
      expect(() => simulate(config, processes)).not.toThrow();
    }
  });
});

describe('memoryLimit', () => {
  it('es la partición más grande en estática y la memoria libre en dinámica', () => {
    expect(memoryLimit(tallerForm())).toEqual({ k: 16, source: 'partición más grande' });
    expect(memoryLimit({ ...tallerForm(), memory: 'dynamic' })).toEqual({
      k: 30,
      source: 'memoria libre',
    });
  });

  it('informa una partición que no es un número', () => {
    expect(() => memoryLimit({ ...tallerForm(), partitions: ['4', 'x'] })).toThrow(
      'La partición 2 no es un número.',
    );
  });
});

describe('parseGenForm', () => {
  it('convierte los segundos a ticks', () => {
    expect(parseGenForm({ ...defaultGenForm(), durMin: '0,1', durMax: '1.5', arrMax: '2' })).toMatchObject({
      burst: [1, 15],
      arrival: [0, 20],
    });
  });

  it('rechaza parámetros no válidos', () => {
    const bad = (p: Partial<ReturnType<typeof defaultGenForm>>) => () =>
      parseGenForm({ ...defaultGenForm(), ...p });
    expect(bad({ seed: '1.5' })).toThrow('La semilla debe ser un entero.');
    expect(bad({ seed: '-1' })).toThrow('La semilla debe ser un entero entre 0 y 4294967295.');
    expect(bad({ count: '0' })).toThrow('La cantidad debe estar entre 1 y 100.');
    expect(bad({ count: '101' })).toThrow('La cantidad debe estar entre 1 y 100.');
    expect(bad({ memMin: '0' })).toThrow('La memoria mínima debe ser ≥ 1k.');
    expect(bad({ memMin: '10', memMax: '5' })).toThrow('Memoria: el mínimo es mayor que el máximo.');
    expect(bad({ durMin: '0' })).toThrow('La duración mínima debe ser ≥ 0,1 s.');
    expect(bad({ durMax: '0.25' })).toThrow('La duración máxima debe ser múltiplo de 0,1 s.');
    expect(bad({ arrMin: '-0.1' })).toThrow('La llegada mínima debe ser ≥ 0.');
    expect(bad({ arrMin: '3', arrMax: '1' })).toThrow('Llegada: el mínimo es mayor que el máximo.');
  });
});
