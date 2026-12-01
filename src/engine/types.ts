/** Algoritmo de ajuste: primer, mejor o peor ajuste. */
export type FitStrategy = 'first' | 'best' | 'worst';

/** Memoria estática (particiones fijas) o dinámica (corte y fusión de huecos). */
export type MemoryKind = 'static' | 'dynamic';

/**
 * Planificador de CPU: FCFS, SJF (no expulsivo), SRTF (expulsivo, menor tiempo
 * restante) o RR (Round Robin con quantum).
 */
export type SchedulerKind = 'FCFS' | 'SJF' | 'SRTF' | 'RR';

/** Proceso de entrada. Todos los tiempos en ticks enteros (1 tick = 0,1 s). */
export interface ProcessSpec {
  id: string;
  /** Memoria requerida en k. */
  memory: number;
  /** Duración de ráfaga en ticks. */
  burst: number;
  /** Tick de llegada (por defecto 0). */
  arrival?: number;
}

export interface SimConfig {
  /** Tamaño del SO en k. */
  osSize: number;
  /** Memoria libre (para procesos) en k. */
  freeMemory: number;
  /** Tipo de memoria (por defecto 'static'). */
  memory?: MemoryKind;
  /** Tamaños de las particiones fijas en k (deben sumar freeMemory). Solo en memoria estática. */
  partitions?: number[];
  fit: FitStrategy;
  scheduler: SchedulerKind;
  /** Número de núcleos (por defecto 1). */
  cores?: number;
  /** Quantum de Round Robin en ticks (entero ≥ 1). Obligatorio con RR; se ignora con los demás. */
  quantum?: number;
}

/**
 * Un bloque de memoria: una partición fija (estática) o un bloque de proceso /
 * hueco (dinámica).
 */
export interface PartitionState {
  /** Posición del bloque en orden de dirección (0 = el primero tras el SO). */
  id: number;
  /**
   * Identidad estable para la interfaz (p. ej. clave de animación):
   * - estática: `part-<id>` (la partición fija);
   * - dinámica: el pid si está ocupado, `hueco-<id>` si es un hueco.
   */
  key: string;
  start: number;
  size: number;
  pid: string | null;
  /** Memoria usada por el proceso asignado (0 si está libre). */
  used: number;
}

/**
 * Interfaz común de memoria. El simulador solo usa esta interfaz y no sabe si
 * la memoria es estática o dinámica.
 */
export interface Memory {
  /** Base de los porcentajes: SO + memoria libre. */
  readonly total: number;
  /** ¿Se puede asignar `size` ahora mismo con el ajuste configurado? */
  canFit(size: number): boolean;
  /** Asigna y devuelve el bloque del proceso, o null si no cabe. */
  allocate(pid: string, size: number): PartitionState | null;
  /** Libera la memoria de `pid`; lanza Error si no está en memoria. */
  free(pid: string): void;
  /** Bloques en orden de dirección. */
  partitions(): PartitionState[];
  /**
   * Métricas en k y %. `headSize` es la memoria de la cabeza de la cola de
   * admisión (si existe): F.E. = memoria libre total cuando la cabeza no cabe
   * en ningún bloque libre pero la suma de los libres sí la cubriría.
   */
  metrics(headSize?: number): MemoryMetrics;
}

export interface MemoryMetrics {
  /** Base de los porcentajes: SO + memoria libre. */
  total: number;
  occupied: number;
  free: number;
  internalFrag: number;
  externalFrag: number;
  occupiedPct: number;
  freePct: number;
  internalPct: number;
  externalPct: number;
}

export interface TickSnapshot extends MemoryMetrics {
  tick: number;
  /** Proceso en cada núcleo (null = ocioso). */
  running: (string | null)[];
  /** Cola de admisión a memoria (en orden FCFS). */
  memoryQueue: string[];
  /** Procesos en memoria esperando CPU. */
  ready: string[];
  partitions: PartitionState[];
}

export interface ProcessResult {
  id: string;
  arrival: number;
  burst: number;
  memory: number;
  /** Tick en que entró a memoria. */
  admitted: number;
  /** Tick en que obtuvo CPU por primera vez. */
  start: number;
  finish: number;
  turnaround: number;
  waiting: number;
}

export interface SimResult {
  snapshots: TickSnapshot[];
  processes: ProcessResult[];
  avgTurnaround: number;
  avgWaiting: number;
  /** Veces que un núcleo pasó directamente de un proceso A a otro B (la carga en un núcleo ocioso no cuenta). */
  contextSwitches: number;
  /** Veces que un proceso no terminado perdió la CPU (solo SRTF y RR). */
  preemptions: number;
  /** Tick final (todos terminados). */
  endTick: number;
}
