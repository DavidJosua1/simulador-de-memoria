import { describe, expect, it } from 'vitest';
import { simulate } from '../engine';
import { parseProcessCsv, resultsToCsv, splitLine } from './csv';
import { formatErrors } from './fileError';
import { buildInput, tallerForm } from './model';

const ok = (text: string) => {
  const r = parseProcessCsv(text);
  if (!r.ok) throw new Error(formatErrors(r.errors).join('\n'));
  return r.value;
};
const errors = (text: string) => {
  const r = parseProcessCsv(text);
  if (r.ok) throw new Error('se esperaba un error');
  return formatErrors(r.errors);
};

describe('splitLine', () => {
  it('parte por el separador y quita espacios', () => {
    expect(splitLine(' 4 ; 0,3 ;0', ';')).toEqual(['4', '0,3', '0']);
    expect(splitLine('4,0.3,', ',')).toEqual(['4', '0.3', '']);
    expect(splitLine('', ',')).toEqual(['']);
  });

  it('admite campos entre comillas con el separador y comillas escapadas', () => {
    expect(splitLine('4,"0,3", "1,5"', ',')).toEqual(['4', '0,3', '1,5']);
    expect(splitLine('"a ""b""",c', ',')).toEqual(['a "b"', 'c']);
  });

  it('devuelve null si las comillas están mal cerradas', () => {
    expect(splitLine('4,"0,3', ',')).toBeNull();
    expect(splitLine('4,"0"3,1', ',')).toBeNull();
  });
});

describe('parseProcessCsv', () => {
  it('lee un CSV de Excel en español: ; y coma decimal, BOM y CRLF', () => {
    const text = '﻿memoria_k;duracion_s;llegada_s\r\n4;0,3;0\r\n2;0,1;1,5\r\n';
    expect(ok(text)).toEqual([
      { memory: 4, burst: 3, arrival: 0 },
      { memory: 2, burst: 1, arrival: 15 },
    ]);
  });

  it('lee separador coma con punto decimal o coma decimal entre comillas', () => {
    expect(ok('memoria_k,duracion_s,llegada_s\n4,0.3,0\n7,"0,5","1,2"\n')).toEqual([
      { memory: 4, burst: 3, arrival: 0 },
      { memory: 7, burst: 5, arrival: 12 },
    ]);
  });

  it('acepta columnas en otro orden, mayúsculas, tildes y columnas extra', () => {
    const text = 'Llegada_s;notas;DURACIÓN_S;Memoria_K\n0,2;hola;0,4;15\n';
    expect(ok(text)).toEqual([{ memory: 15, burst: 4, arrival: 2 }]);
  });

  it('sin cabecera si la primera línea tiene números: orden memoria, duración, llegada', () => {
    expect(ok('4;0,3;0\n12;0,2;1\n')).toEqual([
      { memory: 4, burst: 3, arrival: 0 },
      { memory: 12, burst: 2, arrival: 10 },
    ]);
    expect(ok('8,0.8\n')).toEqual([{ memory: 8, burst: 8, arrival: 0 }]);
  });

  it('llegada_s es opcional: sin columna o con la celda vacía vale 0', () => {
    expect(ok('memoria_k;duracion_s\n4;0,3\n')).toEqual([{ memory: 4, burst: 3, arrival: 0 }]);
    expect(ok('memoria_k;duracion_s;llegada_s\n4;0,3;\n')).toEqual([
      { memory: 4, burst: 3, arrival: 0 },
    ]);
  });

  it('salta líneas vacías y filas vacías de Excel, sin perder la numeración', () => {
    const text = '\nmemoria_k;duracion_s;llegada_s\n;;\n4;0,3;0\n\n2;abc;0\n';
    expect(errors(text)).toEqual(['Línea 6: duracion_s "abc" no es un número.']);
  });

  it('informa todos los errores con su línea', () => {
    const text = [
      'memoria_k;duracion_s;llegada_s',
      '4;0,3;0',
      '2,5;0,1;0',
      '7;0,35;0',
      '8;0;-1',
      ';0,2;0',
      '1;0,1;0;9',
      '3;"0,1;0',
    ].join('\n');
    expect(errors(text)).toEqual([
      'Línea 3: memoria_k debe ser un entero > 0 (es 2,5).',
      'Línea 4: duracion_s debe ser múltiplo de 0,1 s (es 0,35).',
      'Línea 5: duracion_s debe ser > 0 (es 0).',
      'Línea 5: llegada_s debe ser ≥ 0 (es -1).',
      'Línea 6: falta memoria_k.',
      'Línea 7: hay 4 campos y se esperaban como mucho 3.',
      'Línea 8: comillas mal cerradas.',
    ]);
  });

  it('con separador coma, una coma decimal sin comillas da un error con pista', () => {
    expect(errors('memoria_k,duracion_s,llegada_s\n4,0,3,0\n')).toEqual([
      'Línea 2: hay 4 campos y se esperaban como mucho 3. ' +
        'Si usas coma decimal, separa las columnas con ; o pon el número entre comillas.',
    ]);
  });

  it('rechaza una cabecera sin las columnas obligatorias o con columnas repetidas', () => {
    expect(errors('mem;dur\n4;0,3\n')[0]).toMatch(/^Línea 1: falta la columna memoria_k\./);
    expect(errors('memoria_k;duracion_s;memoria_k\n4;0,3;4\n')).toEqual([
      'Línea 1: la columna memoria_k está repetida.',
    ]);
  });

  it('rechaza un archivo vacío o sin procesos', () => {
    expect(errors('')).toEqual(['El archivo está vacío.']);
    expect(errors('memoria_k;duracion_s;llegada_s\n\n')).toEqual(['El archivo no tiene procesos.']);
  });

  it('muestra como mucho 10 errores y resume el resto', () => {
    const text = 'memoria_k;duracion_s\n' + 'x;1\n'.repeat(13);
    const lines = errors(text);
    expect(lines).toHaveLength(11);
    expect(lines[10]).toBe('… y 3 errores más.');
  });

  it('no valida que el proceso quepa: eso lo informa el motor', () => {
    expect(ok('99;0,1;0')).toEqual([{ memory: 99, burst: 1, arrival: 0 }]);
  });
});

describe('resultsToCsv', () => {
  const { config, processes } = buildInput(tallerForm());
  const result = simulate(config, processes);
  const csv = resultsToCsv(result);

  it('genera ; con coma decimal, BOM y CRLF', () => {
    const lines = csv.split('\r\n');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(lines[0]).toBe(
      '﻿proceso;memoria_k;llegada_s;duracion_s;entrada_ram_s;primera_cpu_s;fin_s;retorno_s;espera_s',
    );
    expect(lines).toHaveLength(processes.length + 2); // cabecera + filas + final vacío
    const p1 = result.processes[0];
    expect(lines[1]).toBe(
      ['P1', '4', '0', '0,3', '0', '0', p1.finish / 10, p1.turnaround / 10, p1.waiting / 10]
        .map((v) => String(v).replace('.', ','))
        .join(';'),
    );
    expect(lines[5].split(';').slice(0, 4)).toEqual(['P5', '8', '0', '0,8']);
  });

  it('se puede volver a importar como procesos', () => {
    expect(ok(csv)).toEqual(processes.map((p) => ({ memory: p.memory, burst: p.burst, arrival: 0 })));
  });
});
