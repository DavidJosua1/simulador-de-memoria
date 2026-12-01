export type ConcurrencyProblem =
  | 'smokers'
  | 'producer-consumer'
  | 'philosophers'
  | 'readers-writers';

export type ActorStatus = 'waiting' | 'running' | 'blocked' | 'finished';

export type LogLevel = 'info' | 'success' | 'warn' | 'danger';

export interface ConcurrencyActor {
  id: string;
  name: string;
  role: string;
  status: ActorStatus;
  detail: string;
  count: number;
  accent: string;
}

export interface SemaphoreIndicator {
  name: string;
  value: number;
  kind: 'mutex' | 'semaphore' | 'counter';
  locked: boolean;
}

export interface ConcurrencyLogEntry {
  id: number;
  tick: number;
  level: LogLevel;
  actor: string;
  message: string;
}

export interface SmokersVisual {
  kind: 'smokers';
  tableIngredients: ('Tabaco' | 'Papel' | 'Fósforos')[];
  activeSmokerId: string | null;
  agentState: 'placing' | 'waiting';
}

export interface ProducerConsumerVisual {
  kind: 'producer-consumer';
  capacity: number;
  slots: (string | null)[];
  producedTotal: number;
  consumedTotal: number;
}

export interface PhilosophersVisual {
  kind: 'philosophers';
  forks: { id: number; owner: string | null }[];
}

export interface ReadersWritersVisual {
  kind: 'readers-writers';
  activeReaders: string[];
  activeWriter: string | null;
  dbVersion: number;
  waitingWriters: number;
}

export type ConcurrencyVisual =
  | SmokersVisual
  | ProducerConsumerVisual
  | PhilosophersVisual
  | ReadersWritersVisual;

export interface ConcurrencyState {
  problem: ConcurrencyProblem;
  tick: number;
  seed: number;
  rngState: number;
  actors: ConcurrencyActor[];
  semaphores: SemaphoreIndicator[];
  visual: ConcurrencyVisual;
  logs: ConcurrencyLogEntry[];
  nextLogId: number;
  internal: Record<string, number>;
}

/** Generador determinista Mulberry32 (sin Math.random, igual que el resto del motor). */
function nextRand(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, nextState];
}

function appendLog(
  logs: ConcurrencyLogEntry[],
  nextLogId: number,
  tick: number,
  level: LogLevel,
  actor: string,
  message: string,
): { logs: ConcurrencyLogEntry[]; nextLogId: number } {
  const entry: ConcurrencyLogEntry = { id: nextLogId, tick, level, actor, message };
  const merged = [...logs, entry];
  return {
    logs: merged.length > 80 ? merged.slice(merged.length - 80) : merged,
    nextLogId: nextLogId + 1,
  };
}

