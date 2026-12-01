import type { SimResult } from '../engine';
import type { FileError, FileResult } from './fileError';
import { num } from './format';
import { checkProcess } from './model';
import type { ProcessValues } from './model';

/** Columnas de procesos, en el orden que se usa cuando el archivo no tiene cabecera. */
const COLUMNS = ['memoria_k', 'duracion_s', 'llegada_s'] as const;
type Column = (typeof COLUMNS)[number];

/** Número con punto o coma decimal (sin miles, sin exponentes, sin hexadecimal). */
const NUMBER_RE = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;
const isNumber = (s: string) => NUMBER_RE.test(s);
const toNumber = (s: string) => Number(s.replace(',', '.'));

/** Nombre de columna normalizado: sin espacios extremos, minúsculas y sin tildes. */
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();

/**
 * Parte una línea en campos. Admite campos entre comillas dobles (con `""`
 * como comilla escapada), que es como Excel guarda un `0,3` si el separador es
 * la coma. Devuelve null si las comillas están mal cerradas.
 */
export function splitLine(line: string, sep: string): string[] | null {
  const out: string[] = [];
  let i = 0;
  for (;;) {
    while (line[i] === ' ' || line[i] === '\t') i++;
    let field: string;
    if (line[i] === '"') {
      field = '';
      i++;
      for (;;) {
        if (i >= line.length) return null;
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        field += line[i++];
      }
      while (line[i] === ' ' || line[i] === '\t') i++;
      if (i < line.length && line[i] !== sep) return null;
    } else {
      const j = line.indexOf(sep, i);
      const end = j < 0 ? line.length : j;
      field = line.slice(i, end);
      i = end;
    }
    out.push(field.trim());
    if (i >= line.length) return out;
    i++; // separador
  }
}

/** Quita los campos vacíos del final (Excel a veces añade separadores sobrantes). */
function trimTrailing(fields: string[]): string[] {
  let n = fields.length;
  while (n > 0 && fields[n - 1] === '') n--;
  return fields.slice(0, n);
}

/**
 * Lee procesos de un CSV con columnas memoria_k, duracion_s y llegada_s.
 *
 * - Separador `;` si la primera línea con contenido lo tiene; si no, `,`.
 * - Decimales con punto o coma (con separador `,`, la coma decimal va entre comillas).
 * - Si algún campo de la primera línea es un número, no hay cabecera y las
 *   columnas van en el orden memoria_k, duracion_s, llegada_s. Si hay cabecera,
 *   las columnas pueden ir en cualquier orden y las desconocidas se ignoran.
 * - llegada_s es opcional: si falta la columna o la celda está vacía, vale 0.
 * - Las líneas vacías se saltan; los números de línea son los del archivo.
 */
export function parseProcessCsv(text: string): FileResult<ProcessValues[]> {
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  const first = lines.findIndex((l) => l.trim() !== '');
  if (first < 0) return { ok: false, errors: [{ message: 'El archivo está vacío.' }] };

  const sep = lines[first].includes(';') ? ';' : ',';
  const errors: FileError[] = [];
  const fail = (line: number, message: string) => errors.push({ line, message });

  const firstFields = splitLine(lines[first], sep);
  if (firstFields === null) {
    fail(first + 1, 'comillas mal cerradas.');
    return { ok: false, errors };
  }

  // Posición de cada columna; -1 si el archivo no la tiene.
  const index: Record<Column, number> = { memoria_k: 0, duracion_s: 1, llegada_s: 2 };
  let maxFields: number = COLUMNS.length;
  let dataStart = first;
  const hasHeader = !firstFields.some(isNumber);
  if (hasHeader) {
    const header = trimTrailing(firstFields);
    maxFields = header.length;
    dataStart = first + 1;
    for (const c of COLUMNS) index[c] = -1;
    header.forEach((h, i) => {
      const name = normalize(h) as Column;
      if (!COLUMNS.includes(name)) return;
      if (index[name] >= 0) fail(first + 1, `la columna ${name} está repetida.`);
      else index[name] = i;
    });
    for (const c of ['memoria_k', 'duracion_s'] as const) {
      if (index[c] < 0) {
        fail(
          first + 1,
          `falta la columna ${c}. La cabecera debe tener memoria_k, duracion_s y llegada_s ` +
            '(o el archivo puede no tener cabecera, con las columnas en ese orden).',
        );
      }
    }
    if (errors.length > 0) return { ok: false, errors };
  }

  const values: ProcessValues[] = [];
  for (let n = dataStart; n < lines.length; n++) {
    const line = n + 1;
    const raw = splitLine(lines[n], sep);
    if (raw === null) {
      fail(line, 'comillas mal cerradas.');
      continue;
    }
    const fields = trimTrailing(raw);
    if (fields.length === 0) continue; // línea vacía
    if (fields.length > maxFields) {
      const hint =
        sep === ','
          ? ' Si usas coma decimal, separa las columnas con ; o pon el número entre comillas.'
          : '';
      fail(line, `hay ${fields.length} campos y se esperaban como mucho ${maxFields}.${hint}`);
      continue;
    }

    const nums: Partial<Record<Column, number>> = {};
    let bad = false;
    for (const c of COLUMNS) {
      const cell = index[c] < 0 ? '' : (fields[index[c]] ?? '');
      if (cell === '') {
        if (c === 'llegada_s') nums[c] = 0;
        else {
          fail(line, `falta ${c}.`);
          bad = true;
        }
      } else if (!isNumber(cell)) {
        fail(line, `${c} "${cell}" no es un número.`);
        bad = true;
      } else {
        nums[c] = toNumber(cell);
      }
    }
    if (bad) continue;

    const r = checkProcess(nums.memoria_k!, nums.duracion_s!, nums.llegada_s!);
    if (r.ok) values.push(r.value);
    else for (const m of r.errors) fail(line, m);
  }

  if (errors.length > 0) return { ok: false, errors };
  if (values.length === 0) {
    return { ok: false, errors: [{ message: 'El archivo no tiene procesos.' }] };
  }
  return { ok: true, value: values };
}

/** Ticks → segundos con coma decimal, p. ej. 21 → "2,1". */
const sec = (ticks: number) => num(ticks / 10, 1);

/**
 * Resultados por proceso en CSV para Excel en español: separador `;`, coma
 * decimal, BOM UTF-8 y fin de línea CRLF. Incluye memoria_k, duracion_s y
 * llegada_s, así que el archivo se puede volver a importar como procesos.
 */
export function resultsToCsv(result: SimResult): string {
  const header = [
    'proceso',
    'memoria_k',
    'llegada_s',
    'duracion_s',
    'entrada_ram_s',
    'primera_cpu_s',
    'fin_s',
    'retorno_s',
    'espera_s',
  ];
  const rows = result.processes.map((p) => [
    p.id,
    num(p.memory),
    sec(p.arrival),
    sec(p.burst),
    sec(p.admitted),
    sec(p.start),
    sec(p.finish),
    sec(p.turnaround),
    sec(p.waiting),
  ]);
  return '﻿' + [header, ...rows].map((r) => r.join(';')).join('\r\n') + '\r\n';
}
