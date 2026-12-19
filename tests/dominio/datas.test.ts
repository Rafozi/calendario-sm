import { describe, expect, test } from 'vitest';
import {
  diaDaSemana, diferencaDias, formatarDataCurta, gradeDoMes,
  hojeBrasil, somarDias, somarMeses,
} from '../../src/dominio/datas';

describe('datas', () => {
  test('somarDias atravessa ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2027-03-01', -1)).toBe('2027-02-28');
  });
  test('diferencaDias', () => {
    expect(diferencaDias('2027-01-01', '2027-03-02')).toBe(60);
    expect(diferencaDias('2027-03-02', '2027-01-01')).toBe(-60);
  });
  test('diaDaSemana: 01/01/2027 é sexta', () => {
    expect(diaDaSemana('2027-01-01')).toBe(5);
  });
  test('somarMeses limita ao fim do mês (igual ao Postgres)', () => {
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(somarMeses('2027-11-15', 3)).toBe('2028-02-15');
    expect(somarMeses('2027-03-10', -3)).toBe('2026-12-10');
  });
  test('hojeBrasil usa America/Sao_Paulo', () => {
    expect(hojeBrasil(new Date('2027-01-01T02:00:00Z'))).toBe('2026-12-31');
    expect(hojeBrasil(new Date('2027-01-01T03:00:00Z'))).toBe('2027-01-01');
  });
  test('gradeDoMes jan/2027 começa na segunda 28/12 e tem 5 semanas', () => {
    const g = gradeDoMes(2027, 1);
    expect(g).toHaveLength(5);
    expect(g[0][0]).toBe('2026-12-28');
    expect(g[0][6]).toBe('2027-01-03');
    expect(g[4][6]).toBe('2027-01-31');
  });
  test('gradeDoMes fev/2027 começa na segunda 01/02', () => {
    expect(gradeDoMes(2027, 2)[0][0]).toBe('2027-02-01');
  });
  test('formatarDataCurta', () => {
    expect(formatarDataCurta('2027-01-14')).toBe('qui, 14/01');
  });
});

import { anoDePlanejamento } from '../../src/dominio/datas';
test('anoDePlanejamento: até setembro o ano atual; de outubro em diante o seguinte', () => {
  expect(anoDePlanejamento('2026-09-30')).toBe(2026);
  expect(anoDePlanejamento('2026-10-01')).toBe(2027);
  expect(anoDePlanejamento('2026-12-19')).toBe(2027);
});
