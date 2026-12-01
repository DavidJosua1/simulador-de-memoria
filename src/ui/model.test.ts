import { describe, expect, it } from 'vitest';
import { simulate } from '../engine';
import { buildInput, newRow, tallerForm } from './model';

describe('buildInput', () => {
  it('convierte el caso del taller a ticks enteros', () => {
    const { config, processes } = buildInput(tallerForm());
    expect(config).toEqual({
      scheduler: 'FCFS',
      memory: 'static',
      fit: 'worst',
      cores: 1,
      osSize: 10,
      freeMemory: 30,
      partitions: [4, 10, 16],
    });
    expect(processes.map((p) => p.id)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
    expect(processes.map((p) => p.burst)).toEqual([3, 1, 5, 4, 8, 2]);
    expect(processes.every((p) => p.arrival === 0)).toBe(true);
  });

  it('el taller da los valores del Excel en t=21', () => {
    const { config, processes } = buildInput(tallerForm());
    const s = simulate(config, processes).snapshots[21];
    expect([s.occupied, s.free, s.internalFrag, s.externalFrag]).toEqual([22, 14, 4, 0]);
    expect([s.occupiedPct, s.freePct, s.internalPct, s.externalPct]).toEqual([55, 35, 10, 0]);
  });

  it('con RR envía el quantum en ticks; con otro planificador no lo envía', () => {
    const rr = { ...tallerForm(), scheduler: 'RR' as const, quantum: '0,2' };
    expect(buildInput(rr).config.quantum).toBe(2);
    expect(buildInput({ ...tallerForm(), quantum: 'abc' }).config.quantum).toBeUndefined();
  });

  it('con RR rechaza un quantum que no es múltiplo de 0,1 s; uno de 0 lo rechaza el motor', () => {
    const rr = { ...tallerForm(), scheduler: 'RR' as const };
    expect(() => buildInput({ ...rr, quantum: '0.15' })).toThrow('El quantum debe ser múltiplo de 0,1 s.');
    const { config, processes } = buildInput({ ...rr, quantum: '0' });
    expect(() => simulate(config, processes)).toThrow('El quantum debe ser un entero de ticks ≥ 1.');
  });

  it('acepta coma decimal', () => {
    const form = { ...tallerForm(), processes: [newRow([], '4', '0,3', '1,5')] };
    expect(buildInput(form).processes[0]).toMatchObject({ burst: 3, arrival: 15 });
  });

  it('en memoria dinámica no envía particiones', () => {
    const form = { ...tallerForm(), memory: 'dynamic' as const };
    expect(buildInput(form).config.partitions).toBeUndefined();
  });

  it('rechaza campos que no son números', () => {
    const form = { ...tallerForm(), processes: [newRow([], '4', 'abc')] };
    expect(() => buildInput(form)).toThrow('P1: la duración no es un número.');
    expect(() => buildInput({ ...tallerForm(), osSize: '' })).toThrow('El tamaño del SO no es un número.');
  });

  it('borrar una fila no cambia el color de las demás; una fila nueva reutiliza el color libre', () => {
    const rows = tallerForm().processes;
    expect(rows.map((r) => r.color)).toEqual([0, 1, 2, 3, 4, 5]);
    const sinP2 = rows.filter((_, i) => i !== 1);
    expect(sinP2.map((r) => r.color)).toEqual([0, 2, 3, 4, 5]);
    expect(newRow(sinP2).color).toBe(1);
  });

  it('rechaza tiempos que no son múltiplo de 0,1 s', () => {
    const form = { ...tallerForm(), processes: [newRow([], '4', '0.15')] };
    expect(() => buildInput(form)).toThrow('P1: la duración debe ser múltiplo de 0,1 s.');
  });
});
