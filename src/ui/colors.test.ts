import { describe, expect, it } from 'vitest';
import { colorAt } from './colors';

describe('colorAt', () => {
  it('mantiene la paleta fija para los 10 primeros procesos', () => {
    expect(Array.from({ length: 10 }, (_, i) => colorAt(i))).toEqual([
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
    ]);
  });

  it('desde el proceso 11 genera HSL girando el tono por el ángulo áureo', () => {
    expect(colorAt(10)).toBe('hsl(200.0 62% 64%)');
    expect(colorAt(11)).toBe('hsl(337.5 62% 64%)');
    expect(colorAt(12)).toBe('hsl(115.0 62% 64%)');
  });

  it('no repite colores en cientos de procesos', () => {
    const colors = Array.from({ length: 500 }, (_, i) => colorAt(i));
    expect(new Set(colors).size).toBe(500);
  });
});
