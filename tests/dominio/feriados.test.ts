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
  expect(por['2027-02-08']).toBe('Segunda de Carnaval (ponto facultativo)');
  expect(por['2027-02-09']).toBe('Carnaval (ponto facultativo)');
  expect(por['2027-03-26']).toBe('Sexta-feira Santa');
  expect(por['2027-04-21']).toBe('Tiradentes');
  expect(por['2027-05-27']).toBe('Corpus Christi (ponto facultativo)');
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

// Páscoa: tabela oficial (calendário gregoriano). Carnaval = Páscoa − 47; Sexta Santa = −2; Corpus Christi = +60.
const PASCOAS: Record<number, string> = {
  2026: '2026-04-05', 2027: '2027-03-28', 2028: '2028-04-16', 2029: '2029-04-01', 2030: '2030-04-21',
  2031: '2031-04-13', 2032: '2032-03-28', 2033: '2033-04-17', 2034: '2034-04-09', 2035: '2035-03-25',
};
const CARNAVAIS: Record<number, string> = {
  2026: '2026-02-17', 2027: '2027-02-09', 2028: '2028-02-29', 2029: '2029-02-13', 2030: '2030-03-05',
  2031: '2031-02-25', 2032: '2032-02-10', 2033: '2033-03-01', 2034: '2034-02-21', 2035: '2035-02-06',
};
const SEXTAS: Record<number, string> = {
  2026: '2026-04-03', 2027: '2027-03-26', 2028: '2028-04-14', 2029: '2029-03-30', 2030: '2030-04-19',
  2031: '2031-04-11', 2032: '2032-03-26', 2033: '2033-04-15', 2034: '2034-04-07', 2035: '2035-03-23',
};
const CORPUS: Record<number, string> = {
  2026: '2026-06-04', 2027: '2027-05-27', 2028: '2028-06-15', 2029: '2029-05-31', 2030: '2030-06-20',
  2031: '2031-06-12', 2032: '2032-05-27', 2033: '2033-06-16', 2034: '2034-06-08', 2035: '2035-05-24',
};

test.each(Object.keys(PASCOAS).map(Number))('Páscoa, Carnaval, Sexta-feira Santa e Corpus Christi de %i', (ano) => {
  expect(pascoa(ano)).toBe(PASCOAS[ano]);
  const por = Object.fromEntries(feriadosNacionais(ano).map((x) => [x.nome, x.data]));
  expect(por['Carnaval (ponto facultativo)']).toBe(CARNAVAIS[ano]);
  expect(por['Sexta-feira Santa']).toBe(SEXTAS[ano]);
  expect(por['Corpus Christi (ponto facultativo)']).toBe(CORPUS[ano]);
});

test('Carnaval e Corpus Christi são ponto facultativo; a chave continua a mesma de antes', () => {
  const f = feriadosNacionais(2027);
  const carnaval = f.find((x) => x.data === '2027-02-09')!;
  expect(carnaval.chave).toBe('Carnaval');
  expect(f.filter((x) => x.nome.includes('ponto facultativo')).map((x) => x.chave))
    .toEqual(['Carnaval (segunda)', 'Carnaval', 'Corpus Christi']);
  expect(f.find((x) => x.nome === 'Natal')!.chave).toBe('Natal');
});
