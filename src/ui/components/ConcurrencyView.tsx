import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { createConcurrencyState, stepConcurrency } from '../../engine';
import type {
  ActorStatus,
  ConcurrencyProblem,
  ConcurrencyState,
  PhilosophersVisual,
  ProducerConsumerVisual,
  ReadersWritersVisual,
  SmokersVisual,
} from '../../engine';
import { EventConsole } from './EventConsole';

const PROBLEMS: { id: ConcurrencyProblem; title: string; subtitle: string }[] = [
  {
    id: 'smokers',
    title: 'Fumadores de Cigarros',
    subtitle: 'Agente + 3 ingredientes + semáforos',
  },
  {
    id: 'producer-consumer',
    title: 'Productor-Consumidor',
    subtitle: 'Búfer acotado · empty / full / mutex',
  },
  {
    id: 'philosophers',
    title: 'Filósofos Comensales',
    subtitle: '5 filósofos · 5 tenedores · sin deadlock',
  },
  {
    id: 'readers-writers',
    title: 'Lectores-Escritores',
    subtitle: 'Lectura paralela · escritura exclusiva',
  },
];

const STATUS_LABELS: Record<ActorStatus, string> = {
  waiting: 'Esperando',
  running: 'Ejecutando',
  blocked: 'Bloqueado',
  finished: 'Terminado',
};

function SmokersStage({ state }: { state: ConcurrencyState }) {
  const vis = state.visual as SmokersVisual;
  const activeSmoker = state.actors.find((a) => a.id === vis.activeSmokerId);

  return (
    <div className="smokers-stage">
      <div className="muted" style={{ fontSize: 12.5, textAlign: 'center' }}>
        El <strong>Agente</strong> coloca 2 ingredientes en la mesa; el fumador que posee el 3.ᵉʳ
        ingrediente toma ambos y arma el cigarro.
      </div>
      <div
        className={`smokers-table ${vis.tableIngredients.length > 0 || activeSmoker ? 'active' : ''}`}
      >
        <span className="subhead" style={{ margin: 0 }}>
          Mesa compartida (Sección Crítica)
        </span>
        {vis.tableIngredients.length > 0 ? (
          <div className="ingredient-pills">
            {vis.tableIngredients.map((item) => (
              <span key={item} className="ingredient-pill">
                ✦ {item}
              </span>
            ))}
          </div>
        ) : activeSmoker ? (
          <div style={{ color: 'var(--ok)', fontWeight: 700 }}>
            {activeSmoker.name} retiró los ingredientes y está fumando…
          </div>
        ) : (
          <div className="muted mono" style={{ fontSize: 12.5 }}>
            [ Mesa vacía — esperando al Agente ]
          </div>
        )}
      </div>
    </div>
  );
}

