/** Error al leer un archivo; `line` es la línea del archivo (desde 1), si se conoce. */
export interface FileError {
  line?: number;
  message: string;
}

export type FileResult<T> = { ok: true; value: T } | { ok: false; errors: FileError[] };

/** Errores → líneas de texto para el ErrorBox, como mucho `max` y un resumen del resto. */
export function formatErrors(errors: FileError[], max = 10): string[] {
  const lines = errors
    .slice(0, max)
    .map((e) => (e.line === undefined ? e.message : `Línea ${e.line}: ${e.message}`));
  const rest = errors.length - max;
  if (rest > 0) lines.push(`… y ${rest} ${rest === 1 ? 'error' : 'errores'} más.`);
  return lines;
}
