import { describe, expect, it } from 'vitest';
import { simulate } from '../engine';
import type { SchedulerKind } from '../engine';
import { EXAMPLES } from './examples';
import { buildInput, tallerForm } from './model';
import type { FormState } from './model';

const example = (id: string) => {
  const ex = EXAMPLES.find((e) => e.id === id);
  if (!ex) throw new Error(`falta el ejemplo ${id}`);
  return ex;
};

const run = (form: FormState, scheduler?: SchedulerKind) => {
  const { config, processes } = buildInput(scheduler ? { ...form, scheduler } : form);
  return simulate(config, processes);
};

/** Formulario sin uid ni color, para comparar contenido. */
const plain = (f: FormState) => ({
  ...f,
  processes: f.processes.map(({ memory, duration, arrival }) => ({ memory, duration, arrival })),
});

/**
 * Cada prueba comprueba lo que dice la descripción del ejemplo: si el motor
 * cambia y la descripción deja de ser cierta, falla aquí.
 */
describe('ejemplos', () => {
  it('son cuatro, con título y descripción, y se simulan sin errores', () => {
    expect(EXAMPLES.map((e) => e.id)).toEqual([
      'taller',
      'fragmentacion-externa',
      'srtf-vs-fcfs',
      'round-robin',
    ]);
    for (const ex of EXAMPLES) {
      expect(ex.title).not.toBe('');
      expect(ex.description).not.toBe('');
      expect(() => run(ex.form)).not.toThrow();
    }
  });

  it('taller: es el caso de validación y da los valores del Excel en t = 2,1 s', () => {
    const ex = example('taller');
    expect(plain(ex.form)).toEqual(plain(tallerForm()));
    const s = run(ex.form).snapshots[21];
    expect([s.occupied, s.free, s.internalFrag, s.externalFrag]).toEqual([22, 14, 4, 0]);
    expect([s.occupiedPct, s.freePct, s.internalPct, s.externalPct]).toEqual([55, 35, 10, 0]);
  });

  it('fragmentación externa: 16k (40%) entre t = 0,4 y 0,9 s; P5 entra en t = 1 s', () => {
    const r = run(example('fragmentacion-externa').form);
    const withFe = r.snapshots.filter((s) => s.externalFrag > 0);
    expect(withFe.map((s) => s.tick)).toEqual([4, 5, 6, 7, 8, 9]);
    for (const s of withFe) {
      expect([s.externalFrag, s.externalPct]).toEqual([16, 40]);
      expect(s.memoryQueue).toEqual(['P5']);
      const holes = s.partitions.filter((p) => p.pid === null).map((p) => p.size);
      expect(holes).toEqual([8, 8]);
    }
    // Las direcciones son absolutas (el SO ocupa 0–10k): RamBar las muestra tal cual.
    expect(r.snapshots[5].partitions.map((p) => [p.key, p.start])).toEqual([
      ['hueco-0', 10],
      ['P2', 18],
      ['hueco-2', 24],
      ['P4', 32],
    ]);
    expect(r.processes.find((p) => p.id === 'P2')!.finish).toBe(10);
    expect(r.processes.find((p) => p.id === 'P5')!.admitted).toBe(10);
  });

  it('SRTF vs FCFS: retorno, espera, expulsiones y fin de P1', () => {
    const form = example('srtf-vs-fcfs').form;
    expect(form.scheduler).toBe('SRTF');
    expect(form.cores).toBe('1');
    const srtf = run(form);
    const fcfs = run(form, 'FCFS');
    expect([srtf.avgTurnaround, srtf.avgWaiting, srtf.preemptions]).toEqual([6.5, 2.25, 1]);
    expect([fcfs.avgTurnaround, fcfs.avgWaiting, fcfs.preemptions]).toEqual([11.5, 7.25, 0]);
    expect(srtf.processes[0].finish).toBe(17);
    expect(fcfs.processes[0].finish).toBe(10);
  });

  it('Round Robin: regla del empate en t = 0,2 s y quantum renovado sin cambio de contexto', () => {
    const form = example('round-robin').form;
    expect([form.scheduler, form.quantum, form.cores]).toEqual(['RR', '0.2', '1']);
    const r = run(form);
    // t = 0,2 s: P1 agota el quantum y P3 llega; P3 queda delante de P1.
    expect(r.snapshots[2].running).toEqual(['P2']);
    expect(r.snapshots[2].ready).toEqual(['P3', 'P1']);
    // Desde t = 1,1 s P1 está solo; en t = 1,3 s agota el quantum y sigue.
    for (const t of [11, 12, 13]) {
      expect(r.snapshots[t].running).toEqual(['P1']);
      expect(r.snapshots[t].ready).toEqual([]);
    }
    expect(r.processes[0].finish).toBe(14);
    expect([r.contextSwitches, r.preemptions]).toEqual([6, 4]);
  });
});
