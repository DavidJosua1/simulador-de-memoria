import type { CSSProperties } from 'react';
import { secs } from '../format';

const SPEEDS = [
  { label: '×0,5', ms: 400 },
  { label: '×1', ms: 200 },
  { label: '×2', ms: 100 },
  { label: '×4', ms: 50 },
];

interface Props {
  tick: number;
  endTick: number;
  playing: boolean;
  atEnd: boolean;
  speedMs: number;
  onToggle: () => void;
  onStep: () => void;
  onStepBack: () => void;
  onReset: () => void;
  onSeek: (t: number) => void;
  onSpeed: (ms: number) => void;
}

export function PlaybackControls(p: Props) {
  const progressPct = p.endTick > 0 ? (p.tick / p.endTick) * 100 : 0;
  const rangeStyle = { '--progress': `${progressPct}%` } as CSSProperties;

  return (
    <div className="playback-bar" role="region" aria-label="Controles de reproducción">
      <div className="playback-buttons">
        <button type="button" className="primary" onClick={p.onToggle} title="Espacio">
          {p.playing ? 'Pausa' : p.atEnd ? 'Repetir' : 'Reproducir'}
        </button>
        <button
          type="button"
          onClick={p.onStepBack}
          disabled={p.tick === 0}
          title="Retroceder 1 tick (←)"
          aria-label="Retroceder un tick"
        >
          ←
        </button>
        <button type="button" onClick={p.onStep} disabled={p.atEnd} title="Avanzar 1 tick (→)">
          Paso
        </button>
        <button type="button" onClick={p.onReset} disabled={p.tick === 0 && !p.playing}>
          Reiniciar
        </button>
        <label className="speed-control">
          Velocidad
          <select value={p.speedMs} onChange={(e) => p.onSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s.ms} value={s.ms}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="scrubber-wrap">
        <input
          type="range"
          className="scrubber-range"
          style={rangeStyle}
          min={0}
          max={p.endTick}
          step={1}
          value={p.tick}
          aria-label="Tick actual"
          onChange={(e) => p.onSeek(Number(e.target.value))}
        />
        <output className="tick-readout" aria-live="polite">
          <strong>t = {p.tick}</strong>
          <span>
            / {p.endTick} · {secs(p.tick, 1)}
          </span>
        </output>
      </div>
    </div>
  );
}
