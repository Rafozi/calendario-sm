import { expect, test } from 'vitest';
import { fasesDaLua } from '../../src/dominio/calculadoras/luas';

test('2027 tem 49 fases e confere com a planilha', () => {
  const f = fasesDaLua(2027);
  expect(f).toHaveLength(49);
  expect(f.slice(0, 4)).toEqual([
    { data: '2027-01-07', fase: 'nova', nome: 'Lua Nova' },
    { data: '2027-01-15', fase: 'crescente', nome: 'Lua Crescente' },
    { data: '2027-01-22', fase: 'cheia', nome: 'Lua Cheia' },
    { data: '2027-01-29', fase: 'minguante', nome: 'Lua Minguante' },
  ]);
  const por = Object.fromEntries(f.map((x) => [x.data, x.fase]));
  expect(por['2027-02-20']).toBe('cheia');
  expect(por['2027-09-15']).toBe('cheia');
  expect(por['2027-11-20']).toBe('minguante');
  expect(f.at(-1)).toEqual({ data: '2027-12-27', fase: 'nova', nome: 'Lua Nova' });
});

test('virada do ano: as fases continuam na ordem, sem buraco nem repetição, de 2026 a 2032', () => {
  const ORDEM = ['nova', 'crescente', 'cheia', 'minguante'];
  const todas = [2026, 2027, 2028, 2029, 2030, 2031, 2032].flatMap((a) => fasesDaLua(a));
  for (let i = 1; i < todas.length; i++) {
    const [a, b] = [todas[i - 1], todas[i]];
    expect(b.data > a.data, `${a.data} → ${b.data}`).toBe(true);
    const dias = (Date.parse(b.data) - Date.parse(a.data)) / 86_400_000;
    expect(dias, `${a.data} → ${b.data}`).toBeGreaterThanOrEqual(5);
    expect(dias, `${a.data} → ${b.data}`).toBeLessThanOrEqual(9);
    expect(ORDEM.indexOf(b.fase), `${a.data} → ${b.data}`).toBe((ORDEM.indexOf(a.fase) + 1) % 4);
  }
  expect(fasesDaLua(2027).every((f) => f.data.startsWith('2027'))).toBe(true);
});
