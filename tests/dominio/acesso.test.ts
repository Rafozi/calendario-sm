import { expect, test } from 'vitest';
import { disponivelEm, limiteVisivel, mesBloqueado } from '../../src/dominio/acesso';
import type { Nivel } from '../../src/dominio/tipos';

const nivel = (horizonte_meses: number | null): Nivel => ({
  id: 3, nome: 'P1', tipo: 'visualizacao', horizonte_meses, ve_nao_confirmados: false,
});

test('limiteVisivel', () => {
  expect(limiteVisivel(nivel(null), '2027-01-31')).toBeNull();
  expect(limiteVisivel(nivel(1), '2027-01-31')).toBe('2027-02-28');
  expect(limiteVisivel({ ...nivel(1), tipo: 'edicao' }, '2027-01-31')).toBeNull();
});

test('mesBloqueado quando o 1º dia passa do limite', () => {
  expect(mesBloqueado(2027, 3, '2027-02-28')).toBe(true);
  expect(mesBloqueado(2027, 2, '2027-02-28')).toBe(false);
  expect(mesBloqueado(2030, 1, null)).toBe(false);
});

test('disponivelEm: quando o mês entra no horizonte', () => {
  expect(disponivelEm(2027, 6, 3)).toBe('2027-03-01');
});
