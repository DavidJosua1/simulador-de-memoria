import { describe, expect, it } from 'vitest';
import { secondsToTicks, simulate } from './simulator';
import type { ProcessSpec, SchedulerKind, SimConfig, SimResult, TickSnapshot } from './types';

const KINDS: SchedulerKind[] = ['FCFS', 'SJF', 'SRTF', 'RR'];

/** Quantum por defecto de las pruebas con RR (los demás planificadores lo ignoran). */
const Q = 2;

function at(result: SimResult, tick: number): TickSnapshot {
  const snap = result.snapshots.find((s) => s.tick === tick);
  if (!snap) throw new Error(`No hay snapshot para t=${tick}`);
  return snap;
}
const finishOf = (r: SimResult) => Object.fromEntries(r.processes.map((p) => [p.id, p.finish]));
const waitOf = (r: SimResult) => Object.fromEntries(r.processes.map((p) => [p.id, p.waiting]));

/** Memoria dinámica amplia: nadie espera por RAM, solo por CPU. */
const bigMemory = (scheduler: SchedulerKind, cores = 1, freeMemory = 40, quantum = Q): SimConfig => ({
  osSize: 0,
  freeMemory,
  memory: 'dynamic',
  fit: 'first',
  scheduler,
  cores,
  quantum,
});

// Caso clásico (ticks): A llega en 0 con ráfaga 8, B en 1 con 4, C en 2 con 9, D en 3 con 5.
const classic: ProcessSpec[] = [
  { id: 'A', memory: 10, burst: 8, arrival: 0 },
  { id: 'B', memory: 10, burst: 4, arrival: 1 },
  { id: 'C', memory: 10, burst: 9, arrival: 2 },
  { id: 'D', memory: 10, burst: 5, arrival: 3 },
];

describe('caso clásico, 1 núcleo', () => {
  const fcfs = simulate(bigMemory('FCFS'), classic);
  const sjf = simulate(bigMemory('SJF'), classic);
  const srtf = simulate(bigMemory('SRTF'), classic);

  it('FCFS: A 0–8, B 8–12, C 12–21, D 21–26; espera media 35/4', () => {
    expect(finishOf(fcfs)).toEqual({ A: 8, B: 12, C: 21, D: 26 });
    expect(waitOf(fcfs)).toEqual({ A: 0, B: 7, C: 10, D: 18 });
    expect(fcfs.avgWaiting).toBe(35 / 4);
    expect(fcfs.contextSwitches).toBe(3);
    expect(fcfs.preemptions).toBe(0);
  });

  it('SJF no expulsivo: B (más corto) llega en t=1 pero no expulsa a A', () => {
    expect(at(sjf, 1).running).toEqual(['A']);
    expect(at(sjf, 7).running).toEqual(['A']);
  });

  it('SJF: al liberarse el núcleo elige al más corto de los listos (B, luego D, luego C)', () => {
    expect(at(sjf, 8).running).toEqual(['B']);
    expect(finishOf(sjf)).toEqual({ A: 8, B: 12, D: 17, C: 26 });
    expect(waitOf(sjf)).toEqual({ A: 0, B: 7, C: 15, D: 9 });
    expect(sjf.avgWaiting).toBe(31 / 4);
    expect(sjf.contextSwitches).toBe(3);
    expect(sjf.preemptions).toBe(0);
  });

  it('SRTF: B expulsa a A en t=1; A 0–1, B 1–5, D 5–10, A 10–17, C 17–26', () => {
    expect(at(srtf, 0).running).toEqual(['A']);
    expect(at(srtf, 1).running).toEqual(['B']);
    expect(at(srtf, 1).ready).toEqual(['A']);
    expect(at(srtf, 5).running).toEqual(['D']);
    expect(at(srtf, 10).running).toEqual(['A']);
    expect(at(srtf, 17).running).toEqual(['C']);
    expect(finishOf(srtf)).toEqual({ A: 17, B: 5, C: 26, D: 10 });
    expect(waitOf(srtf)).toEqual({ A: 9, B: 0, C: 15, D: 2 });
    expect(srtf.processes.find((p) => p.id === 'A')!.start).toBe(0); // primera vez en CPU
  });

  it('SRTF: espera media 26/4 = 6,5 < 8,75 de FCFS', () => {
    expect(srtf.avgWaiting).toBe(26 / 4);
    expect(srtf.avgWaiting).toBeLessThan(fcfs.avgWaiting);
    expect(srtf.avgTurnaround).toBeLessThan(fcfs.avgTurnaround);
  });

  it('SRTF: 4 cambios de contexto (A→B, B→D, D→A, A→C) y 1 expulsión', () => {
    expect(srtf.contextSwitches).toBe(4);
    expect(srtf.preemptions).toBe(1);
  });

  it('SRTF: A expulsado conserva su memoria mientras espera en listos (t=1 a t=9)', () => {
    for (let t = 1; t <= 9; t++) {
      const s = at(srtf, t);
      expect(s.ready, `t=${t}`).toContain('A');
      expect(s.partitions.some((p) => p.pid === 'A'), `t=${t}`).toBe(true);
    }
    // t=1 a t=4: los cuatro en RAM (A incluido) → memoria llena.
    for (let t = 3; t <= 4; t++) expect(at(srtf, t).occupied).toBe(40);
  });
});