export function createConcurrencyState(
  problem: ConcurrencyProblem,
  seed = 2026,
): ConcurrencyState {
  if (problem === 'smokers') {
    return {
      problem,
      tick: 0,
      seed,
      rngState: seed,
      actors: [
        {
          id: 'agent',
          name: 'Agente',
          role: 'Proveedor',
          status: 'waiting',
          detail: 'Listo para colocar 2 ingredientes',
          count: 0,
          accent: '#38BDF8',
        },
        {
          id: 's-tabaco',
          name: 'Fumador 1',
          role: 'Tiene Tabaco',
          status: 'waiting',
          detail: 'Espera Papel + Fósforos',
          count: 0,
          accent: '#34D399',
        },
        {
          id: 's-papel',
          name: 'Fumador 2',
          role: 'Tiene Papel',
          status: 'waiting',
          detail: 'Espera Tabaco + Fósforos',
          count: 0,
          accent: '#A78BFA',
        },
        {
          id: 's-fosforos',
          name: 'Fumador 3',
          role: 'Tiene Fósforos',
          status: 'waiting',
          detail: 'Espera Tabaco + Papel',
          count: 0,
          accent: '#FBBF24',
        },
      ],
      semaphores: [
        { name: 'agentSem', value: 1, kind: 'semaphore', locked: false },
        { name: 'semTabaco', value: 0, kind: 'semaphore', locked: true },
        { name: 'semPapel', value: 0, kind: 'semaphore', locked: true },
        { name: 'semFosforos', value: 0, kind: 'semaphore', locked: true },
        { name: 'mutexMesa', value: 1, kind: 'mutex', locked: false },
      ],
      visual: {
        kind: 'smokers',
        tableIngredients: [],
        activeSmokerId: null,
        agentState: 'waiting',
      },
      logs: [
        {
          id: 1,
          tick: 0,
          level: 'info',
          actor: 'Sistema',
          message: 'Problema de Fumadores iniciado. Mesa vacía y agentSem = 1.',
        },
      ],
      nextLogId: 2,
      internal: { phase: 0, activeIdx: -1, remainingSmoke: 0 },
    };
  }

  if (problem === 'producer-consumer') {
    const capacity = 6;
    return {
      problem,
      tick: 0,
      seed,
      rngState: seed,
      actors: [
        {
          id: 'P1',
          name: 'Productor 1',
          role: 'Productor',
          status: 'waiting',
          detail: 'Listo para producir',
          count: 0,
          accent: '#38BDF8',
        },
        {
          id: 'P2',
          name: 'Productor 2',
          role: 'Productor',
          status: 'waiting',
          detail: 'Listo para producir',
          count: 0,
          accent: '#34D399',
        },
        {
          id: 'C1',
          name: 'Consumidor 1',
          role: 'Consumidor',
          status: 'blocked',
          detail: 'Bloqueado: búfer vacío',
          count: 0,
          accent: '#FBBF24',
        },
        {
          id: 'C2',
          name: 'Consumidor 2',
          role: 'Consumidor',
          status: 'blocked',
          detail: 'Bloqueado: búfer vacío',
          count: 0,
          accent: '#F472B6',
        },
      ],
      semaphores: [
        { name: 'empty', value: capacity, kind: 'semaphore', locked: false },
        { name: 'full', value: 0, kind: 'semaphore', locked: true },
        { name: 'mutex', value: 1, kind: 'mutex', locked: false },
      ],
      visual: {
        kind: 'producer-consumer',
        capacity,
        slots: Array.from({ length: capacity }, () => null),
        producedTotal: 0,
        consumedTotal: 0,
      },
      logs: [
        {
          id: 1,
          tick: 0,
          level: 'info',
          actor: 'Sistema',
          message: `Búfer acotado de ${capacity} espacios inicializado (empty = ${capacity}, full = 0).`,
        },
      ],
      nextLogId: 2,
      internal: { nextItem: 1, writePtr: 0, readPtr: 0 },
    };
  }

  if (problem === 'philosophers') {
    const palette = ['#38BDF8', '#34D399', '#A78BFA', '#FBBF24', '#F472B6'];
    return {
      problem,
      tick: 0,
      seed,
      rngState: seed,
      actors: Array.from({ length: 5 }, (_, i) => ({
        id: `F${i}`,
        name: `Filósofo ${i + 1}`,
        role: `Tenedores T${i} y T${(i + 1) % 5}`,
        status: 'waiting' as ActorStatus,
        detail: 'Pensando',
        count: 0,
        accent: palette[i],
      })),
      semaphores: [
        { name: 'sala (máx 4)', value: 4, kind: 'semaphore', locked: false },
        ...Array.from({ length: 5 }, (_, i) => ({
          name: `T${i}`,
          value: 1,
          kind: 'mutex' as const,
          locked: false,
        })),
      ],
      visual: {
        kind: 'philosophers',
        forks: Array.from({ length: 5 }, (_, i) => ({ id: i, owner: null })),
      },
      logs: [
        {
          id: 1,
          tick: 0,
          level: 'info',
          actor: 'Sistema',
          message: 'Mesa circular con 5 filósofos y 5 tenedores libres (prevención de interbloqueo activa).',
        },
      ],
      nextLogId: 2,
      internal: { eat0: 0, eat1: 0, eat2: 0, eat3: 0, eat4: 0 },
    };
  }

  return {
    problem: 'readers-writers',
    tick: 0,
    seed,
    rngState: seed,
    actors: [
      {
        id: 'L1',
        name: 'Lector 1',
        role: 'Lector',
        status: 'waiting',
        detail: 'En espera',
        count: 0,
        accent: '#38BDF8',
      },
      {
        id: 'L2',
        name: 'Lector 2',
        role: 'Lector',
        status: 'waiting',
        detail: 'En espera',
        count: 0,
        accent: '#34D399',
      },
      {
        id: 'L3',
        name: 'Lector 3',
        role: 'Lector',
        status: 'waiting',
        detail: 'En espera',
        count: 0,
        accent: '#2DD4BF',
      },
      {
        id: 'E1',
        name: 'Escritor 1',
        role: 'Escritor',
        status: 'waiting',
        detail: 'En espera',
        count: 0,
        accent: '#FB923C',
      },
      {
        id: 'E2',
        name: 'Escritor 2',
        role: 'Escritor',
        status: 'waiting',
        detail: 'En espera',
        count: 0,
        accent: '#F472B6',
      },
    ],
    semaphores: [
      { name: 'rw_mutex', value: 1, kind: 'mutex', locked: false },
      { name: 'mutex', value: 1, kind: 'mutex', locked: false },
      { name: 'readCount', value: 0, kind: 'counter', locked: false },
    ],
    visual: {
      kind: 'readers-writers',
      activeReaders: [],
      activeWriter: null,
      dbVersion: 1,
      waitingWriters: 0,
    },
    logs: [
      {
        id: 1,
        tick: 0,
        level: 'info',
        actor: 'Sistema',
        message: 'Recurso compartido v1 disponible (rw_mutex = 1, readCount = 0).',
      },
    ],
    nextLogId: 2,
    internal: { writerTicks: 0 },
  };
}

