import type { FitStrategy, Memory, MemoryMetrics, PartitionState, SimConfig } from './types';

interface Block {
  start: number;
  size: number;
  pid: string | null;
  used: number;
}

/**
 * Índice del bloque libre elegido para `size` según el ajuste, o -1 si no cabe.
 * Los bloques deben venir en orden de dirección; ante empate gana el de menor
 * dirección.
 * - primer ajuste: el primero donde quepa;
 * - mejor ajuste: el más pequeño donde quepa;
 * - peor ajuste: el más grande donde quepa.
 */
function chooseBlock(blocks: readonly Block[], size: number, fit: FitStrategy): number {
  let chosen = -1;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.pid !== null || b.size < size) continue;
    if (fit === 'first') return i;
    if (
      chosen === -1 ||
      (fit === 'best' && b.size < blocks[chosen].size) ||
      (fit === 'worst' && b.size > blocks[chosen].size)
    ) {
      chosen = i;
    }
  }
  return chosen;
}

function checkFit(fit: FitStrategy): void {
  if (fit !== 'first' && fit !== 'best' && fit !== 'worst') {
    throw new Error(`Ajuste desconocido: '${String(fit)}'.`);
  }
}

/** Métricas comunes a ambas memorias, sobre SO + memoria libre. */
function computeMetrics(
  osSize: number,
  total: number,
  blocks: readonly Block[],
  canFit: (size: number) => boolean,
  headSize?: number,
): MemoryMetrics {
  let used = 0;
  let internalFrag = 0;
  let free = 0;
  for (const b of blocks) {
    if (b.pid === null) {
      free += b.size;
    } else {
      used += b.used;
      internalFrag += b.size - b.used;
    }
  }
  const occupied = osSize + used;
  const externalFrag =
    headSize !== undefined && !canFit(headSize) && free >= headSize ? free : 0;
  const pct = (k: number) => (k * 100) / total;
  return {
    total,
    occupied,
    free,
    internalFrag,
    externalFrag,
    occupiedPct: pct(occupied),
    freePct: pct(free),
    internalPct: pct(internalFrag),
    externalPct: pct(externalFrag),
  };
}

/** Memoria estática: particiones fijas que no se dividen ni se fusionan. */
export class StaticMemory implements Memory {
  readonly osSize: number;
  readonly fit: FitStrategy;
  readonly total: number;
  private readonly parts: Block[];

  constructor(osSize: number, sizes: number[], fit: FitStrategy) {
    checkFit(fit);
    this.osSize = osSize;
    this.fit = fit;
    let start = osSize;
    this.parts = sizes.map((size) => {
      const p: Block = { start, size, pid: null, used: 0 };
      start += size;
      return p;
    });
    this.total = start;
  }

  canFit(size: number): boolean {
    return chooseBlock(this.parts, size, this.fit) !== -1;
  }

  allocate(pid: string, size: number): PartitionState | null {
    const i = chooseBlock(this.parts, size, this.fit);
    if (i === -1) return null;
    this.parts[i].pid = pid;
    this.parts[i].used = size;
    return this.view(i);
  }

  free(pid: string): void {
    const p = this.parts.find((x) => x.pid === pid);
    if (!p) throw new Error(`El proceso ${pid} no está en memoria.`);
    p.pid = null;
    p.used = 0;
  }

  partitions(): PartitionState[] {
    return this.parts.map((_, i) => this.view(i));
  }

  metrics(headSize?: number): MemoryMetrics {
    return computeMetrics(this.osSize, this.total, this.parts, (s) => this.canFit(s), headSize);
  }

  private view(i: number): PartitionState {
    return { id: i, key: `part-${i}`, ...this.parts[i] };
  }
}

/**
 * Memoria dinámica: al asignar se corta un hueco (el proceso ocupa su inicio y
 * el resto queda como hueco); al liberar, el bloque se fusiona con los huecos
 * adyacentes. Sin compactación. La F.I. es siempre 0.
 */
export class DynamicMemory implements Memory {
  readonly osSize: number;
  readonly fit: FitStrategy;
  readonly total: number;
  /** Bloques contiguos en orden de dirección; nunca hay dos huecos seguidos. */
  private readonly blocks: Block[];

  constructor(osSize: number, freeMemory: number, fit: FitStrategy) {
    checkFit(fit);
    this.osSize = osSize;
    this.fit = fit;
    this.total = osSize + freeMemory;
    this.blocks = freeMemory > 0 ? [{ start: osSize, size: freeMemory, pid: null, used: 0 }] : [];
  }

  canFit(size: number): boolean {
    return chooseBlock(this.blocks, size, this.fit) !== -1;
  }

  allocate(pid: string, size: number): PartitionState | null {
    const i = chooseBlock(this.blocks, size, this.fit);
    if (i === -1) return null;
    const hole = this.blocks[i];
    const rest = hole.size - size;
    // Corte: el proceso ocupa el inicio del hueco; el sobrante queda como hueco.
    this.blocks[i] = { start: hole.start, size, pid, used: size };
    if (rest > 0) {
      this.blocks.splice(i + 1, 0, { start: hole.start + size, size: rest, pid: null, used: 0 });
    }
    return this.view(i);
  }

  free(pid: string): void {
    const i = this.blocks.findIndex((b) => b.pid === pid);
    if (i === -1) throw new Error(`El proceso ${pid} no está en memoria.`);
    const b = this.blocks[i];
    b.pid = null;
    b.used = 0;
    // Fusión con el hueco de la derecha.
    const right = this.blocks[i + 1];
    if (right && right.pid === null) {
      b.size += right.size;
      this.blocks.splice(i + 1, 1);
    }
    // Fusión con el hueco de la izquierda.
    const left = this.blocks[i - 1];
    if (left && left.pid === null) {
      left.size += b.size;
      this.blocks.splice(i, 1);
    }
  }

  partitions(): PartitionState[] {
    return this.blocks.map((_, i) => this.view(i));
  }

  metrics(headSize?: number): MemoryMetrics {
    return computeMetrics(this.osSize, this.total, this.blocks, (s) => this.canFit(s), headSize);
  }

  /** Ocupados se identifican por pid; los huecos, por su posición. */
  private view(i: number): PartitionState {
    const b = this.blocks[i];
    return { id: i, key: b.pid ?? `hueco-${i}`, ...b };
  }
}

/** Crea la memoria configurada. El simulador solo ve la interfaz `Memory`. */
export function createMemory(config: SimConfig): Memory {
  if ((config.memory ?? 'static') === 'dynamic') {
    return new DynamicMemory(config.osSize, config.freeMemory, config.fit);
  }
  return new StaticMemory(config.osSize, config.partitions ?? [], config.fit);
}
