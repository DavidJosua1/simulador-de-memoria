import { describe, expect, it } from 'vitest';
import { secondsToTicks, simulate } from './simulator';
import type { ProcessSpec, SimConfig, SimResult, TickSnapshot } from './types';

// Caso del taller: SO 10k, memoria libre 30k, particiones 4/10/16, peor ajuste, FCFS.
const tallerConfig = (cores: number): SimConfig => ({
  osSize: 10,
  freeMemory: 30,
  partitions: [4, 10, 16],
  fit: 'worst',
  scheduler: 'FCFS',
  cores,
});

// (memoria k, duración s) → duración en ticks.
const tallerProcesses: ProcessSpec[] = (
  [
    ['P1', 4, 0.3],
    ['P2', 2, 0.1],
    ['P3', 7, 0.5],
    ['P4', 15, 0.4],
    ['P5', 8, 0.8],
    ['P6', 12, 0.2],
  ] as const
).map(([id, memory, s]) => ({ id, memory, burst: secondsToTicks(s) }));

/** Snapshot del tick indicado (falla si no existe). */
function at(result: SimResult, tick: number): TickSnapshot {
  const snap = result.snapshots.find((s) => s.tick === tick);
  if (!snap) throw new Error(`No hay snapshot para t=${tick}`);
  return snap;
}

function expectMetrics(
  snap: TickSnapshot,
  m: { occupied: number; free: number; fi: number; fe: number },
) {
  expect(snap.total).toBe(40);
  expect(snap.occupied).toBe(m.occupied);
  expect(snap.free).toBe(m.free);
  expect(snap.internalFrag).toBe(m.fi);
  expect(snap.externalFrag).toBe(m.fe);
  expect(snap.occupiedPct).toBeCloseTo((m.occupied * 100) / 40);
  expect(snap.freePct).toBeCloseTo((m.free * 100) / 40);
  expect(snap.internalPct).toBeCloseTo((m.fi * 100) / 40);
  expect(snap.externalPct).toBeCloseTo((m.fe * 100) / 40);
}

const finishOf = (r: SimResult) => Object.fromEntries(r.processes.map((p) => [p.id, p.finish]));

describe('taller, 1 núcleo', () => {
  const r = simulate(tallerConfig(1), tallerProcesses);

  it('las duraciones se convierten a ticks enteros', () => {
    expect(tallerProcesses.map((p) => p.burst)).toEqual([3, 1, 5, 4, 8, 2]);
  });

  it('t=0 (0,0 s): P1→16k, P2→10k; P3 bloquea la cola y nadie detrás entra', () => {
    const s = at(r, 0);
    expect(s.partitions.map((p) => p.pid)).toEqual([null, 'P2', 'P1']);
    expect(s.memoryQueue).toEqual(['P3', 'P4', 'P5', 'P6']);
    expect(s.running).toEqual(['P1']);
    expectMetrics(s, { occupied: 16, free: 4, fi: 20, fe: 0 });
  });

  it('t=9 (0,9 s): P4→16k, P5→10k; P6 (12k) espera', () => {
    const s = at(r, 9);
    expect(s.partitions.map((p) => p.pid)).toEqual([null, 'P5', 'P4']);
    expect(s.memoryQueue).toEqual(['P6']);
    expect(s.running).toEqual(['P4']);
  });

  it('t=21 (2,1 s): valores del Excel — ocupado 22k (55%), libre 14k (35%), F.I. 4k (10%), F.E. 0', () => {
    const s = at(r, 21);
    expect(s.partitions.map((p) => p.pid)).toEqual([null, null, 'P6']);
    expect(s.running).toEqual(['P6']);
    expectMetrics(s, { occupied: 22, free: 14, fi: 4, fe: 0 });
    expect(s.occupiedPct).toBe(55);
    expect(s.freePct).toBe(35);
    expect(s.internalPct).toBe(10);
    expect(s.externalPct).toBe(0);
  });

  it('t=22 (2,2 s): mismos valores del Excel (P6 sigue en ejecución)', () => {
    expectMetrics(at(r, 22), { occupied: 22, free: 14, fi: 4, fe: 0 });
  });

  it('t=23 (2,3 s): todo terminado, memoria vacía', () => {
    expect(r.endTick).toBe(23);
    expectMetrics(at(r, 23), { occupied: 10, free: 30, fi: 0, fe: 0 });
  });

  it('tiempos de fin, retorno y espera por proceso (ticks)', () => {
    expect(finishOf(r)).toEqual({ P1: 3, P2: 4, P3: 9, P4: 13, P5: 21, P6: 23 });
    expect(r.processes.map((p) => p.waiting)).toEqual([0, 3, 4, 9, 13, 21]);
  });

  it('promedios y cambios de contexto', () => {
    expect(r.avgTurnaround).toBeCloseTo(73 / 6);
    expect(r.avgWaiting).toBeCloseTo(50 / 6);
    expect(r.contextSwitches).toBe(5);
  });

  it('invariante en todos los ticks: ocupado + F.I. + libre = 40k, todo entero', () => {
    for (const s of r.snapshots) {
      expect(s.occupied + s.internalFrag + s.free, `t=${s.tick}`).toBe(40);
      expect(Number.isInteger(s.tick)).toBe(true);
    }
    for (const p of r.processes) {
      for (const v of [p.admitted, p.start, p.finish, p.turnaround, p.waiting]) {
        expect(Number.isInteger(v)).toBe(true);
      }
    }
  });
});