function ProducerConsumerStage({ state }: { state: ConcurrencyState }) {
  const vis = state.visual as ProducerConsumerVisual;
  const used = vis.slots.filter((s) => s !== null).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="section-heading">
        <span className="subhead" style={{ margin: 0 }}>
          Búfer Acotado ({used} / {vis.capacity} ocupados)
        </span>
        <span className="mono muted" style={{ fontSize: 12 }}>
          Producidos: {vis.producedTotal} · Consumidos: {vis.consumedTotal}
        </span>
      </div>
      <div className="buffer-slots">
        {vis.slots.map((slot, i) => (
          <div key={i} className={`buffer-slot ${slot ? 'filled' : ''}`}>
            <small>Slot {i}</small>
            <strong>{slot ?? 'vacío'}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function PhilosophersStage({ state }: { state: ConcurrencyState }) {
  const vis = state.visual as PhilosophersVisual;
  const radiusPhil = 108;
  const radiusFork = 68;
  const cx = 135;
  const cy = 135;

  return (
    <div className="philosophers-ring" aria-label="Mesa circular de Filósofos Comensales">
      <div className="ring-table">
        <strong>Mesa Circular</strong>
        <span className="mono muted">5 Tenedores</span>
      </div>

      {state.actors.map((actor, i) => {
        const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const x = cx + radiusPhil * Math.cos(angle);
        const y = cy + radiusPhil * Math.sin(angle);
        return (
          <div
            key={actor.id}
            className={`phil-node ${actor.status}`}
            style={{ left: `${x}px`, top: `${y}px` }}
            title={`${actor.name}: ${actor.detail}`}
          >
            <span>{actor.id}</span>
            <small style={{ fontSize: 9.5 }}>{actor.count}🍽</small>
          </div>
        );
      })}

      {vis.forks.map((fork, i) => {
        const angle = ((i - 0.5) * 2 * Math.PI) / 5 - Math.PI / 2;
        const x = cx + radiusFork * Math.cos(angle);
        const y = cy + radiusFork * Math.sin(angle);
        return (
          <div
            key={fork.id}
            className={`fork-node ${fork.owner ? 'busy' : ''}`}
            style={{ left: `${x}px`, top: `${y}px` }}
            title={fork.owner ? `T${fork.id} en uso por ${fork.owner}` : `T${fork.id} libre`}
          >
            T{fork.id}
          </div>
        );
      })}
    </div>
  );
}

function ReadersWritersStage({ state }: { state: ConcurrencyState }) {
  const vis = state.visual as ReadersWritersVisual;
  const modeClass = vis.activeWriter ? 'writing' : vis.activeReaders.length > 0 ? 'reading' : '';

  return (
    <div className="rw-hub">
      <div className={`db-box ${modeClass}`}>
        <span className="subhead" style={{ margin: 0 }}>
          Base de Datos Compartida
        </span>
        <div className="mono" style={{ fontSize: 24, fontWeight: 800 }}>
          Versión v{vis.dbVersion}
        </div>
        {vis.activeWriter ? (
          <span className="state-badge blocked" style={{ margin: '0 auto' }}>
            Escritura exclusiva: {vis.activeWriter}
          </span>
        ) : vis.activeReaders.length > 0 ? (
          <span className="state-badge running" style={{ margin: '0 auto' }}>
            Leyendo en paralelo: {vis.activeReaders.join(', ')}
          </span>
        ) : (
          <span className="state-badge finished" style={{ margin: '0 auto' }}>
            Recurso libre
          </span>
        )}
      </div>
    </div>
  );
}

export function ConcurrencyView() {
  const [problem, setProblem] = useState<ConcurrencyProblem>('smokers');
  const [state, setState] = useState<ConcurrencyState>(() =>
    createConcurrencyState('smokers', 2026),
  );
  const [running, setRunning] = useState(false);
  const [speedMs, setSpeedMs] = useState(700);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setState((prev) => stepConcurrency(prev));
    }, speedMs);
    return () => clearInterval(id);
  }, [running, speedMs]);

  const selectProblem = (next: ConcurrencyProblem) => {
    setRunning(false);
    setProblem(next);
    setState(createConcurrencyState(next, 2026));
  };

  const reset = () => {
    setRunning(false);
    setState(createConcurrencyState(problem, state.seed + 7));
  };

  const stepOnce = () => {
    setRunning(false);
    setState((prev) => stepConcurrency(prev));
  };

  const speedPct = ((1600 - speedMs) / (1600 - 200)) * 100;
  const rangeStyle = { '--progress': `${speedPct}%` } as CSSProperties;

  return (
    <div className="concurrency-layout">
      <div className="problem-tabs" role="tablist" aria-label="Problemas clásicos de concurrencia">
        {PROBLEMS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={problem === p.id}
            className={`problem-tab ${problem === p.id ? 'active' : ''}`}
            onClick={() => selectProblem(p.id)}
          >
            <strong>{p.title}</strong>
            <span>{p.subtitle}</span>
          </button>
        ))}
      </div>

      <section className="surface-card" aria-label="Controles de simulación de concurrencia">
        <div className="playback-bar" style={{ borderTop: 0, padding: 0 }}>
          <div className="playback-buttons">
            <button type="button" className="primary" onClick={() => setRunning((r) => !r)}>
              {running ? 'Pausa' : 'Reproducir'}
            </button>
            <button type="button" onClick={stepOnce} disabled={running}>
              Paso
            </button>
            <button type="button" onClick={reset}>
              Reiniciar
            </button>
          </div>
          <div className="scrubber-wrap">
            <label
              className="speed-control"
              style={{ marginLeft: 0, flex: 1, justifyContent: 'flex-end' }}
            >
              Intervalo
              <input
                type="range"
                className="scrubber-range"
                style={{ ...rangeStyle, maxWidth: 200 }}
                min={200}
                max={1600}
                step={50}
                value={speedMs}
                aria-label="Intervalo de simulación en milisegundos"
                onChange={(e) => setSpeedMs(Number(e.target.value))}
              />
              <span className="mono" style={{ minWidth: 56 }}>
                {speedMs} ms
              </span>
            </label>
            <output className="tick-readout">
              <strong>t = {state.tick}</strong>
            </output>
          </div>
        </div>
      </section>

      <div className="concurrency-grid">
        <section className="surface-card top-rule" aria-label="Escenario en vivo">
          <div className="section-heading" style={{ marginBottom: 12 }}>
            <h2>{PROBLEMS.find((p) => p.id === problem)?.title}</h2>
            <span className="section-sub mono">Sincronización por semáforos</span>
          </div>

          <div className="stage-canvas">
            {problem === 'smokers' && <SmokersStage state={state} />}
            {problem === 'producer-consumer' && <ProducerConsumerStage state={state} />}
            {problem === 'philosophers' && <PhilosophersStage state={state} />}
            {problem === 'readers-writers' && <ReadersWritersStage state={state} />}
          </div>

          <div style={{ marginTop: 16 }}>
            <span className="subhead">Semáforos y Mutex</span>
            <div className="sem-grid">
              {state.semaphores.map((sem) => (
                <div key={sem.name} className={`sem-pill ${sem.locked ? 'locked' : 'open'}`}>
                  <span>{sem.name}</span>
                  <span className="sem-value">{sem.value}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section className="surface-card top-rule" aria-label="Estado de actores">
            <div className="section-heading" style={{ marginBottom: 12 }}>
              <h2>Actores y estados</h2>
              <span className="section-sub mono">{state.actors.length} hilos</span>
            </div>
            <div className="actors-grid">
              {state.actors.map((actor) => (
                <article
                  key={actor.id}
                  className={`actor-card ${actor.status === 'running' ? 'is-running' : ''} ${
                    actor.status === 'blocked' ? 'is-blocked' : ''
                  }`}
                  style={{ borderTopColor: actor.accent }}
                >
                  <div className="actor-head">
                    <strong>{actor.name}</strong>
                    <span className={`state-badge ${actor.status}`}>
                      {STATUS_LABELS[actor.status]}
                    </span>
                  </div>
                  <div className="actor-detail">{actor.detail}</div>
                  <div className="actor-meta">
                    <span>{actor.role}</span>
                    <span>Ops: {actor.count}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <EventConsole
            title="Consola de sincronización"
            entries={state.logs}
            emptyText="Pulsa Reproducir o Paso para observar los eventos."
          />
        </div>
      </div>
    </div>
  );
}
