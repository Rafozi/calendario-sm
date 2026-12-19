import { expect, test } from 'vitest';
import { anteriores, proximos, rotuloDistancia } from '../../src/dominio/lista';
import type { Registro } from '../../src/dominio/tipos';

const r = (id: string, data: string, hora: string | null = null, titulo = id): Registro => ({
  id, tipo_id: 't', data, hora, titulo, descricao: null, status: 'confirmado',
  origem: 'manual', chave_geracao: null, atualizado_em: '',
});

test('proximos: a partir de hoje, crescente, agrupado por mês', () => {
  const regs = [r('c', '2027-02-03'), r('a', '2027-01-10', '19:30'), r('x', '2027-01-09'),
    r('b', '2027-01-10'), r('d', '2027-01-10', '08:00')];
  const g = proximos(regs, '2027-01-10');
  expect(g.map((x) => x.chave)).toEqual(['2027-01', '2027-02']);
  expect(g[0].titulo).toBe('Janeiro de 2027');
  expect(g[0].itens.map((x) => x.id)).toEqual(['b', 'd', 'a']);
});

test('anteriores: antes de hoje, decrescente', () => {
  const regs = [r('a', '2027-01-01'), r('b', '2027-01-05'), r('c', '2027-01-10')];
  expect(anteriores(regs, '2027-01-10').flatMap((g) => g.itens.map((x) => x.id))).toEqual(['b', 'a']);
});

test('rotuloDistancia', () => {
  expect(rotuloDistancia('2027-01-10', '2027-01-10')).toBe('hoje');
  expect(rotuloDistancia('2027-01-10', '2027-01-11')).toBe('amanhã');
  expect(rotuloDistancia('2027-01-10', '2027-01-15')).toBe('em 5 dias');
  expect(rotuloDistancia('2027-01-10', '2027-01-09')).toBe('ontem');
  expect(rotuloDistancia('2027-01-10', '2027-01-01')).toBe('há 9 dias');
});