describe('taller, 6 núcleos', () => {
  const r = simulate(tallerConfig(6), tallerProcesses);

  it('t=0 (0,0 s): P1 y P2 en CPU; P3 bloquea', () => {
    const s = at(r, 0);
    expect(s.running).toEqual(['P1', 'P2', null, null, null, null]);
    expect(s.memoryQueue).toEqual(['P3', 'P4', 'P5', 'P6']);
    expectMetrics(s, { occupied: 16, free: 4, fi: 20, fe: 0 });
  });

  it('t=1 (0,1 s): P2 sale; P3→10k y entra al núcleo 1', () => {
    const s = at(r, 1);
    expect(s.partitions.map((p) => p.pid)).toEqual([null, 'P3', 'P1']);
    expect(s.running.slice(0, 2)).toEqual(['P1', 'P3']);
  });

  it('t=7 (0,7 s): P5 en 10k y P6 en 16k — ocupado 30k (75%), libre 4k (10%), F.I. 6k (15%), F.E. 0', () => {
    const s = at(r, 7);
    expect(s.partitions.map((p) => p.pid)).toEqual([null, 'P5', 'P6']);
    expect(s.running.slice(0, 2)).toEqual(['P6', 'P5']);
    expectMetrics(s, { occupied: 30, free: 4, fi: 6, fe: 0 });
  });

  it('t=8 (0,8 s): mismos valores que t=7', () => {
    expectMetrics(at(r, 8), { occupied: 30, free: 4, fi: 6, fe: 0 });
  });

  it('t=9 (0,9 s) a t=13 (1,3 s): solo P5 — ocupado 18k (45%), libre 20k (50%), F.I. 2k (5%)', () => {
    for (let t = 9; t <= 13; t++) {
      expectMetrics(at(r, t), { occupied: 18, free: 20, fi: 2, fe: 0 });
    }
  });

  it('tiempos de fin, promedios y cambios de contexto', () => {
    expect(finishOf(r)).toEqual({ P1: 3, P2: 1, P3: 6, P4: 7, P5: 14, P6: 9 });
    expect(r.processes.map((p) => p.waiting)).toEqual([0, 0, 1, 3, 6, 7]);
    expect(r.avgTurnaround).toBeCloseTo(40 / 6);
    expect(r.avgWaiting).toBeCloseTo(17 / 6);
    expect(r.contextSwitches).toBe(4);
    expect(r.endTick).toBe(14);
  });

  it('invariante en todos los ticks: ocupado + F.I. + libre = 40k', () => {
    for (const s of r.snapshots) {
      expect(s.occupied + s.internalFrag + s.free, `t=${s.tick}`).toBe(40);
    }
  });
});

// Caso de fragmentación externa en memoria dinámica (SO 0k, 30k libres, 3 núcleos):
// A, B y C llenan la memoria; al terminar A y C quedan dos huecos de 10k separados
// por B. D (15k) no cabe en ninguno aunque suman 20k → F.E. = 20k hasta que B
// termina y los tres bloques se fusionan en un hueco de 30k.
const feConfig: SimConfig = {
  osSize: 0,
  freeMemory: 30,
  memory: 'dynamic',
  fit: 'first',
  scheduler: 'FCFS',
  cores: 3,
};
const feProcesses: ProcessSpec[] = [
  { id: 'A', memory: 10, burst: 1 },
  { id: 'B', memory: 10, burst: 5 },
  { id: 'C', memory: 10, burst: 1 },
  { id: 'D', memory: 15, burst: 1 },
  { id: 'E', memory: 1, burst: 1 },
];
const keysAt = (r: SimResult, t: number) =>
  at(r, t).partitions.map((p) => `${p.key}@${p.start}+${p.size}`);

describe('memoria dinámica: fragmentación externa', () => {
  const r = simulate(feConfig, feProcesses);
  const total = 30;

  it('t=0: A, B y C cortan el hueco; memoria llena, F.E. = 0 (no hay libre)', () => {
    expect(keysAt(r, 0)).toEqual(['A@0+10', 'B@10+10', 'C@20+10']);
    expect(at(r, 0)).toMatchObject({ occupied: 30, free: 0, internalFrag: 0, externalFrag: 0 });
  });

  it('t=1 a t=4: dos huecos de 10k; D (15k) no cabe → F.E. = 20k (66,7%)', () => {
    for (let t = 1; t <= 4; t++) {
      const s = at(r, t);
      expect(keysAt(r, t), `t=${t}`).toEqual(['hueco-0@0+10', 'B@10+10', 'hueco-2@20+10']);
      expect(s.memoryQueue).toEqual(['D', 'E']);
      expect(s).toMatchObject({ occupied: 10, free: 20, internalFrag: 0, externalFrag: 20 });
      expect(s.externalPct).toBeCloseTo((20 * 100) / total);
    }
  });

  it('t=5: B termina, se fusionan los tres bloques y entran D y E', () => {
    expect(keysAt(r, 5)).toEqual(['D@0+15', 'E@15+1', 'hueco-2@16+14']);
    expect(at(r, 5)).toMatchObject({ memoryQueue: [], externalFrag: 0, running: ['D', 'E', null] });
  });

  it('fin en t=6 con memoria vacía', () => {
    expect(r.endTick).toBe(6);
    expect(keysAt(r, 6)).toEqual(['hueco-0@0+30']);
  });
});

