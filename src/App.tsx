import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { simulate } from './engine';
import type { MemoryKind, SimResult } from './engine';
import { colorMap } from './ui/colors';
import { ConcurrencyView } from './ui/components/ConcurrencyView';
import { ConfigPanel } from './ui/components/ConfigPanel';
import { ErrorBox } from './ui/components/ErrorBox';
import { EventConsole } from './ui/components/EventConsole';
import { Gantt } from './ui/components/Gantt';
import { PlaybackControls } from './ui/components/PlaybackControls';
import { ProcessTable } from './ui/components/ProcessTable';
import { RamBar } from './ui/components/RamBar';
import { Results } from './ui/components/Results';
import { ScenarioPanel } from './ui/components/ScenarioPanel';
import type { Loaded, PanelError } from './ui/components/ScenarioPanel';
import { TickMetrics } from './ui/components/TickMetrics';
import { EXAMPLES } from './ui/examples';
import { ganttSegments } from './ui/gantt';
import { buildInput, pidAt } from './ui/model';
import type { FormState, SimInput } from './ui/model';
import { defaultGenForm } from './ui/random';
import type { GenForm } from './ui/random';
import { buildSimEvents } from './ui/simLog';
import { usePlayback } from './ui/usePlayback';

type ActiveTab = 'cpu-mem' | 'concurrency';
type ThemeMode = 'light' | 'dark';
type Outcome = { input: SimInput; result: SimResult; error: null } | { error: string };