describe('admisión a RAM FCFS estricta con cualquier planificador', () => {
  // Particiones 2/8: A(8k) entra; B(8k) bloquea la cola; C(1k, el más corto)
  // cabría en la de 2k pero no adelanta a B, ni siquiera con SJF o SRTF.
  const procs: ProcessSpec[] = [
    { id: 'A', memory: 8, burst: 3 },
    { id: 'B', memory: 8, burst: 5 },
    { id: 'C', memory: 1, burst: 1 },
  ];

  it.each(['SJF', 'SRTF'] as const)('%s: C espera en la cola de admisión hasta que entra B', (kind) => {
    const r = simulate(
      { osSize: 0, freeMemory: 10, partitions: [2, 8], fit: 'worst', scheduler: kind },
      procs,
    );
    for (let t = 0; t <= 2; t++) {
      expect(at(r, t).memoryQueue, `t=${t}`).toEqual(['B', 'C']);
      expect(at(r, t).running, `t=${t}`).toEqual(['A']);
    }
    // t=3: A sale; B y C entran a RAM y la CPU elige al más corto (C).
    expect(at(r, 3).partitions.map((p) => p.pid)).toEqual(['C', 'B']);
    expect(at(r, 3).running).toEqual(['C']);
    const c = r.processes.find((p) => p.id === 'C')!;
    expect(c.admitted).toBe(3);
    expect(c.start).toBe(3);
    expect(finishOf(r)).toEqual({ A: 3, B: 9, C: 4 });
    expect(r.contextSwitches).toBe(2); // A→C, C→B
    expect(r.preemptions).toBe(0);
  });
});

describe('SRTF con 2 núcleos', () => {
  // X(6) y Y(3) en t=0; Z(1) llega en t=1 y expulsa a X (el de más tiempo restante).
  const r = simulate(bigMemory('SRTF', 2, 30), [
    { id: 'X', memory: 10, burst: 6 },
    { id: 'Y', memory: 10, burst: 3 },
    { id: 'Z', memory: 10, burst: 1, arrival: 1 },
  ]);

  it('t=1: Z ocupa el núcleo de X; Y sigue en su núcleo (no migra)', () => {
    // En t=0 el núcleo 0 toma al más corto (Y) y el núcleo 1 a X.
    expect(at(r, 0).running).toEqual(['Y', 'X']);
    expect(at(r, 1).running).toEqual(['Y', 'Z']);
    expect(at(r, 1).ready).toEqual(['X']);
    expect(at(r, 1).partitions.some((p) => p.pid === 'X')).toBe(true);
  });

  it('t=2: Z termina y X vuelve al núcleo 1; t=3: Y termina y el núcleo 0 queda ocioso', () => {
    expect(at(r, 2).running).toEqual(['Y', 'X']);
    expect(at(r, 3).running).toEqual([null, 'X']);
    expect(finishOf(r)).toEqual({ X: 7, Y: 3, Z: 2 });
  });

  it('2 cambios de contexto (X→Z, Z→X) y 1 expulsión', () => {
    expect(r.contextSwitches).toBe(2);
    expect(r.preemptions).toBe(1);
  });
});

describe('SRTF: un empate no expulsa', () => {
  it('A (resta 2) y B (ráfaga 2) empatan en t=2: A sigue', () => {
    const r = simulate(bigMemory('SRTF'), [
      { id: 'A', memory: 10, burst: 4 },
      { id: 'B', memory: 10, burst: 2, arrival: 2 },
    ]);
    expect(at(r, 2).running).toEqual(['A']);
    expect(finishOf(r)).toEqual({ A: 4, B: 6 });
    expect(r.preemptions).toBe(0);
    expect(r.contextSwitches).toBe(1);
  });
});

