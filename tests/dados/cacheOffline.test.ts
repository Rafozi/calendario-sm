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

test('guarda no máximo MAX_ENTRADAS cópias; a menos usada sai primeiro', async () => {
  const { MAX_ENTRADAS } = await import('../../src/dados/cacheOffline');
  for (let i = 0; i <= MAX_ENTRADAS; i++) salvarCache(`dados:${i}`, i);
  expect(lerCache('dados:0')).toBeNull();
  expect(lerCache<number>('dados:1')?.dados).toBe(1);
  salvarCache('dados:1', 1); // volta para a frente
  salvarCache('dados:extra', 0);
  expect(lerCache('dados:1')).not.toBeNull();
  expect(lerCache('dados:2')).toBeNull();
});

test('ao sair apaga os dados e mantém as preferências do aparelho', async () => {
  const { limparCacheDeDados } = await import('../../src/dados/cacheOffline');
  localStorage.setItem('calmr:dica-instalar-fechada', '1');
  localStorage.setItem('calmr:dados:antigo:sem-indice', '{}');
  salvarCache('dados:2027-01:2027-02', [1]);
  limparCacheDeDados();
  expect(lerCache('dados:2027-01:2027-02')).toBeNull();
  expect(localStorage.getItem('calmr:dados:antigo:sem-indice')).toBeNull();
  expect(localStorage.getItem('calmr:dica-instalar-fechada')).toBe('1');
});
