import { expect, test } from 'vitest';
import { plural } from '../../src/dominio/plural';

test('singular só para 1; plural para 0 e para mais', () => {
  expect(plural(1, 'registro')).toBe('1 registro');
  expect(plural(0, 'registro')).toBe('0 registros');
  expect(plural(3, 'selecionado')).toBe('3 selecionados');
  expect(plural(2, 'mês', 'meses')).toBe('2 meses');
});
