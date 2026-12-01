/** Paleta de los primeros 10 procesos; el mismo color se usa en la RAM y en el Gantt. */
const PALETTE = [
  '#4e79a7',
  '#f28e2b',
  '#59a14f',
  '#e15759',
  '#b07aa1',
  '#edc948',
  '#76b7b2',
  '#ff9da7',
  '#9c755f',
  '#8cd17d',
];

/** Ángulo áureo en grados: 360 · (1 − 1/φ). Repartido así, el tono no se repite. */
const GOLDEN_ANGLE = 137.50776405003785;
/** Tono del índice 10, el primero generado. */
const HUE_START = 200;

/**
 * Color de un índice de paleta: los 10 primeros salen de la paleta fija y, a
 * partir del 10 (proceso 11), se generan en HSL girando el tono por el ángulo
 * áureo. Saturación y luminosidad fijas para que el texto oscuro se lea encima.
 */
export function colorAt(index: number): string {
  if (index < PALETTE.length) return PALETTE[index];
  const hue = (HUE_START + (index - PALETTE.length) * GOLDEN_ANGLE) % 360;
  return `hsl(${hue.toFixed(1)} 62% 64%)`;
}

/** pid → color, a partir de pares (pid, índice de paleta). */
export function colorMap(entries: [pid: string, colorIndex: number][]): Map<string, string> {
  return new Map(entries.map(([pid, c]) => [pid, colorAt(c)]));
}
