import { expect, test } from 'vitest';
import { COR_REGIONAL, FILTRO_PADRAO, corDoRegistro, filtrar, registrosPorDia } from '../../src/dominio/visual';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';

const tipo: TipoRegistro = { id: 't1', codigo: null, nome: 'Escala', categoria: 'evento', cor: '#2563eb', e_sessao: true };
const r = (id: string, extra: Partial<Registro> = {}): Registro => ({
  id, tipo_id: 't1', data: '2027-01-02', hora: null, titulo: id, descricao: null,
  status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: '', ...extra,
});

test('cor: regional usa cor única', () => {
  expect(corDoRegistro(r('a'), tipo)).toBe('#2563eb');
  expect(corDoRegistro(r('b', { origem: 'regional' }), tipo)).toBe(COR_REGIONAL);
  expect(corDoRegistro(r('c'), undefined)).toBe('#6b7280');
});

test('filtrar por origem e tipo', () => {
  const regs = [r('a'), r('b', { origem: 'regional' }), r('c', { tipo_id: 't2' })];
  expect(filtrar(regs, FILTRO_PADRAO).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  expect(filtrar(regs, { ...FILTRO_PADRAO, origem: 'regional' }).map((x) => x.id)).toEqual(['b']);
  expect(filtrar(regs, { ...FILTRO_PADRAO, origem: 'local' }).map((x) => x.id)).toEqual(['a', 'c']);
  expect(filtrar(regs, { ...FILTRO_PADRAO, tiposOcultos: new Set(['t2']) }).map((x) => x.id)).toEqual(['a', 'b']);
});

test('registrosPorDia aceita vários no mesmo dia', () => {
  const m = registrosPorDia([r('a'), r('b'), r('c', { data: '2027-01-03' })]);
  expect(m.get('2027-01-02')?.map((x) => x.id)).toEqual(['a', 'b']);
  expect(m.get('2027-01-03')).toHaveLength(1);
});
