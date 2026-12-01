import { createMemory } from './memory';
import { CpuScheduler } from './scheduler';
import type { ProcessResult, ProcessSpec, SimConfig, SimResult, TickSnapshot } from './types';

/** Convierte segundos a ticks (1 tick = 0,1 s). Usar solo en la entrada. */
export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * 10);
}

const isInt = (n: number) => Number.isInteger(n);

/** Valida configuración y procesos; lanza Error con un mensaje claro. */
export function validate(config: SimConfig, processes: ProcessSpec[]): void {
  const cores = config.cores ?? 1;
  if (!isInt(config.osSize) || config.osSize < 0) {
    throw new Error('El tamaño del SO debe ser un entero ≥ 0.');
  }
  if (!isInt(cores) || cores < 1) throw new Error('Debe haber al menos 1 núcleo.');
  if (!['first', 'best', 'worst'].includes(config.fit)) {
    throw new Error(`Ajuste desconocido: '${String(config.fit)}'.`);
  }
  if (!['FCFS', 'SJF', 'SRTF', 'RR'].includes(config.scheduler)) {
    throw new Error(`Planificador desconocido: '${String(config.scheduler)}'.`);
  }
  if (config.scheduler === 'RR') {
    const q = config.quantum;
    if (typeof q !== 'number' || !isInt(q) || q < 1) {
      throw new Error('El quantum debe ser un entero de ticks ≥ 1.');
    }
  }
  const kind = config.memory ?? 'static';
  if (kind !== 'static' && kind !== 'dynamic') {
    throw new Error(`Tipo de memoria desconocido: '${String(kind)}'.`);
  }
  if (!isInt(config.freeMemory) || config.freeMemory <= 0) {
    throw new Error('La memoria libre debe ser un entero > 0.');
  }

  // Bloque más grande que podría llegar a existir.
  let largest = config.freeMemory;
  let limitMsg = 'la memoria libre es de';
  if (kind === 'static') {
    const parts = config.partitions ?? [];
    if (parts.length === 0) throw new Error('Debe haber al menos una partición.');
    for (const s of parts) {
      if (!isInt(s) || s <= 0) throw new Error('Cada partición debe ser un entero > 0.');
    }
    const sum = parts.reduce((a, b) => a + b, 0);
    if (sum !== config.freeMemory) {
      throw new Error(
        `Las particiones suman ${sum}k pero la memoria libre es ${config.freeMemory}k.`,
      );
    }
    largest = Math.max(...parts);
    limitMsg = 'la partición más grande es de';
  }

  const ids = new Set<string>();
  for (const p of processes) {
    if (ids.has(p.id)) throw new Error(`Id de proceso repetido: ${p.id}.`);
    ids.add(p.id);
    if (!isInt(p.memory) || p.memory <= 0) {
      throw new Error(`${p.id}: la memoria debe ser un entero > 0.`);
    }
    if (!isInt(p.burst) || p.burst <= 0) {
      throw new Error(`${p.id}: la duración debe ser un entero de ticks > 0.`);
    }
    const arrival = p.arrival ?? 0;
    if (!isInt(arrival) || arrival < 0) {
      throw new Error(`${p.id}: la llegada debe ser un entero de ticks ≥ 0.`);
    }
    if (p.memory > largest) {
      throw new Error(
        `${p.id}: requiere ${p.memory}k y ${limitMsg} ${largest}k.`,
      );
    }
  }
}

interface ProcState {
  spec: Required<ProcessSpec>;
  remaining: number;
  admitted: number;
  start: number;
  finish: number;
}

/**
 * Simula tick a tick. Orden dentro de cada tick t:
 * 1. terminan los procesos sin ráfaga restante (liberan CPU y memoria);
 * 2. llegan los procesos con arrival = t;
 * 3. admisión FCFS estricta a memoria;
 * 4. despacho según el planificador (en SRTF y RR aquí se expulsa; el
 *    expulsado conserva su memoria hasta terminar);
 * 5. snapshot de métricas del instante t;
 * 6. se ejecuta 1 tick en cada núcleo ocupado (y avanza su contador de quantum).
 */
export function simulate(config: SimConfig, processes: ProcessSpec[]): SimResult {
  validate(config, processes);

  const memory = createMemory(config);
  const procs = new Map<string, ProcState>();
  const cpu = new CpuScheduler(
    config.scheduler,
    config.cores ?? 1,
    (pid) => procs.get(pid)!.remaining,
    config.quantum,
  );

  for (const p of processes) {
    procs.set(p.id, {
      spec: { ...p, arrival: p.arrival ?? 0 },
      remaining: p.burst,
      admitted: -1,
      start: -1,
      finish: -1,
    });
  }
  // Orden de llegada estable: por tick y, a igual tick, por orden de entrada.
  const arrivals = [...procs.values()].sort((a, b) => a.spec.arrival - b.spec.arrival);

  const memoryQueue: ProcState[] = [];
  const snapshots: TickSnapshot[] = [];
  let finished = 0;
  let nextArrival = 0;

  for (let t = 0; ; t++) {
    // 1. Terminaciones.
    for (const pid of cpu.running()) {
      if (pid === null) continue;
      const st = procs.get(pid)!;
      if (st.remaining === 0) {
        st.finish = t;
        cpu.release(pid);
        memory.free(pid);
        finished++;
      }
    }

    // 2. Llegadas.
    while (nextArrival < arrivals.length && arrivals[nextArrival].spec.arrival === t) {
      memoryQueue.push(arrivals[nextArrival++]);
    }

    // 3. Admisión FCFS estricta: si la cabeza no cabe, nadie pasa.
    while (memoryQueue.length > 0) {
      const head = memoryQueue[0];
      if (memory.allocate(head.spec.id, head.spec.memory) === null) break;
      memoryQueue.shift();
      head.admitted = t;
      cpu.enqueue(head.spec.id);
    }

    // 4. Despacho.
    for (const pid of cpu.dispatch()) {
      const st = procs.get(pid)!;
      if (st.start < 0) st.start = t; // primera vez en CPU
    }

    // 5. Snapshot.
    snapshots.push({
      tick: t,
      ...memory.metrics(memoryQueue[0]?.spec.memory),
      running: cpu.running(),
      memoryQueue: memoryQueue.map((p) => p.spec.id),
      ready: cpu.ready(),
      partitions: memory.partitions(),
    });

    if (finished === procs.size) break;

    // 6. Ejecución.
    for (const pid of cpu.running()) {
      if (pid !== null) procs.get(pid)!.remaining--;
    }
    cpu.advance();
  }

  const results: ProcessResult[] = processes.map((p) => {
    const st = procs.get(p.id)!;
    const turnaround = st.finish - st.spec.arrival;
    return {
      id: p.id,
      arrival: st.spec.arrival,
      burst: p.burst,
      memory: p.memory,
      admitted: st.admitted,
      start: st.start,
      finish: st.finish,
      turnaround,
      waiting: turnaround - p.burst,
    };
  });
  const n = results.length || 1;

  return {
    snapshots,
    processes: results,
    avgTurnaround: results.reduce((s, r) => s + r.turnaround, 0) / n,
    avgWaiting: results.reduce((s, r) => s + r.waiting, 0) / n,
    contextSwitches: cpu.contextSwitches,
    preemptions: cpu.preemptions,
    endTick: snapshots[snapshots.length - 1].tick,
  };
}
