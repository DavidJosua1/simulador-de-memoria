import { describe, expect, it } from 'vitest';
import { simulate } from './simulator';
import type { ProcessSpec, SimConfig } from './types';

const config: SimConfig = {
  osSize: 10,
  freeMemory: 30,
  partitions: [4, 10, 16],
  fit: 'worst',
  scheduler: 'FCFS',
};
const ok: ProcessSpec = { id: 'P1', memory: 4, burst: 3 };

describe('validación de entrada', () => {
  it('acepta una entrada válida', () => {
    expect(() => simulate(config, [ok])).not.toThrow();
  });

  it.each([
    ['memoria = 0', { ...ok, memory: 0 }, /memoria/],
    ['memoria < 0', { ...ok, memory: -2 }, /memoria/],
    ['duración = 0', { ...ok, burst: 0 }, /duración/],
    ['duración < 0', { ...ok, burst: -1 }, /duración/],
    ['duración no entera (floats prohibidos)', { ...ok, burst: 0.3 }, /duración/],
    ['llegada < 0', { ...ok, arrival: -1 }, /llegada/],
    ['proceso mayor que toda partición', { ...ok, memory: 17 }, /partición más grande/],
  ])('rechaza %s', (_name, proc, msg) => {
    expect(() => simulate(config, [proc])).toThrow(msg);
  });

  it('acepta llegada = 0 y un proceso igual a la partición más grande', () => {
    expect(() => simulate(config, [{ ...ok, memory: 16, arrival: 0 }])).not.toThrow();
  });

  it.each(['first', 'best', 'worst'] as const)("acepta fit '%s' en ambas memorias", (fit) => {
    expect(() => simulate({ ...config, fit }, [ok])).not.toThrow();
    expect(() => simulate({ ...config, fit, memory: 'dynamic' }, [ok])).not.toThrow();
  });

  it('memoria dinámica: no exige particiones; el límite es la memoria libre', () => {
    const dyn: SimConfig = { osSize: 10, freeMemory: 30, memory: 'dynamic', fit: 'best', scheduler: 'FCFS' };
    expect(() => simulate(dyn, [{ ...ok, memory: 30 }])).not.toThrow();
    expect(() => simulate(dyn, [{ ...ok, memory: 31 }])).toThrow(/memoria libre es de 30k/);
    expect(() => simulate({ ...dyn, freeMemory: 0 }, [ok])).toThrow(/memoria libre/);
    expect(() => simulate({ ...dyn, freeMemory: 2.5 }, [ok])).toThrow(/memoria libre/);
  });

  it('memoria estática sin particiones se rechaza', () => {
    expect(() => simulate({ ...config, partitions: undefined }, [ok])).toThrow(/partición/);
  });

  it('rechaza particiones que no suman la memoria libre', () => {
    expect(() => simulate({ ...config, partitions: [4, 10] }, [ok])).toThrow(/suman/);
  });

  it.each(['FCFS', 'SJF', 'SRTF'] as const)("acepta el planificador '%s'", (scheduler) => {
    expect(() => simulate({ ...config, scheduler }, [ok])).not.toThrow();
  });

  it('acepta RR con un quantum entero ≥ 1', () => {
    expect(() => simulate({ ...config, scheduler: 'RR', quantum: 1 }, [ok])).not.toThrow();
    expect(() => simulate({ ...config, scheduler: 'RR', quantum: 5 }, [ok])).not.toThrow();
  });

  it.each([0, -1, 1.5, NaN, undefined])('rechaza RR con quantum %s', (quantum) => {
    expect(() => simulate({ ...config, scheduler: 'RR', quantum }, [ok])).toThrow(
      'El quantum debe ser un entero de ticks ≥ 1.',
    );
  });

  it('ignora el quantum con los demás planificadores', () => {
    expect(() => simulate({ ...config, quantum: 0 }, [ok])).not.toThrow();
  });

  it('rechaza un planificador desconocido', () => {
    expect(() => simulate({ ...config, scheduler: 'LIFO' as never }, [ok])).toThrow(/Planificador/);
  });

  it('rechaza 0 núcleos e ids repetidos', () => {
    expect(() => simulate({ ...config, cores: 0 }, [ok])).toThrow(/núcleo/);
    expect(() => simulate(config, [ok, ok])).toThrow(/repetido/);
  });
});