function stepSmokers(prev: ConcurrencyState): ConcurrencyState {
  const tick = prev.tick + 1;
  let rng = prev.rngState;
  const actors = prev.actors.map((a) => ({ ...a }));
  const internal = { ...prev.internal };
  let { logs, nextLogId } = { logs: prev.logs, nextLogId: prev.nextLogId };

  const combos: {
    smokerIdx: number;
    smokerId: string;
    smokerName: string;
    items: ('Tabaco' | 'Papel' | 'Fósforos')[];
    semIndex: number;
  }[] = [
    {
      smokerIdx: 1,
      smokerId: 's-tabaco',
      smokerName: 'Fumador 1',
      items: ['Papel', 'Fósforos'],
      semIndex: 1,
    },
    {
      smokerIdx: 2,
      smokerId: 's-papel',
      smokerName: 'Fumador 2',
      items: ['Tabaco', 'Fósforos'],
      semIndex: 2,
    },
    {
      smokerIdx: 3,
      smokerId: 's-fosforos',
      smokerName: 'Fumador 3',
      items: ['Tabaco', 'Papel'],
      semIndex: 3,
    },
  ];

  // phase 0: agente coloca 2 ingredientes en la mesa
  if (internal.phase === 0) {
    let r: number;
    [r, rng] = nextRand(rng);
    const chosen = Math.floor(r * 3);
    const c = combos[chosen];
    internal.phase = 1;
    internal.activeIdx = chosen;
    internal.remainingSmoke = 2;

    actors[0].status = 'running';
    actors[0].detail = `Coloca ${c.items[0]} + ${c.items[1]}`;
    actors[0].count += 1;

    for (let i = 1; i <= 3; i++) {
      if (i === c.smokerIdx) {
        actors[i].status = 'waiting';
        actors[i].detail = 'Despertado por semáforo: listo para tomar mesa';
      } else {
        actors[i].status = 'blocked';
        actors[i].detail = 'Bloqueado: le falta otro ingrediente';
      }
    }

    const res = appendLog(
      logs,
      nextLogId,
      tick,
      'info',
      'Agente',
      `Coloca ${c.items[0]} y ${c.items[1]} en la mesa → señaliza a ${c.smokerName}.`,
    );
    logs = res.logs;
    nextLogId = res.nextLogId;

    const sems: SemaphoreIndicator[] = [
      { name: 'agentSem', value: 0, kind: 'semaphore', locked: true },
      { name: 'semTabaco', value: c.semIndex === 1 ? 1 : 0, kind: 'semaphore', locked: c.semIndex !== 1 },
      { name: 'semPapel', value: c.semIndex === 2 ? 1 : 0, kind: 'semaphore', locked: c.semIndex !== 2 },
      { name: 'semFosforos', value: c.semIndex === 3 ? 1 : 0, kind: 'semaphore', locked: c.semIndex !== 3 },
      { name: 'mutexMesa', value: 0, kind: 'mutex', locked: true },
    ];

    return {
      ...prev,
      tick,
      rngState: rng,
      actors,
      semaphores: sems,
      visual: {
        kind: 'smokers',
        tableIngredients: c.items,
        activeSmokerId: null,
        agentState: 'placing',
      },
      logs,
      nextLogId,
      internal,
    };
  }

  const c = combos[internal.activeIdx];
  // phase 1: fumador toma los ingredientes y arma/fuma
  if (internal.phase === 1) {
    internal.remainingSmoke -= 1;
    actors[0].status = 'blocked';
    actors[0].detail = 'Bloqueado en wait(agentSem)';

    for (let i = 1; i <= 3; i++) {
      if (i === c.smokerIdx) {
        actors[i].status = 'running';
        actors[i].detail =
          internal.remainingSmoke > 0
            ? `Tomó ${c.items[0]} + ${c.items[1]} y arma el cigarro`
            : 'Fumando el cigarro…';
      } else {
        actors[i].status = 'blocked';
        actors[i].detail = 'Bloqueado esperando sus ingredientes';
      }
    }

    const msg =
      internal.remainingSmoke > 0
        ? `Toma ${c.items[0]} + ${c.items[1]} de la mesa (sección crítica).`
        : 'Terminando de fumar el cigarro.';
    const res = appendLog(logs, nextLogId, tick, 'success', c.smokerName, msg);
    logs = res.logs;
    nextLogId = res.nextLogId;

    if (internal.remainingSmoke <= 0) {
      internal.phase = 2;
    }

    return {
      ...prev,
      tick,
      rngState: rng,
      actors,
      semaphores: [
        { name: 'agentSem', value: 0, kind: 'semaphore', locked: true },
        { name: 'semTabaco', value: 0, kind: 'semaphore', locked: true },
        { name: 'semPapel', value: 0, kind: 'semaphore', locked: true },
        { name: 'semFosforos', value: 0, kind: 'semaphore', locked: true },
        { name: 'mutexMesa', value: 1, kind: 'mutex', locked: false },
      ],
      visual: {
        kind: 'smokers',
        tableIngredients: [],
        activeSmokerId: c.smokerId,
        agentState: 'waiting',
      },
      logs,
      nextLogId,
      internal,
    };
  }

  // phase 2: fumador termina y libera agentSem
  internal.phase = 0;
  actors[0].status = 'waiting';
  actors[0].detail = 'Despertado por signal(agentSem)';
  actors[c.smokerIdx].status = 'finished';
  actors[c.smokerIdx].count += 1;
  actors[c.smokerIdx].detail = `Terminó (${actors[c.smokerIdx].count} cigarros) → signal(agentSem)`;

  for (let i = 1; i <= 3; i++) {
    if (i !== c.smokerIdx) {
      actors[i].status = 'waiting';
      actors[i].detail = 'Esperando siguiente ronda';
    }
  }

  const res = appendLog(
    logs,
    nextLogId,
    tick,
    'warn',
    c.smokerName,
    `Terminó de fumar (#${actors[c.smokerIdx].count}) y ejecuta signal(agentSem).`,
  );

  return {
    ...prev,
    tick,
    rngState: rng,
    actors,
    semaphores: [
      { name: 'agentSem', value: 1, kind: 'semaphore', locked: false },
      { name: 'semTabaco', value: 0, kind: 'semaphore', locked: true },
      { name: 'semPapel', value: 0, kind: 'semaphore', locked: true },
      { name: 'semFosforos', value: 0, kind: 'semaphore', locked: true },
      { name: 'mutexMesa', value: 1, kind: 'mutex', locked: false },
    ],
    visual: {
      kind: 'smokers',
      tableIngredients: [],
      activeSmokerId: null,
      agentState: 'waiting',
    },
    logs: res.logs,
    nextLogId: res.nextLogId,
    internal,
  };
}