describe('regla del núcleo ocioso', () => {
  it.each(KINDS)('%s: la carga tras un tick ocioso no cuenta como cambio de contexto', (kind) => {
    // A termina en t=1; el núcleo pasa t=1 ocioso; B se carga en t=2.
    const r = simulate(bigMemory(kind), [
      { id: 'A', memory: 10, burst: 1 },
      { id: 'B', memory: 10, burst: 1, arrival: 2 },
    ]);
    expect(at(r, 1).running).toEqual([null]);
    expect(r.contextSwitches).toBe(0);
  });

  it.each(KINDS)('%s: pasar de A a B en el mismo tick sí cuenta', (kind) => {
    const r = simulate(bigMemory(kind), [
      { id: 'A', memory: 10, burst: 1 },
      { id: 'B', memory: 10, burst: 1, arrival: 1 },
    ]);
    expect(at(r, 1).running).toEqual(['B']);
    expect(r.contextSwitches).toBe(1);
  });

  it.each(KINDS)('%s: con varios núcleos, las primeras cargas no cuentan', (kind) => {
    const r = simulate(bigMemory(kind, 3), [
      { id: 'A', memory: 10, burst: 2 },
      { id: 'B', memory: 10, burst: 2 },
      { id: 'C', memory: 10, burst: 2 },
    ]);
    expect(at(r, 0).running).toEqual(['A', 'B', 'C']);
    expect(r.contextSwitches).toBe(0);
  });
});

// Caso del taller.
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

const taller = (
  scheduler: SchedulerKind,
  cores: number,
  memory: 'static' | 'dynamic' = 'static',
  quantum = Q,
): SimConfig =>
  memory === 'static'
    ? { osSize: 10, freeMemory: 30, partitions: [4, 10, 16], fit: 'worst', scheduler, cores, quantum }
    : { osSize: 10, freeMemory: 30, memory: 'dynamic', fit: 'worst', scheduler, cores, quantum };

describe('taller, 6 núcleos: sin competencia por CPU, SJF y SRTF = FCFS', () => {
  // Con 3 particiones nunca hay más de 3 procesos en RAM, y hay 6 núcleos:
  // todo proceso admitido obtiene CPU al instante, así que la política no influye.
  const fcfs = simulate(taller('FCFS', 6), tallerProcesses);

  it.each(['SJF', 'SRTF'] as const)('%s', (kind) => {
    const r = simulate(taller(kind, 6), tallerProcesses);
    expect(r.contextSwitches).toBe(4);
    expect(r.preemptions).toBe(0);
    expect(r.avgTurnaround).toBeCloseTo(40 / 6);
    expect(r.avgWaiting).toBeCloseTo(17 / 6);
    expect(finishOf(r)).toEqual({ P1: 3, P2: 1, P3: 6, P4: 7, P5: 14, P6: 9 });
    expect(r.processes).toEqual(fcfs.processes);
    // Mismos procesos en CPU y mismas métricas de memoria en cada tick (el
    // índice de núcleo puede variar: SJF/SRTF cargan primero al más corto).
    const view = (s: TickSnapshot) => {
      const { running, ...rest } = s;
      return { ...rest, running: running.filter((p) => p !== null).sort() };
    };
    expect(r.snapshots.map(view)).toEqual(fcfs.snapshots.map(view));
  });
});

describe('taller con SJF y SRTF: invariantes', () => {
  for (const kind of ['SJF', 'SRTF'] as const) {
    for (const cores of [1, 6]) {
      for (const mem of ['static', 'dynamic'] as const) {
        it(`${kind}, ${cores} núcleo(s), memoria ${mem}`, () => {
          const r = simulate(taller(kind, cores, mem), tallerProcesses);
          expect(r.processes.every((p) => p.finish > 0)).toBe(true);
          for (const s of r.snapshots) {
            expect(s.occupied + s.internalFrag + s.free, `t=${s.tick}`).toBe(40);
            expect(Number.isInteger(s.tick)).toBe(true);
          }
          for (const p of r.processes) {
            for (const v of [p.admitted, p.start, p.finish, p.turnaround, p.waiting]) {
              expect(Number.isInteger(v)).toBe(true);
            }
            expect(p.waiting).toBeGreaterThanOrEqual(0);
          }
          expect(r.snapshots.at(-1)!.free).toBe(30);
        });
      }
    }
  }
});

