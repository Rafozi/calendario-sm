import { expect, test } from 'vitest';
import { validarAniversario } from '../../src/dominio/aniversario';
import { aniversariosDoAno } from '../../src/dominio/calculadoras/aniversarios';

test('aceita datas reais, inclusive 29/02', () => {
  expect(validarAniversario(12, 3)).toBeNull();
  expect(validarAniversario(31, 12)).toBeNull();
  expect(validarAniversario(29, 2)).toBeNull();
});

test('recusa dia que o mês não tem, dia vazio e mês fora de 1 a 12', () => {
  expect(validarAniversario(30, 2)).toBe('Fevereiro só vai até o dia 29.');
  expect(validarAniversario(31, 4)).toBe('Abril só vai até o dia 30.');
  expect(validarAniversario(0, 5)).toBe('Informe o dia.');
  expect(validarAniversario(Number.NaN, 5)).toBe('Informe o dia.');
  expect(validarAniversario(10, 13)).toBe('Informe um mês de 1 a 12.');
});

test('aniversário em 29/02 aparece em 28/02 nos anos não bissextos', () => {
  const a = [{ id: 'm1', nome: 'M. Teste', dia: 29, mes: 2 }];
  expect(aniversariosDoAno(2027, a)[0].data).toBe('2027-02-28');
  expect(aniversariosDoAno(2028, a)[0].data).toBe('2028-02-29');
});