function stepProducerConsumer(prev: ConcurrencyState): ConcurrencyState {
  const tick = prev.tick + 1;
  let rng = prev.rngState;
  const vis = prev.visual as ProducerConsumerVisual;
  const slots = [...vis.slots];
  const capacity = vis.capacity;
  let producedTotal = vis.producedTotal;
  let consumedTotal = vis.consumedTotal;
  const actors = prev.actors.map((a) => ({ ...a }));
  const internal = { ...prev.internal };
  let { logs, nextLogId } = { logs: prev.logs, nextLogId: prev.nextLogId };

  const filled = slots.filter((s) => s !== null).length;
  let r: number;
  [r, rng] = nextRand(rng);
  // Decide si intenta actuar un productor o un consumidor (con sesgo natural hacia el balance)
  const pickProducer = r < (filled === 0 ? 0.8 : filled === capacity ? 0.25 : 0.52);

  let r2: number;
  [r2, rng] = nextRand(rng);
  const idx = pickProducer ? (r2 < 0.5 ? 0 : 1) : r2 < 0.5 ? 2 : 3;
  const chosen = actors[idx];

  // Reinicia estados base según ocupación del búfer
  for (let i = 0; i < actors.length; i++) {
    const isProd = i < 2;
    if (isProd && filled === capacity) {
      actors[i].status = 'blocked';
      actors[i].detail = 'Bloqueado en wait(empty): búfer lleno';
    } else if (!isProd && filled === 0) {
      actors[i].status = 'blocked';
      actors[i].detail = 'Bloqueado en wait(full): búfer vacío';
    } else {
      actors[i].status = 'waiting';
      actors[i].detail = isProd ? 'Esperando mutex para insertar' : 'Esperando mutex para extraer';
    }
  }

  let mutexLocked = false;

  if (pickProducer) {
    if (filled < capacity) {
      const itemLabel = `Ítem #${internal.nextItem}`;
      internal.nextItem += 1;
      const pos = internal.writePtr % capacity;
      slots[pos] = itemLabel;
      internal.writePtr = (pos + 1) % capacity;
      producedTotal += 1;
      mutexLocked = true;
      chosen.status = 'running';
      chosen.count += 1;
      chosen.detail = `Insertó ${itemLabel} en slot [${pos}]`;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'success',
        chosen.name,
        `Adquiere mutex e inserta ${itemLabel} en slot [${pos}] → signal(full).`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    } else {
      chosen.status = 'blocked';
      chosen.detail = 'Bloqueado: búfer lleno (empty = 0)';
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'danger',
        chosen.name,
        'Intenta producir pero el búfer está lleno (wait(empty) bloqueado).',
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    }
  } else {
    if (filled > 0) {
      const pos = internal.readPtr % capacity;
      const itemLabel = slots[pos] ?? 'Ítem';
      slots[pos] = null;
      internal.readPtr = (pos + 1) % capacity;
      consumedTotal += 1;
      mutexLocked = true;
      chosen.status = 'running';
      chosen.count += 1;
      chosen.detail = `Consumió ${itemLabel} de slot [${pos}]`;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'info',
        chosen.name,
        `Adquiere mutex y extrae ${itemLabel} de slot [${pos}] → signal(empty).`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    } else {
      chosen.status = 'blocked';
      chosen.detail = 'Bloqueado: búfer vacío (full = 0)';
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'warn',
        chosen.name,
        'Intenta consumir pero el búfer está vacío (wait(full) bloqueado).',
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    }
  }

  const newFilled = slots.filter((s) => s !== null).length;
  const newEmpty = capacity - newFilled;

  return {
    ...prev,
    tick,
    rngState: rng,
    actors,
    semaphores: [
      { name: 'empty', value: newEmpty, kind: 'semaphore', locked: newEmpty === 0 },
      { name: 'full', value: newFilled, kind: 'semaphore', locked: newFilled === 0 },
      { name: 'mutex', value: mutexLocked ? 0 : 1, kind: 'mutex', locked: mutexLocked },
    ],
    visual: {
      kind: 'producer-consumer',
      capacity,
      slots,
      producedTotal,
      consumedTotal,
    },
    logs,
    nextLogId,
    internal,
  };
}

