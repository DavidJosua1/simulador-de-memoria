import type { FormState } from '../model';
import { parseScenario } from '../scenario';
import fragmentacion from './fragmentacion-externa.json?raw';
import roundRobin from './round-robin.json?raw';
import srtfVsFcfs from './srtf-vs-fcfs.json?raw';
import taller from './taller.json?raw';

/** Escenario de demostración, cargable desde el selector "Ejemplos". */
export interface Example {
  id: string;
  title: string;
  description: string;
  form: FormState;
}

/**
 * Lee un ejemplo con el mismo parser que los archivos del usuario. Un ejemplo
 * no válido es un error de programación: lanza (y lo detectan las pruebas).
 */
function load(id: string, text: string): Example {
  const r = parseScenario(text);
  if (!r.ok) {
    throw new Error(`Ejemplo ${id} no válido: ${r.errors.map((e) => e.message).join(' ')}`);
  }
  const { form, title, description } = r.value;
  if (!title || !description) throw new Error(`Ejemplo ${id}: falta titulo o descripcion.`);
  return { id, title, description, form };
}

export const EXAMPLES: Example[] = [
  load('taller', taller),
  load('fragmentacion-externa', fragmentacion),
  load('srtf-vs-fcfs', srtfVsFcfs),
  load('round-robin', roundRobin),
];
