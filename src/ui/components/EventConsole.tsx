import { useEffect, useRef } from 'react';

export interface ConsoleItem {
  id: string | number;
  tick: number;
  level: 'info' | 'success' | 'warn' | 'danger';
  actor: string;
  message: string;
}

interface Props {
  title?: string;
  entries: ConsoleItem[];
  emptyText?: string;
  collapsible?: boolean;
}

export function EventConsole({
  title = 'Registro de eventos',
  entries,
  emptyText = 'Sin eventos registrados todavía.',
  collapsible = false,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length]);

  const list = (
    <div className="event-console" ref={boxRef} role="log" aria-live="polite">
      {entries.length === 0 ? (
        <div className="muted">{emptyText}</div>
      ) : (
        entries.map((e) => (
          <div key={e.id} className={`log-row ${e.level}`}>
            <span className="log-tick">t={e.tick}</span>
            <span className="log-actor" title={e.actor}>
              {e.actor}
            </span>
            <span className="log-msg">{e.message}</span>
          </div>
        ))
      )}
    </div>
  );

  if (collapsible) {
    return (
      <details className="log-details">
        <summary>
          <span>{title}</span>
          <span className="muted mono" style={{ fontSize: 11.5 }}>
            {entries.length} eventos ▾
          </span>
        </summary>
        {list}
      </details>
    );
  }

  return (
    <section className="surface-card top-rule" aria-label={title}>
      <div className="section-heading" style={{ marginBottom: 10 }}>
        <h2>{title}</h2>
        <span className="muted mono" style={{ fontSize: 12 }}>
          {entries.length} eventos
        </span>
      </div>
      {list}
    </section>
  );
}
