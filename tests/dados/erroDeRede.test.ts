import { expect, test } from 'vitest';
import { chaveDoIntervalo, ehErroDeRede } from '../../src/app/erroDeRede';

test('só falha de rede vira "sem conexão"', () => {
  expect(ehErroDeRede(new TypeError('Failed to fetch'), true)).toBe(true);
  expect(ehErroDeRede({ message: 'TypeError: Failed to fetch', code: '' }, true)).toBe(true);
  expect(ehErroDeRede({ message: 'Load failed' }, true)).toBe(true);
  expect(ehErroDeRede({ message: 'permission denied for table registros', code: '42501' }, true)).toBe(false);
  expect(ehErroDeRede(new Error('qualquer'), false)).toBe(true);
  expect(ehErroDeRede(new TypeError("Cannot read properties of undefined (reading 'id')"), true)).toBe(false);
  expect(ehErroDeRede(new TypeError('NetworkError when attempting to fetch resource.'), true)).toBe(true);
});

test('chave da cópia offline é por mês, não por dia', () => {
  expect(chaveDoIntervalo('2025-12-20', '2029-02-28')).toBe(chaveDoIntervalo('2025-12-21', '2029-03-01').replace('2029-03', '2029-02'));
  expect(chaveDoIntervalo('2025-12-20', '2029-02-27')).toBe(chaveDoIntervalo('2025-12-21', '2029-02-28'));
});