function stepPhilosophers(prev: ConcurrencyState): ConcurrencyState {
  const tick = prev.tick + 1;
  let rng = prev.rngState;
  const vis = prev.visual as PhilosophersVisual;
  const forks = vis.forks.map((f) => ({ ...f }));
  const actors = prev.actors.map((a) => ({ ...a }));
  const internal = { ...prev.internal };
  let { logs, nextLogId } = { logs: prev.logs, nextLogId: prev.nextLogId };

  // 1. Quienes ya comieron sus ticks sueltan ambos tenedores
  for (let i = 0; i < 5; i++) {
    const key = `eat${i}`;
    if (actors[i].status === 'running') {
      internal[key] -= 1;
      if (internal[key] <= 0) {
        const left = i;
        const right = (i + 1) % 5;
        forks[left].owner = null;
        forks[right].owner = null;
        actors[i].status = 'finished';
        actors[i].count += 1;
        actors[i].detail = `Terminó comida #${actors[i].count} (soltó T${left} y T${right})`;
        const res = appendLog(
          logs,
          nextLogId,
          tick,
          'info',
          actors[i].name,
          `Suelta tenedores T${left} y T${right} y vuelve a pensar.`,
        );
        logs = res.logs;
        nextLogId = res.nextLogId;
      }
    } else if (actors[i].status === 'finished') {
      actors[i].status = 'waiting';
      actors[i].detail = 'Pensando';
    }
  }

  // 2. Elegimos 1-2 filósofos en espera/bloqueados para intentar comer (con semáforo de sala <= 4)
  let r: number;
  [r, rng] = nextRand(rng);
  const startIdx = Math.floor(r * 5);

  for (let offset = 0; offset < 5; offset++) {
    const i = (startIdx + offset) % 5;
    if (actors[i].status === 'running') continue;

    let prob: number;
    [prob, rng] = nextRand(rng);
    const wantsToEat = actors[i].status === 'blocked' || prob < 0.45;
    if (!wantsToEat) {
      actors[i].status = 'waiting';
      actors[i].detail = 'Pensando';
      continue;
    }

    const left = i;
    const right = (i + 1) % 5;
    const eatingCount = actors.filter((a) => a.status === 'running').length;

    if (eatingCount < 4 && forks[left].owner === null && forks[right].owner === null) {
      forks[left].owner = actors[i].id;
      forks[right].owner = actors[i].id;
      actors[i].status = 'running';
      actors[i].detail = `Comiendo con T${left} y T${right}`;
      internal[`eat${i}`] = 2;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'success',
        actors[i].name,
        `Adquiere T${left} y T${right} y comienza a comer.`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    } else {
      actors[i].status = 'blocked';
      const busyFork =
        forks[left].owner !== null ? `T${left} (${forks[left].owner})` : `T${right} (${forks[right].owner})`;
      actors[i].detail = `Hambriento: espera ${busyFork}`;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'warn',
        actors[i].name,
        `Hambriento, bloqueado esperando tenedor ${busyFork}.`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    }
  }

  const eatingNow = actors.filter((a) => a.status === 'running').length;

  return {
    ...prev,
    tick,
    rngState: rng,
    actors,
    semaphores: [
      { name: 'sala (máx 4)', value: Math.max(0, 4 - eatingNow), kind: 'semaphore', locked: eatingNow >= 4 },
      ...forks.map((f) => ({
        name: `T${f.id}`,
        value: f.owner === null ? 1 : 0,
        kind: 'mutex' as const,
        locked: f.owner !== null,
      })),
    ],
    visual: {
      kind: 'philosophers',
      forks,
    },
    logs,
    nextLogId,
    internal,
  };
}

