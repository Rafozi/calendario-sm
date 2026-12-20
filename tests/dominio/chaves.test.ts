import { expect, test } from 'vitest';
import { anoDaChave } from '../../src/dominio/chaves';

const uuid = '3f2a2027-2027-4abc-8def-202720272027';

test('lê o ano de todos os formatos de chave de geração', () => {
  expect(anoDaChave(`${uuid}:2027-01-02`)).toBe(2027);
  expect(anoDaChave(`${uuid}:2027-07`)).toBe(2027);
  expect(anoDaChave(`${uuid}:2028:1`)).toBe(2028);
  expect(anoDaChave(`${uuid}:2029:mes3:1`)).toBe(2029);
  expect(anoDaChave('lua:2027-12-27')).toBe(2027);
  expect(anoDaChave('feriado:2027-02-09:Carnaval')).toBe(2027);
  expect(anoDaChave('comemorativa:2027-05-09:Dia das Mães')).toBe(2027);
  expect(anoDaChave(`aniversario:${uuid}:2030`)).toBe(2030);
});

test('chave sem ano devolve null', () => {
  expect(anoDaChave('qualquer')).toBeNull();
  expect(anoDaChave(`${uuid}:x:1`)).toBeNull();
});
