/** Descarga `text` como archivo (Blob + enlace temporal). */
export function downloadText(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Lee un archivo de texto. Intenta UTF-8 y, si no es válido, Windows-1252,
 * que es como Excel en español guarda «CSV (delimitado por comas)».
 */
export async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** Semilla nueva al azar (solo para proponerla; el generador no usa esto). */
export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
