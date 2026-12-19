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