function stepReadersWriters(prev: ConcurrencyState): ConcurrencyState {
  const tick = prev.tick + 1;
  let rng = prev.rngState;
  const vis = prev.visual as ReadersWritersVisual;
  let activeReaders = [...vis.activeReaders];
  let activeWriter = vis.activeWriter;
  let dbVersion = vis.dbVersion;
  const actors = prev.actors.map((a) => ({ ...a }));
  const internal = { ...prev.internal };
  let { logs, nextLogId } = { logs: prev.logs, nextLogId: prev.nextLogId };

  // Si hay escritor activo, descuenta ticks de escritura
  if (activeWriter !== null) {
    internal.writerTicks -= 1;
    if (internal.writerTicks <= 0) {
      const wIdx = actors.findIndex((a) => a.id === activeWriter);
      dbVersion += 1;
      if (wIdx >= 0) {
        actors[wIdx].status = 'finished';
        actors[wIdx].count += 1;
        actors[wIdx].detail = `Publicó versión v${dbVersion} → signal(rw_mutex)`;
      }
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'success',
        actors[wIdx]?.name ?? activeWriter,
        `Finaliza escritura (BD actualizada a v${dbVersion}) y libera rw_mutex.`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
      activeWriter = null;
    }
  } else {
    // Algunos lectores activos terminan de leer
    const stillReading: string[] = [];
    for (const rid of activeReaders) {
      let rLeave: number;
      [rLeave, rng] = nextRand(rng);
      const rIdx = actors.findIndex((a) => a.id === rid);
      if (rLeave < 0.55) {
        if (rIdx >= 0) {
          actors[rIdx].status = 'finished';
          actors[rIdx].count += 1;
          actors[rIdx].detail = `Finalizó lectura de v${dbVersion}`;
        }
        const res = appendLog(
          logs,
          nextLogId,
          tick,
          'info',
          actors[rIdx]?.name ?? rid,
          'Sale de la lectura y decrementa readCount.',
        );
        logs = res.logs;
        nextLogId = res.nextLogId;
      } else {
        stillReading.push(rid);
      }
    }
    activeReaders = stillReading;
  }

  // Decide llegada de nuevas solicitudes (lectores o escritores)
  let rAction: number;
  [rAction, rng] = nextRand(rng);
  const wantWriter = rAction < 0.38;

  if (wantWriter) {
    let rW: number;
    [rW, rng] = nextRand(rng);
    const wIdx = rW < 0.5 ? 3 : 4;
    const writer = actors[wIdx];

    if (activeWriter === null && activeReaders.length === 0) {
      activeWriter = writer.id;
      internal.writerTicks = 2;
      writer.status = 'running';
      writer.detail = `Escribiendo v${dbVersion + 1} (acceso exclusivo)`;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'warn',
        writer.name,
        'Adquiere rw_mutex en exclusión mutua y comienza a escribir.',
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    } else if (writer.id !== activeWriter) {
      writer.status = 'blocked';
      writer.detail =
        activeWriter !== null
          ? `Bloqueado: ${activeWriter} está escribiendo`
          : `Bloqueado: ${activeReaders.length} lector(es) activos`;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'danger',
        writer.name,
        `Bloqueado en wait(rw_mutex): recurso ocupado (${
          activeWriter ?? `${activeReaders.length} lectores`
        }).`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    }
  } else {
    let rL: number;
    [rL, rng] = nextRand(rng);
    const lIdx = Math.floor(rL * 3);
    const reader = actors[lIdx];

    if (activeWriter === null) {
      if (!activeReaders.includes(reader.id)) {
        activeReaders.push(reader.id);
        reader.status = 'running';
        reader.detail = `Leyendo BD v${dbVersion} en paralelo`;
        const res = appendLog(
          logs,
          nextLogId,
          tick,
          'success',
          reader.name,
          activeReaders.length === 1
            ? `Primer lector: adquiere rw_mutex y lee v${dbVersion}.`
            : `Lee v${dbVersion} concurrentemente (readCount = ${activeReaders.length}).`,
        );
        logs = res.logs;
        nextLogId = res.nextLogId;
      }
    } else {
      reader.status = 'blocked';
      reader.detail = `Bloqueado: ${activeWriter} tiene rw_mutex`;
      const res = appendLog(
        logs,
        nextLogId,
        tick,
        'warn',
        reader.name,
        `Espera en wait(rw_mutex) mientras escribe ${activeWriter}.`,
      );
      logs = res.logs;
      nextLogId = res.nextLogId;
    }
  }

  // Actualiza estados de actores no activos
  for (let i = 0; i < 3; i++) {
    const a = actors[i];
    if (activeReaders.includes(a.id)) {
      a.status = 'running';
      a.detail = `Leyendo BD v${dbVersion}`;
    } else if (a.status !== 'blocked' && a.status !== 'finished') {
      a.status = 'waiting';
      a.detail = 'En espera';
    }
  }
  for (let i = 3; i < 5; i++) {
    const a = actors[i];
    if (a.id === activeWriter) {
      a.status = 'running';
      a.detail = `Escribiendo v${dbVersion + 1} (exclusivo)`;
    } else if (a.status !== 'blocked' && a.status !== 'finished') {
      a.status = 'waiting';
      a.detail = 'En espera';
    }
  }

  const waitingWriters = actors.slice(3).filter((a) => a.status === 'blocked').length;
  const rwLocked = activeWriter !== null || activeReaders.length > 0;

  return {
    ...prev,
    tick,
    rngState: rng,
    actors,
    semaphores: [
      { name: 'rw_mutex', value: rwLocked ? 0 : 1, kind: 'mutex', locked: rwLocked },
      { name: 'mutex', value: 1, kind: 'mutex', locked: false },
      { name: 'readCount', value: activeReaders.length, kind: 'counter', locked: activeReaders.length > 0 },
    ],
    visual: {
      kind: 'readers-writers',
      activeReaders,
      activeWriter,
      dbVersion,
      waitingWriters,
    },
    logs,
    nextLogId,
    internal,
  };
}

export function stepConcurrency(state: ConcurrencyState): ConcurrencyState {
  switch (state.problem) {
    case 'smokers':
      return stepSmokers(state);
    case 'producer-consumer':
      return stepProducerConsumer(state);
    case 'philosophers':
      return stepPhilosophers(state);
    case 'readers-writers':
      return stepReadersWriters(state);
  }
}
