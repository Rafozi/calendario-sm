// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { lerCache, salvarCache } from '../../src/dados/cacheOffline';

test('salva e lê com data', () => {
  salvarCache('k', [1, 2], new Date('2027-01-01T10:00:00Z'));
  expect(lerCache<number[]>('k')).toEqual({ dados: [1, 2], salvoEm: '2027-01-01T10:00:00.000Z' });
});
test('chave inexistente ou corrompida → null', () => {
  expect(lerCache('nada')).toBeNull();
  localStorage.setItem('calmr:ruim', '{');
  expect(lerCache('ruim')).toBeNull();
});
