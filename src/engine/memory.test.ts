import { describe, expect, it } from 'vitest';
import { createMemory, DynamicMemory, StaticMemory } from './memory';
import type { Memory } from './types';

describe('StaticMemory (peor ajuste)', () => {
  it('elige la partición libre más grande donde quepa', () => {
    const m = new StaticMemory(10, [4, 10, 16], 'worst');
    expect(m.allocate('A', 2)?.size).toBe(16);
    expect(m.allocate('B', 2)?.size).toBe(10);
    expect(m.allocate('C', 2)?.size).toBe(4);
    expect(m.allocate('D', 1)).toBeNull();
  });

  it('desempata por la partición de menor id', () => {
    const m = new StaticMemory(0, [8, 8], 'worst');
    expect(m.allocate('A', 3)?.id).toBe(0);
  });

  it('las particiones empiezan después del SO', () => {
    const m = new StaticMemory(10, [4, 10, 16], 'worst');
    expect(m.partitions().map((p) => p.start)).toEqual([10, 14, 24]);
  });

  it('free libera la partición', () => {
    const m = new StaticMemory(10, [4, 10, 16], 'worst');
    m.allocate('A', 12);
    expect(m.metrics()).toMatchObject({ occupied: 22, free: 14, internalFrag: 4 });
    m.free('A');
    expect(m.metrics()).toMatchObject({ occupied: 10, free: 30, internalFrag: 0 });
    expect(() => m.free('A')).toThrow();
  });

  it('F.E. > 0 cuando la cabeza no cabe en ninguna partición libre pero la suma sí', () => {
    const m = new StaticMemory(0, [5, 5, 10], 'worst');
    m.allocate('A', 10); // ocupa la de 10k
    const met = m.metrics(8); // cabeza de 8k: libres 5+5 = 10 ≥ 8, pero ninguna sola sirve
    expect(met.externalFrag).toBe(10);
    expect(met.externalPct).toBe(50);
  });

  it('F.E. = 0 si la cabeza cabe, si no hay cabeza o si la suma libre no alcanza', () => {
    const m = new StaticMemory(0, [5, 5, 10], 'worst');
    m.allocate('A', 10);
    expect(m.metrics(4).externalFrag).toBe(0);
    expect(m.metrics().externalFrag).toBe(0);
    expect(m.metrics(11).externalFrag).toBe(0);
  });

  it('las particiones se identifican por posición (part-<id>)', () => {
    const m = new StaticMemory(10, [4, 10, 16], 'worst');
    m.allocate('A', 3);
    expect(m.partitions().map((p) => p.key)).toEqual(['part-0', 'part-1', 'part-2']);
  });
});

describe('StaticMemory: primer y mejor ajuste', () => {
  // Particiones 10/4/16; un proceso de 3k cabe en todas.
  it.each([
    ['first', 0, 10],
    ['best', 1, 4],
    ['worst', 2, 16],
  ] as const)('%s elige la partición %i (%ik)', (fit, id, size) => {
    const m = new StaticMemory(0, [10, 4, 16], fit);
    expect(m.allocate('A', 3)).toMatchObject({ id, size, pid: 'A', used: 3 });
  });

  it('primer ajuste salta las particiones ocupadas o demasiado chicas', () => {
    const m = new StaticMemory(0, [10, 4, 16], 'first');
    expect(m.allocate('A', 3)?.id).toBe(0);
    expect(m.allocate('B', 3)?.id).toBe(1);
    expect(m.allocate('C', 12)?.id).toBe(2);
    expect(m.allocate('D', 1)).toBeNull();
  });

  it('mejor ajuste: la más pequeña donde quepa; empate → menor id', () => {
    const m = new StaticMemory(0, [6, 4, 4, 16], 'best');
    expect(m.allocate('A', 5)?.id).toBe(0);
    expect(m.allocate('B', 2)?.id).toBe(1);
    expect(m.allocate('C', 2)?.id).toBe(2);
    expect(m.allocate('D', 2)?.id).toBe(3);
  });

  it('F.I. con mejor ajuste en el caso del taller: 12k en 16k → 4k', () => {
    const m = new StaticMemory(10, [4, 10, 16], 'best');
    m.allocate('A', 12);
    expect(m.metrics()).toMatchObject({ occupied: 22, free: 14, internalFrag: 4 });
  });
});

describe('DynamicMemory: corte de huecos', () => {
  it('empieza con un único hueco tras el SO', () => {
    const m = new DynamicMemory(10, 30, 'first');
    expect(m.partitions()).toEqual([
      { id: 0, key: 'hueco-0', start: 10, size: 30, pid: null, used: 0 },
    ]);
  });

  it('el proceso ocupa el inicio del hueco y el sobrante queda como hueco', () => {
    const m = new DynamicMemory(10, 30, 'first');
    expect(m.allocate('A', 8)).toMatchObject({ key: 'A', start: 10, size: 8, used: 8 });
    expect(m.partitions()).toEqual([
      { id: 0, key: 'A', start: 10, size: 8, pid: 'A', used: 8 },
      { id: 1, key: 'hueco-1', start: 18, size: 22, pid: null, used: 0 },
    ]);
  });

  it('si el proceso llena el hueco justo, no queda hueco de 0k', () => {
    const m = new DynamicMemory(0, 30, 'first');
    m.allocate('A', 10);
    m.allocate('B', 20);
    expect(m.partitions().map((p) => p.key)).toEqual(['A', 'B']);
    expect(m.allocate('C', 1)).toBeNull();
  });

  it('no hay fragmentación interna', () => {
    const m = new DynamicMemory(10, 30, 'worst');
    m.allocate('A', 12);
    m.allocate('B', 7);
    expect(m.metrics()).toMatchObject({ occupied: 29, free: 11, internalFrag: 0 });
  });
});

