import type { TickSnapshot } from '../engine';

/** Tramo continuo de un proceso en un núcleo: ticks [from, to). */
export interface GanttSegment {
  core: number;
  pid: string;
  from: number;
  to: number;
}

/**
 * Snapshots → tramos por núcleo. `snapshots[t].running[c]` es el proceso que
 * ejecuta el núcleo c durante el intervalo [t, t+1); los ticks seguidos del
 * mismo proceso se fusionan y los núcleos ociosos no generan tramos.
 */
export function ganttSegments(snapshots: TickSnapshot[]): GanttSegment[][] {
  const cores = snapshots[0]?.running.length ?? 0;
  const rows: GanttSegment[][] = Array.from({ length: cores }, () => []);
  for (const snap of snapshots) {
    snap.running.forEach((pid, core) => {
      if (pid === null) return;
      const row = rows[core];
      const last = row[row.length - 1];
      if (last && last.pid === pid && last.to === snap.tick) last.to = snap.tick + 1;
      else row.push({ core, pid, from: snap.tick, to: snap.tick + 1 });
    });
  }
  return rows;
}
