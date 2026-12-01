import type { SchedulerKind } from './types';

/**
 * Planificador de CPU sobre N núcleos: FCFS, SJF (no expulsivo), SRTF
 * (expulsivo, menor tiempo restante) o RR (Round Robin con quantum).
 *
 * El tiempo restante de cada proceso lo guarda el simulador; el planificador
 * lo consulta con `remainingOf(pid)`.
 */
export class CpuScheduler {
  /** Listos en orden de llegada a la cola (desempate FCFS). */
  private readonly readyQueue: string[] = [];
  private readonly cores: (string | null)[];
  /**
   * Proceso que dejó cada núcleo en este tick (terminó o fue expulsado).
   *
   * Regla del núcleo ocioso: un cambio de contexto solo se cuenta cuando un
   * núcleo pasa *directamente*, dentro del mismo tick, de un proceso A a otro
   * B ≠ A. Si el núcleo estaba ocioso (nunca tuvo proceso, o quedó libre en un
   * tick anterior y pasó al menos un tick sin nada), cargar un proceso es una
   * "primera carga" y no cuenta. Por eso este registro se borra al final de
   * cada `dispatch()`: un núcleo que no recibió proceso en el tick en que se
   * liberó queda ocioso y olvida a su último proceso.
   */
  private readonly leftCore: (string | null)[];
  /** RR: ticks que lleva el proceso actual de cada núcleo en su quantum. */
  private readonly used: number[];
  private switches = 0;
  private expulsions = 0;

  private readonly kind: SchedulerKind;
  private readonly remainingOf: (pid: string) => number;
  private readonly quantum: number;

  /** `quantum` (ticks) solo se usa con RR. */
  constructor(
    kind: SchedulerKind,
    coreCount: number,
    remainingOf: (pid: string) => number,
    quantum = Infinity,
  ) {
    this.kind = kind;
    this.remainingOf = remainingOf;
    this.quantum = quantum;
    this.cores = Array.from({ length: coreCount }, () => null);
    this.leftCore = Array.from({ length: coreCount }, () => null);
    this.used = Array.from({ length: coreCount }, () => 0);
  }

  /** Proceso admitido en memoria (o expulsado de la CPU): pasa a listos. */
  enqueue(pid: string): void {
    this.readyQueue.push(pid);
  }

  /** Libera el núcleo que ejecutaba `pid` (el proceso terminó). */
  release(pid: string): void {
    const c = this.cores.indexOf(pid);
    if (c < 0) throw new Error(`El proceso ${pid} no está en ningún núcleo.`);
    this.cores[c] = null;
    this.leftCore[c] = pid;
  }

  /**
   * Asigna procesos a los núcleos según la política y devuelve los procesos
   * que se cargaron en algún núcleo en este tick.
   */
  dispatch(): string[] {
    if (this.kind === 'SRTF') this.preempt();

    const started: string[] = [];
    for (let c = 0; c < this.cores.length; c++) {
      if (this.cores[c] !== null || this.readyQueue.length === 0) continue;
      started.push(this.load(c, this.readyQueue.splice(this.pickIndex(), 1)[0]));
    }
    if (this.kind === 'RR') started.push(...this.rotate());
    // Núcleos que no recibieron proceso quedan ociosos (ver `leftCore`).
    this.leftCore.fill(null);
    return started;
  }

  /** Carga `pid` en el núcleo `c` (cuenta cambio de contexto si corresponde). */
  private load(c: number, pid: string): string {
    const prev = this.leftCore[c];
    if (prev !== null && prev !== pid) this.switches++;
    this.cores[c] = pid;
    this.used[c] = 0;
    return pid;
  }

  /** Un tick ejecutado: avanza el contador de quantum de cada núcleo ocupado. */
  advance(): void {
    for (let c = 0; c < this.cores.length; c++) {
      if (this.cores[c] !== null) this.used[c]++;
    }
  }

  /**
   * RR, tras llenar los núcleos ociosos: de los núcleos con el quantum agotado
   * se expulsan k = min(agotados, listos), en orden de núcleo. Cada expulsado
   * va al final de listos (detrás de los que entraron a listos en este tick) y
   * en su lugar entra la cabeza de listos. Como solo se expulsan k, ningún
   * expulsado vuelve a cargarse en este tick. Un agotado que no se expulsa
   * (no había nadie más en listos) sigue en su núcleo con un quantum nuevo,
   * sin cambio de contexto ni expulsión.
   */
  private rotate(): string[] {
    const expired = this.cores.flatMap((pid, c) =>
      pid !== null && this.used[c] >= this.quantum ? [c] : [],
    );
    const k = Math.min(expired.length, this.readyQueue.length);
    const out = expired.slice(0, k);
    for (const c of out) {
      this.leftCore[c] = this.cores[c];
      this.readyQueue.push(this.cores[c]!);
      this.cores[c] = null;
      this.expulsions++;
    }
    const started = out.map((c) => this.load(c, this.readyQueue.shift()!));
    for (const c of expired.slice(k)) this.used[c] = 0;
    return started;
  }

  /** Índice en listos del próximo proceso a despachar. */
  private pickIndex(): number {
    if (this.kind === 'FCFS' || this.kind === 'RR') return 0;
    // SJF y SRTF: menor tiempo restante; empate → el que llegó antes a listos.
    let best = 0;
    for (let i = 1; i < this.readyQueue.length; i++) {
      if (this.remainingOf(this.readyQueue[i]) < this.remainingOf(this.readyQueue[best])) best = i;
    }
    return best;
  }

  /**
   * SRTF: entre los procesos en ejecución y los listos se quedan con CPU los N
   * de menor tiempo restante. Empates: primero el que ya está en ejecución
   * (un empate no expulsa), luego el orden en listos. Los expulsados liberan
   * su núcleo y vuelven al final de listos; los que siguen elegidos no migran.
   */
  private preempt(): void {
    const candidates = [
      ...this.cores.flatMap((pid, c) => (pid === null ? [] : [{ pid, running: true, order: c }])),
      ...this.readyQueue.map((pid, i) => ({ pid, running: false, order: i })),
    ];
    candidates.sort(
      (a, b) =>
        this.remainingOf(a.pid) - this.remainingOf(b.pid) ||
        Number(b.running) - Number(a.running) ||
        a.order - b.order,
    );
    const chosen = new Set(candidates.slice(0, this.cores.length).map((x) => x.pid));

    for (let c = 0; c < this.cores.length; c++) {
      const pid = this.cores[c];
      if (pid === null || chosen.has(pid)) continue;
      this.cores[c] = null;
      this.leftCore[c] = pid;
      this.readyQueue.push(pid);
      this.expulsions++;
    }
  }

  running(): (string | null)[] {
    return [...this.cores];
  }

  ready(): string[] {
    return [...this.readyQueue];
  }

  get contextSwitches(): number {
    return this.switches;
  }

  get preemptions(): number {
    return this.expulsions;
  }
}