describe('contadores en todas las corridas', () => {
  const scenarios: [string, (k: SchedulerKind) => SimResult][] = [
    ['clásico, 1 núcleo', (k) => simulate(bigMemory(k), classic)],
    ['clásico, 2 núcleos', (k) => simulate(bigMemory(k, 2), classic)],
    ['clásico, 3 núcleos', (k) => simulate(bigMemory(k, 3), classic)],
    ...[1, 2, 6].flatMap((cores) =>
      (['static', 'dynamic'] as const).map(
        (mem): [string, (k: SchedulerKind) => SimResult] => [
          `taller, ${cores} núcleo(s), ${mem}`,
          (k) => simulate(taller(k, cores, mem), tallerProcesses),
        ],
      ),
    ),
    [
      'SRTF 2 núcleos con llegada tardía',
      (k) =>
        simulate(bigMemory(k, 2, 30), [
          { id: 'X', memory: 10, burst: 6 },
          { id: 'Y', memory: 10, burst: 3 },
          { id: 'Z', memory: 10, burst: 1, arrival: 1 },
        ]),
    ],
  ];
  const runs = scenarios.flatMap(([name, run]) =>
    KINDS.map((k): [string, SchedulerKind, SimResult] => [`${k}, ${name}`, k, run(k)]),
  );

  it.each(runs)('%s', (_name, kind, r) => {
    expect(r.preemptions).toBeLessThanOrEqual(r.contextSwitches);
    if (kind !== 'SRTF' && kind !== 'RR') expect(r.preemptions).toBe(0);
  });
});

