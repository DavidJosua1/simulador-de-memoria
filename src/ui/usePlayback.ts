import { useEffect, useState } from 'react';

/** Tick actual y controles de reproducción entre 0 y `endTick`. */
export function usePlayback(endTick: number, msPerTick: number) {
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const safeTick = Math.min(tick, endTick);
  const atEnd = safeTick >= endTick;
  const isPlaying = playing && !atEnd;

  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => setTick((t) => Math.min(t + 1, endTick)), msPerTick);
    return () => clearInterval(id);
  }, [isPlaying, endTick, msPerTick]);

  return {
    tick: safeTick,
    playing: isPlaying,
    atEnd,
    /** Reproducir o pausar; si está al final, vuelve a empezar. */
    toggle() {
      if (isPlaying) return setPlaying(false);
      if (atEnd) setTick(0);
      setPlaying(true);
    },
    step() {
      setPlaying(false);
      setTick((t) => Math.min(t + 1, endTick));
    },
    stepBack() {
      setPlaying(false);
      setTick((t) => Math.max(0, t - 1));
    },
    reset() {
      setPlaying(false);
      setTick(0);
    },
    seek(t: number) {
      setPlaying(false);
      setTick(Math.max(0, Math.min(endTick, Math.round(t))));
    },
  };
}
