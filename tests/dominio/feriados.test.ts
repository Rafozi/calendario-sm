import { expect, test } from 'vitest';
import { feriadosNacionais, pascoa } from '../../src/dominio/calculadoras/feriados';
import { datasComemorativas, enesimoDiaDaSemana } from '../../src/dominio/calculadoras/comemorativas';

test('pascoa', () => {
  expect(pascoa(2025)).toBe('2025-04-20');
  expect(pascoa(2026)).toBe('2026-04-05');
  expect(pascoa(2027)).toBe('2027-03-28');
});

test('feriados 2027 conferem com a planilha', () => {
  const f = feriadosNacionais(2027);
  const por = Object.fromEntries(f.map((x) => [x.data, x.nome]));
  expect(f).toHaveLength(13);
  expect(por['2027-02-09']).toBe('Carnaval');
  expect(por['2027-03-26']).toBe('Sexta-feira Santa');
  expect(por['2027-04-21']).toBe('Tiradentes');
  expect(por['2027-05-27']).toBe('Corpus Christi');
  expect(por['2027-11-20']).toBe('Dia da Consciência Negra');
  expect(f.map((x) => x.data)).toEqual([...f.map((x) => x.data)].sort());
});

test('enesimoDiaDaSemana', () => {
  expect(enesimoDiaDaSemana(2027, 5, 0, 2)).toBe('2027-05-09');
  expect(enesimoDiaDaSemana(2027, 1, 6, 1)).toBe('2027-01-02');
});

test('comemorativas 2027', () => {
  expect(datasComemorativas(2027)).toEqual([
    { data: '2027-03-28', nome: 'Páscoa' },
    { data: '2027-05-09', nome: 'Dia das Mães' },
    { data: '2027-08-08', nome: 'Dia dos Pais' },
  ]);
});