describe('DynamicMemory: fusión al liberar', () => {
  /** Llena 30k con A/B/C de 10k (huecos agotados). */
  const abc = () => {
    const m = new DynamicMemory(0, 30, 'first');
    m.allocate('A', 10);
    m.allocate('B', 10);
    m.allocate('C', 10);
    return m;
  };
  const layout = (m: DynamicMemory) =>
    m.partitions().map((p) => `${p.key}@${p.start}+${p.size}`);

  it('sin huecos vecinos: el bloque solo se vuelve hueco', () => {
    const m = abc();
    m.free('B');
    expect(layout(m)).toEqual(['A@0+10', 'hueco-1@10+10', 'C@20+10']);
  });

  it('fusiona con el hueco de la derecha', () => {
    const m = abc();
    m.free('B');
    m.free('A');
    expect(layout(m)).toEqual(['hueco-0@0+20', 'C@20+10']);
  });

  it('fusiona con el hueco de la izquierda', () => {
    const m = abc();
    m.free('B');
    m.free('C');
    expect(layout(m)).toEqual(['A@0+10', 'hueco-1@10+20']);
  });

  it('fusiona con ambos lados en un solo hueco', () => {
    const m = abc();
    m.free('A');
    m.free('C');
    expect(layout(m)).toEqual(['hueco-0@0+10', 'B@10+10', 'hueco-2@20+10']);
    m.free('B');
    expect(layout(m)).toEqual(['hueco-0@0+30']);
    expect(m.allocate('D', 30)?.start).toBe(0);
  });

  it('liberar un pid ausente lanza error', () => {
    const m = abc();
    m.free('A');
    expect(() => m.free('A')).toThrow(/no está en memoria/);
  });
});

describe('DynamicMemory: ajustes y fragmentación externa', () => {
  /**
   * Huecos de 8k@0, 5k@9 y 12k@15 separados por procesos (40k en total).
   * Al llenar en secuencia solo existe un hueco, así que todo ajuste da la
   * misma disposición.
   */
  const fragmented = (fit: 'first' | 'best' | 'worst') => {
    const m = new DynamicMemory(0, 40, fit);
    const seq = [['h1', 8], ['X', 1], ['h2', 5], ['Y', 1], ['h3', 12], ['Z', 13]] as const;
    for (const [pid, size] of seq) m.allocate(pid, size);
    m.free('h1');
    m.free('h2');
    m.free('h3');
    return m;
  };

  it('el estado de partida tiene los huecos esperados', () => {
    const m = fragmented('first');
    expect(m.partitions().filter((p) => p.pid === null).map((p) => [p.start, p.size])).toEqual([
      [0, 8],
      [9, 5],
      [15, 12],
    ]);
  });

  it.each([
    ['first', 0],
    ['best', 9],
    ['worst', 15],
  ] as const)('%s ubica un proceso de 4k en la dirección %i', (fit, start) => {
    expect(fragmented(fit).allocate('P', 4)?.start).toBe(start);
  });

  it('F.E. = libre total si la cabeza no cabe en ningún hueco pero la suma sí', () => {
    const m = fragmented('first');
    const met = m.metrics(13); // huecos 8+5+12 = 25k ≥ 13k, pero ninguno sirve
    expect(met.free).toBe(25);
    expect(met.externalFrag).toBe(25);
    expect(met.externalPct).toBe(62.5);
  });

  it('F.E. = 0 si la cabeza cabe, si no hay cabeza o si la suma libre no alcanza', () => {
    const m = fragmented('first');
    expect(m.metrics(12).externalFrag).toBe(0);
    expect(m.metrics().externalFrag).toBe(0);
    expect(m.metrics(26).externalFrag).toBe(0);
  });
});

describe.each([
  ['StaticMemory', () => new StaticMemory(10, [4, 10, 16], 'first')],
  ['DynamicMemory', () => new DynamicMemory(10, 30, 'first')],
] as const)('interfaz Memory común: %s', (_name, make) => {
  it('allocate / free / canFit / metrics / partitions', () => {
    const m: Memory = make();
    expect(m.total).toBe(40);
    expect(m.canFit(31)).toBe(false);
    expect(m.allocate('X', 31)).toBeNull();

    const b = m.allocate('A', 4);
    expect(b).toMatchObject({ pid: 'A', used: 4, start: 10 });
    expect(m.partitions().filter((p) => p.pid === 'A')).toHaveLength(1);
    expect(m.metrics().occupied).toBe(14);

    m.free('A');
    expect(m.metrics()).toMatchObject({ occupied: 10, free: 30, internalFrag: 0, externalFrag: 0 });
    expect(() => m.free('A')).toThrow();
  });

  it('los bloques cubren la memoria libre de forma contigua', () => {
    const m: Memory = make();
    m.allocate('A', 3);
    m.allocate('B', 9);
    const ps = m.partitions();
    expect(ps.reduce((s, p) => s + p.size, 0)).toBe(30);
    ps.forEach((p, i) => expect(p.start).toBe(i === 0 ? 10 : ps[i - 1].start + ps[i - 1].size));
  });
});

describe('createMemory', () => {
  const base = { osSize: 10, freeMemory: 30, fit: 'worst', scheduler: 'FCFS' } as const;
  it("por defecto crea memoria estática; con memory: 'dynamic', dinámica", () => {
    expect(createMemory({ ...base, partitions: [4, 10, 16] })).toBeInstanceOf(StaticMemory);
    expect(createMemory({ ...base, memory: 'dynamic' })).toBeInstanceOf(DynamicMemory);
  });
});
