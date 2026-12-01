interface Props {
  message: string | string[] | null;
  title?: string;
}

export function ErrorBox({ message, title = 'No se puede simular:' }: Props) {
  const lines = message === null ? [] : Array.isArray(message) ? message : [message];
  if (lines.length === 0 || lines.every((l) => !l)) return null;
  return (
    <div className="error-box" role="alert">
      <strong>{title}</strong>{' '}
      {lines.length === 1 ? (
        lines[0]
      ) : (
        <ul>
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
