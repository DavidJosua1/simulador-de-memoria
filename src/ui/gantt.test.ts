import { describe, expect, it } from 'vitest';
import { simulate } from '../engine';
import { ganttSegments } from './gantt';
import { buildInput, tallerForm } from './model';

const strip = (rows: ReturnType<typeof ganttSegments>) =>
  rows.map((row) => row.map((s) => [s.pid, s.from, s.to]));

describe('ganttSegments', () => {
  it('taller con 1 núcleo: un tramo por proceso, en orden FCFS', () => {
    const { config, processes } = buildInput(tallerForm());
    const rows = ganttSegments(simulate(config, processes).snapshots);
    expect(strip(rows)).toEqual([
      [
        ['P1', 0, 3],
        ['P2', 3, 4],
        ['P3', 4, 9],
        ['P4', 9, 13],
        ['P5', 13, 21],
        ['P6', 21, 23],
      ],
    ]);
  });

  it('deja huecos cuando el núcleo está ocioso', () => {
    const r = simulate(
      { osSize: 0, freeMemory: 10, memory: 'dynamic', fit: 'first', scheduler: 'FCFS', cores: 2 },
      [
        { id: 'A', memory: 2, burst: 2, arrival: 0 },
        { id: 'B', memory: 2, burst: 1, arrival: 4 },
      ],
    );
    expect(strip(ganttSegments(r.snapshots))).toEqual([[['A', 0, 2], ['B', 4, 5]], []]);
  });

  it('SRTF parte el tramo del proceso expulsado', () => {
    const r = simulate(
      { osSize: 0, freeMemory: 10, memory: 'dynamic', fit: 'first', scheduler: 'SRTF', cores: 1 },
      [
        { id: 'A', memory: 2, burst: 5, arrival: 0 },
        { id: 'B', memory: 2, burst: 1, arrival: 2 },
      ],
    );
    expect(strip(ganttSegments(r.snapshots))).toEqual([[['A', 0, 2], ['B', 2, 3], ['A', 3, 6]]]);
  });
});
