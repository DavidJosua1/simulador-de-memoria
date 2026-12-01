import type { TickSnapshot } from '../engine';
import { num } from './format';

export interface SimEventEntry {
  id: string;
  tick: number;
  level: 'info' | 'success' | 'warn' | 'danger';
  actor: string;
  message: string;
}

/** Genera un registro cronológico legible a partir de los snapshots sin alterar el motor. */
export function buildSimEvents(snapshots: TickSnapshot[]): SimEventEntry[] {
  const events: SimEventEntry[] = [];
  let seq = 1;

  for (let i = 0; i < snapshots.length; i++) {
    const cur = snapshots[i];
    const prev = i > 0 ? snapshots[i - 1] : null;

    const prevInRam = new Set(prev ? prev.partitions.filter((p) => p.pid !== null).map((p) => p.pid as string) : []);
    const curInRam = new Set(cur.partitions.filter((p) => p.pid !== null).map((p) => p.pid as string));

    // Procesos que salieron de RAM (terminaron)
    for (const pid of prevInRam) {
      if (!curInRam.has(pid)) {
        events.push({
          id: `e-${seq++}`,
          tick: cur.tick,
          level: 'success',
          actor: pid,
          message: 'Finalizó su ráfaga y liberó su bloque de memoria.',
        });
      }
    }

    // Procesos recién admitidos a RAM
    for (const pid of curInRam) {
      if (!prevInRam.has(pid)) {
        const part = cur.partitions.find((p) => p.pid === pid);
        const fi = part ? part.size - part.used : 0;
        events.push({
          id: `e-${seq++}`,
          tick: cur.tick,
          level: 'info',
          actor: pid,
          message: part
            ? `Admitido en RAM (${num(part.used)}k en bloque de ${num(part.size)}k${fi > 0 ? `, F.I. ${num(fi)}k` : ''}).`
            : 'Admitido en RAM.',
        });
      }
    }

    // Cambios en núcleos de CPU
    cur.running.forEach((pid, core) => {
      const prevPid = prev ? prev.running[core] : null;
      if (pid !== prevPid) {
        if (pid !== null && prevPid !== null && curInRam.has(prevPid)) {
          events.push({
            id: `e-${seq++}`,
            tick: cur.tick,
            level: 'warn',
            actor: `Núcleo ${core + 1}`,
            message: `${prevPid} expulsado → entra ${pid} a CPU.`,
          });
        } else if (pid !== null) {
          events.push({
            id: `e-${seq++}`,
            tick: cur.tick,
            level: 'info',
            actor: `Núcleo ${core + 1}`,
            message: `Despacha ${pid} en CPU.`,
          });
        }
      }
    });

    // Alerta de fragmentación externa cuando aparece por primera vez o cambia
    if (cur.externalFrag > 0 && (!prev || prev.externalFrag === 0)) {
      const head = cur.memoryQueue[0];
      events.push({
        id: `e-${seq++}`,
        tick: cur.tick,
        level: 'danger',
        actor: head ?? 'Memoria',
        message: `Fragmentación externa: ${num(cur.externalFrag)}k (${num(cur.externalPct)}%) libres no contiguos impiden admitir a ${head ?? 'la cabeza de cola'}.`,
      });
    }
  }

  return events;
}
