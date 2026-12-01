/** Número con coma decimal y como mucho `decimals` decimales (sin ceros sobrantes). */
export function num(n: number, decimals = 2): string {
  return String(Number(n.toFixed(decimals))).replace('.', ',');
}

/** Ticks → segundos, p. ej. 21 → "2,1 s". */
export const secs = (ticks: number, decimals = 2) => `${num(ticks / 10, decimals)} s`;

/** k y %: "22k (55%)". */
export const kPct = (k: number, pct: number) => `${num(k)}k (${num(pct)}%)`;