function run(form: FormState): Outcome {
  try {
    const input = buildInput(form);
    return { input, result: simulate(input.config, input.processes), error: null };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** La app arranca con el primer ejemplo (el caso del taller). */
const initial: Loaded = EXAMPLES[0];

interface CpuMemWorkspaceProps {
  result: SimResult;
  osSize: number;
  memoryKind: MemoryKind;
  schedulerInfo: string;
  colors: Map<string, string>;
  speedMs: number;
  onSpeed: (ms: number) => void;
  activePid: string | null;
  onHoverPid: (pid: string | null) => void;
  onSelectPid: (pid: string) => void;
  children: ReactNode;
}

/**
 * Envuelve la barra de reproducción (montada dentro del chrome) y la vista principal.
 * Se remonta con `key` al cambiar la entrada para reiniciar el tick a 0.
 */
function CpuMemSimulator({
  result,
  osSize,
  memoryKind,
  schedulerInfo,
  colors,
  speedMs,
  onSpeed,
  activePid,
  onHoverPid,
  onSelectPid,
  headerChrome,
  bottomBand,
}: Omit<CpuMemWorkspaceProps, 'children'> & {
  headerChrome: ReactNode;
  bottomBand: ReactNode;
}) {
  const pb = usePlayback(result.endTick, speedMs);
  const rows = useMemo(() => ganttSegments(result.snapshots), [result]);
  const allEvents = useMemo(() => buildSimEvents(result.snapshots), [result]);
  const visibleEvents = useMemo(
    () => allEvents.filter((e) => e.tick <= pb.tick),
    [allEvents, pb.tick],
  );
  const snap = result.snapshots[pb.tick];

  // Atajos de teclado: Espacio (Play/Pause), Flecha Derecha (Paso), Flecha Izquierda (Paso atrás)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        pb.toggle();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        pb.step();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        pb.stepBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pb]);

  return (
    <>
      <header className="sticky-chrome">
        <div className="chrome-inner">
          {headerChrome}
          <PlaybackControls
            tick={pb.tick}
            endTick={result.endTick}
            playing={pb.playing}
            atEnd={pb.atEnd}
            speedMs={speedMs}
            onToggle={pb.toggle}
            onStep={pb.step}
            onStepBack={pb.stepBack}
            onReset={pb.reset}
            onSeek={pb.seek}
            onSpeed={onSpeed}
          />
        </div>
      </header>

      <main className="page-body">
        <section className="surface-card" aria-label="Simulación de RAM y CPU">
          <div className="hero-grid">
            <RamBar
              snapshot={snap}
              osSize={osSize}
              memoryKind={memoryKind}
              colors={colors}
              activePid={activePid}
              onHoverPid={onHoverPid}
              onSelectPid={onSelectPid}
            />

            <div className="hero-right">
              <Gantt
                rows={rows}
                endTick={result.endTick}
                tick={pb.tick}
                colors={colors}
                onSeek={pb.seek}
                activePid={activePid}
                onHoverPid={onHoverPid}
                onSelectPid={onSelectPid}
                schedulerInfo={schedulerInfo}
              />

              <TickMetrics
                s={snap}
                colors={colors}
                activePid={activePid}
                onHoverPid={onHoverPid}
                onSelectPid={onSelectPid}
              />

              <EventConsole
                title="Registro de eventos del sistema"
                entries={visibleEvents}
                emptyText="Avanza la simulación para inspeccionar admisiones a RAM, despachos y fragmentación."
                collapsible
              />
            </div>
          </div>
        </section>

        <Results
          result={result}
          colors={colors}
          activePid={activePid}
          onHoverPid={onHoverPid}
          onSelectPid={onSelectPid}
        />

        {bottomBand}
      </main>
    </>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('cpu-mem');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [form, setForm] = useState<FormState>(initial.form);
  const [loaded, setLoaded] = useState<Loaded | null>(initial);
  const [gen, setGen] = useState<GenForm>(defaultGenForm);
  const [panelError, setPanelError] = useState<PanelError | null>(null);
  const [speedMs, setSpeedMs] = useState(200);
  const [hoveredPid, setHoveredPid] = useState<string | null>(null);
  const [pinnedPid, setPinnedPid] = useState<string | null>(null);
  const configRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const outcome = useMemo(() => run(form), [form]);
  const colors = useMemo(
    () => colorMap(form.processes.map((row, i) => [pidAt(i), row.color])),
    [form.processes],
  );

  const patch = (p: Partial<FormState>) => {
    setPinnedPid(null);
    setForm((f) => ({ ...f, ...p }));
  };

  const loadExample = (id: string) => {
    const ex = EXAMPLES.find((x) => x.id === id);
    if (!ex) return;
    setPinnedPid(null);
    setForm(ex.form);
    setLoaded({ id: ex.id, form: ex.form, title: ex.title, description: ex.description });
    setPanelError(null);
  };

  const togglePin = (pid: string) => {
    setPinnedPid((curr) => (curr === pid ? null : pid));
  };

  const activePid = hoveredPid ?? pinnedPid;
  const modified = loaded !== null && loaded.form !== form;

  const schedulerInfo =
    outcome.error === null
      ? `${outcome.input.config.scheduler}${
          outcome.input.config.scheduler === 'RR' ? ` (q = ${form.quantum} s)` : ''
        } · ${outcome.input.config.cores ?? 1} ${
          (outcome.input.config.cores ?? 1) === 1 ? 'núcleo' : 'núcleos'
        } · ${outcome.input.config.memory === 'dynamic' ? 'dinámica' : 'estática'}`
      : '';

  const headerRow = (
    <div className="header-row">
      <div className="header-left">
        <h1>
          {activeTab === 'cpu-mem'
            ? 'Simulador de CPU y memoria'
            : 'Simulador de Concurrencia y Sincronización'}
        </h1>

        {activeTab === 'cpu-mem' && (
          <label className="header-examples" htmlFor="header-examples-select">
            Ejemplos
            <select
              id="header-examples-select"
              value={!modified && loaded?.id ? loaded.id : ''}
              onChange={(e) => loadExample(e.target.value)}
            >
              <option value="" disabled>
                Escenario modificado…
              </option>
              {EXAMPLES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="header-right">
        <div className="module-tabs" role="tablist" aria-label="Módulos del simulador">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cpu-mem'}
            className={`module-tab ${activeTab === 'cpu-mem' ? 'active' : ''}`}
            onClick={() => setActiveTab('cpu-mem')}
          >
            CPU y Memoria
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'concurrency'}
            className={`module-tab ${activeTab === 'concurrency' ? 'active' : ''}`}
            onClick={() => setActiveTab('concurrency')}
          >
            Concurrencia
          </button>
        </div>

        {activeTab === 'cpu-mem' && (
          <>
            <span className="header-meta">1 tick = 0,1 s · admisión a RAM FCFS estricta</span>
            <button
              type="button"
              className="utility-btn"
              onClick={() => configRef.current?.scrollIntoView({ behavior: 'smooth' })}
            >
              ⚙ Configurar
            </button>
          </>
        )}

        <button
          type="button"
          className="utility-btn"
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          title="Alternar tema claro / oscuro"
        >
          {theme === 'light' ? '☾ Oscuro' : '☀ Claro'}
        </button>
      </div>
    </div>
  );

  const bottomBand = (
    <div ref={configRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <ErrorBox message={outcome.error} />
      <ErrorBox message={panelError?.lines ?? null} title={panelError?.title} />
      <div className="bottom-band">
        <ConfigPanel form={form} onChange={patch} />
        <ScenarioPanel
          form={form}
          gen={gen}
          loaded={loaded}
          onGen={(p) => setGen((g) => ({ ...g, ...p }))}
          onProcesses={(processes) => patch({ processes })}
          onScenario={(s) => {
            setPinnedPid(null);
            setForm(s.form);
            if (s.gen) setGen(s.gen);
            setLoaded(s);
          }}
          onError={setPanelError}
        />
        <ProcessTable
          rows={form.processes}
          onChange={(processes) => patch({ processes })}
          activePid={activePid}
        />
      </div>
    </div>
  );

  if (activeTab === 'concurrency') {
    return (
      <div>
        <header className="sticky-chrome">
          <div className="chrome-inner">{headerRow}</div>
        </header>
        <main className="page-body">
          <ConcurrencyView />
        </main>
      </div>
    );
  }

  if (outcome.error !== null) {
    return (
      <div>
        <header className="sticky-chrome">
          <div className="chrome-inner">{headerRow}</div>
        </header>
        <main className="page-body">
          <div className="surface-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
            <ErrorBox message={outcome.error} />
            <p className="muted" style={{ marginTop: 12 }}>
              Corrige la configuración inferior para ver la simulación de RAM y CPU.
            </p>
          </div>
          {bottomBand}
        </main>
      </div>
    );
  }

  return (
    <CpuMemSimulator
      key={JSON.stringify(outcome.input)}
      result={outcome.result}
      osSize={outcome.input.config.osSize}
      memoryKind={outcome.input.config.memory ?? 'static'}
      schedulerInfo={schedulerInfo}
      colors={colors}
      speedMs={speedMs}
      onSpeed={setSpeedMs}
      activePid={activePid}
      onHoverPid={setHoveredPid}
      onSelectPid={togglePin}
      headerChrome={headerRow}
      bottomBand={bottomBand}
    />
  );
}