describe('Round Robin', () => {
  /** Lo que debe coincidir entre dos corridas equivalentes (procesos en CPU, no núcleo). */
  const view = (s: TickSnapshot) => {
    const { running, ...rest } = s;
    return { ...rest, running: running.filter((p) => p !== null).sort() };
  };
  const sameAsFcfs = (rr: SimResult, fcfs: SimResult) => {
    expect(rr.processes).toEqual(fcfs.processes);
    expect(rr.avgTurnaround).toBe(fcfs.avgTurnaround);
    expect(rr.avgWaiting).toBe(fcfs.avgWaiting);
    expect(rr.contextSwitches).toBe(fcfs.contextSwitches);
    expect(rr.preemptions).toBe(0);
    expect(rr.snapshots.map(view)).toEqual(fcfs.snapshots.map(view));
  };

  describe('quantum mayor que toda duración: RR = FCFS', () => {
    const big = 100;
    it.each([1, 2, 3])('caso clásico, %i núcleo(s)', (cores) => {
      sameAsFcfs(
        simulate(bigMemory('RR', cores, 40, big), classic),
        simulate(bigMemory('FCFS', cores), classic),
      );
    });
    it.each([1, 2, 6])('taller, %i núcleo(s), estática y dinámica', (cores) => {
      for (const mem of ['static', 'dynamic'] as const) {
        sameAsFcfs(
          simulate(taller('RR', cores, mem, big), tallerProcesses),
          simulate(taller('FCFS', cores, mem), tallerProcesses),
        );
      }
    });
  });

  describe('caso clásico con quantum 2 (calculado a mano)', () => {
    // A(llega 0, 5 ticks), B(1, 3), C(2, 1), D(3, 2); 1 núcleo.
    // t=2: llega C y A agota el quantum → listos [B, C, A] (C antes que A).
    // Secuencia: A 0–2, B 2–4, C 4–5, A 5–7, D 7–9, B 9–10, A 10–11.
    const procs: ProcessSpec[] = [
      { id: 'A', memory: 10, burst: 5, arrival: 0 },
      { id: 'B', memory: 10, burst: 3, arrival: 1 },
      { id: 'C', memory: 10, burst: 1, arrival: 2 },
      { id: 'D', memory: 10, burst: 2, arrival: 3 },
    ];
    const r = simulate(bigMemory('RR', 1, 40, 2), procs);

    it('secuencia en CPU', () => {
      const seq = r.snapshots.slice(0, 11).map((s) => s.running[0]);
      expect(seq).toEqual(['A', 'A', 'B', 'B', 'C', 'A', 'A', 'D', 'D', 'B', 'A']);
    });

    it('empate: lo que entra a listos en el mismo tick va antes que el expulsado', () => {
      expect(at(r, 2).ready).toEqual(['C', 'A']);
      expect(at(r, 4).ready).toEqual(['A', 'D', 'B']);
    });

    it('fines: A=11, B=10, C=5, D=9', () => {
      expect(finishOf(r)).toEqual({ A: 11, B: 10, C: 5, D: 9 });
    });

    it('retorno medio 29/4 = 7,25 y espera media 18/4 = 4,5', () => {
      expect(waitOf(r)).toEqual({ A: 6, B: 6, C: 2, D: 4 });
      expect(r.avgTurnaround).toBe(7.25);
      expect(r.avgWaiting).toBe(4.5);
    });

    it('6 cambios de contexto (A→B, B→C, C→A, A→D, D→B, B→A) y 3 expulsiones', () => {
      expect(r.contextSwitches).toBe(6);
      expect(r.preemptions).toBe(3);
    });

    it('A expulsado conserva su memoria mientras espera en listos', () => {
      for (const t of [2, 3, 4, 7, 8, 9]) {
        expect(at(r, t).partitions.some((p) => p.pid === 'A')).toBe(true);
      }
    });
  });

  it('taller con 6 núcleos: RR = FCFS', () => {
    const r = simulate(taller('RR', 6), tallerProcesses);
    sameAsFcfs(r, simulate(taller('FCFS', 6), tallerProcesses));
    expect(finishOf(r)).toEqual({ P1: 3, P2: 1, P3: 6, P4: 7, P5: 14, P6: 9 });
  });

  it('quantum agotado sin nadie en listos: sigue en su núcleo, sin cambio ni expulsión', () => {
    // Quantum 1: A agota en t=1 y t=2 sin nadie en listos; B llega en t=3.
    const r = simulate(bigMemory('RR', 1, 40, 1), [
      { id: 'A', memory: 10, burst: 5 },
      { id: 'B', memory: 10, burst: 1, arrival: 3 },
    ]);
    expect(r.snapshots.map((s) => s.running[0])).toEqual(['A', 'A', 'A', 'B', 'A', 'A', null]);
    expect(r.contextSwitches).toBe(2); // A→B, B→A
    expect(r.preemptions).toBe(1);
  });

  it('al seguir, el quantum se reinicia: B llega a mitad del quantum nuevo y espera a que se agote', () => {
    // Quantum 3: A agota en t=3 sin nadie en listos y empieza otro (t=3..5);
    // B llega en t=4 y entra en t=6.
    const r = simulate(bigMemory('RR', 1, 40, 3), [
      { id: 'A', memory: 10, burst: 8 },
      { id: 'B', memory: 10, burst: 1, arrival: 4 },
    ]);
    expect(at(r, 5).running).toEqual(['A']);
    expect(at(r, 6).running).toEqual(['B']);
    expect(r.preemptions).toBe(1);
  });

  it('cada núcleo lleva su propio quantum', () => {
    // A entra en t=0 y B en t=1: A agota en t=2, B en t=3.
    const r = simulate(bigMemory('RR', 2, 40, 2), [
      { id: 'A', memory: 10, burst: 4 },
      { id: 'B', memory: 10, burst: 4, arrival: 1 },
      { id: 'C', memory: 10, burst: 4, arrival: 1 },
      { id: 'D', memory: 10, burst: 4, arrival: 1 },
    ]);
    expect(at(r, 1).running).toEqual(['A', 'B']);
    expect(at(r, 2).running).toEqual(['C', 'B']);
    expect(at(r, 2).ready).toEqual(['D', 'A']);
    expect(at(r, 3).running).toEqual(['C', 'D']);
    expect(at(r, 3).ready).toEqual(['A', 'B']);
  });

  it('una llegada ocupa un núcleo ocioso antes que expulsar a nadie', () => {
    const r = simulate(bigMemory('RR', 2, 40, 2), [
      { id: 'A', memory: 10, burst: 5 },
      { id: 'B', memory: 10, burst: 1, arrival: 2 },
    ]);
    expect(at(r, 2).running).toEqual(['A', 'B']);
    expect(r.preemptions).toBe(0);
    expect(r.contextSwitches).toBe(0);
  });

  it('varios quantums agotados y menos listos: se expulsa por orden de núcleo y nadie migra', () => {
    const r = simulate(bigMemory('RR', 2, 40, 2), [
      { id: 'A', memory: 10, burst: 4 },
      { id: 'B', memory: 10, burst: 4 },
      { id: 'C', memory: 10, burst: 1, arrival: 2 },
    ]);
    expect(at(r, 2).running).toEqual(['C', 'B']);
    expect(at(r, 2).ready).toEqual(['A']);
    expect(at(r, 3).running).toEqual(['A', 'B']);
    expect(r.preemptions).toBe(1);
    expect(r.contextSwitches).toBe(2); // A→C, C→A
  });

  it('terminar justo al agotar el quantum no es expulsión', () => {
    const r = simulate(bigMemory('RR', 1, 40, 2), [
      { id: 'A', memory: 10, burst: 2 },
      { id: 'B', memory: 10, burst: 2 },
    ]);
    expect(r.preemptions).toBe(0);
    expect(r.contextSwitches).toBe(1);
  });
});