describe('memoria dinámica: caso del taller con los 3 ajustes', () => {
  for (const fit of ['first', 'best', 'worst'] as const) {
    for (const cores of [1, 6]) {
      it(`${fit}, ${cores} núcleo(s): ocupado + F.I. + libre = total en todos los ticks`, () => {
        const r = simulate(
          { osSize: 10, freeMemory: 30, memory: 'dynamic', fit, scheduler: 'FCFS', cores },
          tallerProcesses,
        );
        expect(r.processes.every((p) => p.finish > 0)).toBe(true);
        for (const s of r.snapshots) {
          expect(s.total).toBe(40);
          expect(s.occupied + s.internalFrag + s.free, `t=${s.tick}`).toBe(s.total);
          expect(s.internalFrag, `t=${s.tick}`).toBe(0);
          // Bloques contiguos que cubren los 30k libres, con claves únicas.
          expect(s.partitions.reduce((a, p) => a + p.size, 0)).toBe(30);
          expect(new Set(s.partitions.map((p) => p.key)).size).toBe(s.partitions.length);
          for (const p of s.partitions) {
            expect(p.key).toBe(p.pid ?? `hueco-${p.id}`);
          }
        }
        expect(r.snapshots.at(-1)!.free).toBe(30);
      });
    }
  }
});

describe('F.E. = 0 con la cola de admisión vacía', () => {
  const runs: [string, SimResult][] = [
    ['dinámica, caso F.E.', simulate(feConfig, feProcesses)],
    ['estática, taller 1 núcleo', simulate(tallerConfig(1), tallerProcesses)],
    ['estática, taller 6 núcleos', simulate(tallerConfig(6), tallerProcesses)],
    ...(['first', 'best', 'worst'] as const).map(
      (fit): [string, SimResult] => [
        `dinámica, taller ${fit}`,
        simulate(
          { osSize: 10, freeMemory: 30, memory: 'dynamic', fit, scheduler: 'FCFS', cores: 2 },
          tallerProcesses,
        ),
      ],
    ),
  ];

  it.each(runs)('%s', (_name, r) => {
    const empty = r.snapshots.filter((s) => s.memoryQueue.length === 0);
    expect(empty.length).toBeGreaterThan(0);
    for (const s of empty) {
      expect(s.externalFrag, `t=${s.tick}`).toBe(0);
      expect(s.externalPct, `t=${s.tick}`).toBe(0);
    }
  });
});

describe('FCFS estricto', () => {
  it('t=0: un proceso posterior que cabría no adelanta a la cabeza bloqueada', () => {
    // Particiones 2/8: A(8k) entra, B(8k) bloquea, C(1k) cabría en la de 2k pero espera.
    const r = simulate(
      { osSize: 0, freeMemory: 10, partitions: [2, 8], fit: 'worst', scheduler: 'FCFS' },
      [
        { id: 'A', memory: 8, burst: 2 },
        { id: 'B', memory: 8, burst: 1 },
        { id: 'C', memory: 1, burst: 1 },
      ],
    );
    const s0 = at(r, 0);
    expect(s0.partitions.map((p) => p.pid)).toEqual([null, 'A']);
    expect(s0.memoryQueue).toEqual(['B', 'C']);
    // t=2: A sale; B→8k y C→2k en el mismo tick.
    expect(at(r, 2).partitions.map((p) => p.pid)).toEqual(['C', 'B']);
  });

  it('memoria dinámica: un proceso pequeño no adelanta a la cabeza que no cabe', () => {
    const r = simulate(feConfig, feProcesses);
    expect(at(r, 1).memoryQueue).toEqual(['D', 'E']);
    expect(r.processes.find((p) => p.id === 'E')!.admitted).toBe(5);
  });

  it('respeta los ticks de llegada', () => {
    const r = simulate(
      { osSize: 0, freeMemory: 10, partitions: [10], fit: 'worst', scheduler: 'FCFS' },
      [
        { id: 'A', memory: 5, burst: 1, arrival: 3 },
        { id: 'B', memory: 5, burst: 2, arrival: 0 },
      ],
    );
    expect(finishOf(r)).toEqual({ A: 4, B: 2 });
    expect(r.processes.map((p) => p.waiting)).toEqual([0, 0]);
    expect(r.contextSwitches).toBe(0);
  });
});
