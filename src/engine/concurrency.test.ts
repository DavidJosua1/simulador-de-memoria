import { describe, expect, it } from 'vitest';
import { createConcurrencyState, stepConcurrency } from './concurrency';
import type {
  PhilosophersVisual,
  ProducerConsumerVisual,
  ReadersWritersVisual,
  SmokersVisual,
} from './concurrency';

describe('motor de concurrencia', () => {
  it('fumadores: siempre hay a lo sumo un fumador activo y nunca excede 2 ingredientes en mesa', () => {
    let s = createConcurrencyState('smokers', 2026);
    for (let i = 0; i < 40; i++) {
      s = stepConcurrency(s);
      const vis = s.visual as SmokersVisual;
      expect(vis.tableIngredients.length === 0 || vis.tableIngredients.length === 2).toBe(true);
      const activeSmokers = s.actors.slice(1).filter((a) => a.status === 'running');
      expect(activeSmokers.length).toBeLessThanOrEqual(1);
    }
    const totalSmoked = s.actors.slice(1).reduce((acc, a) => acc + a.count, 0);
    expect(totalSmoked).toBeGreaterThan(0);
  });

  it('productor-consumidor: mantiene invariante empty + full = capacity', () => {
    let s = createConcurrencyState('producer-consumer', 42);
    for (let i = 0; i < 50; i++) {
      s = stepConcurrency(s);
      const vis = s.visual as ProducerConsumerVisual;
      const occupied = vis.slots.filter((x) => x !== null).length;
      const empty = s.semaphores.find((sem) => sem.name === 'empty')!.value;
      const full = s.semaphores.find((sem) => sem.name === 'full')!.value;
      expect(occupied).toBe(full);
      expect(empty + full).toBe(vis.capacity);
      expect(empty).toBeGreaterThanOrEqual(0);
      expect(full).toBeGreaterThanOrEqual(0);
    }
  });

  it('filósofos: dos filósofos vecinos nunca comen a la vez y cada tenedor tiene un solo dueño', () => {
    let s = createConcurrencyState('philosophers', 77);
    for (let i = 0; i < 50; i++) {
      s = stepConcurrency(s);
      const vis = s.visual as PhilosophersVisual;
      for (let f = 0; f < 5; f++) {
        const next = (f + 1) % 5;
        const bothEating = s.actors[f].status === 'running' && s.actors[next].status === 'running';
        expect(bothEating).toBe(false);
        if (s.actors[f].status === 'running') {
          expect(vis.forks[f].owner).toBe(s.actors[f].id);
          expect(vis.forks[next].owner).toBe(s.actors[f].id);
        }
      }
    }
  });

  it('lectores-escritores: nunca conviven un escritor activo con lectores activos', () => {
    let s = createConcurrencyState('readers-writers', 99);
    for (let i = 0; i < 50; i++) {
      s = stepConcurrency(s);
      const vis = s.visual as ReadersWritersVisual;
      if (vis.activeWriter !== null) {
        expect(vis.activeReaders.length).toBe(0);
      }
      const rc = s.semaphores.find((sem) => sem.name === 'readCount')!.value;
      expect(rc).toBe(vis.activeReaders.length);
    }
  });
});
