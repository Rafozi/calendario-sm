import { describe, expect, test } from 'vitest';
import {
  alerta, conta, diaLivre, fmt, nEsimoDiaSemana, nomeTipo, ocorrencias, ordemNoMes, sabadoDoFimDeSemana,
} from '../../../src/dominio/motor/contexto';
import { T, ctx, premissa, reg } from './fixtures';

describe('apoio do motor', () => {
  test('conta só pendente e confirmado', () => {
    expect(conta(reg(T.escala, '2027-01-02'))).toBe(true);
    expect(conta(reg(T.escala, '2027-01-02', { status: 'pendente' }))).toBe(true);
    expect(conta(reg(T.escala, '2027-01-02', { status: 'descartado' }))).toBe(false);
    expect(conta(reg(T.lua, '2027-01-02'))).toBe(false);
  });

  test('ocorrencias filtra tipo, status e ano e ordena por data', () => {
    const a = reg(T.escala, '2027-01-16'); const b = reg(T.escala, '2027-01-02');
    const c = reg(T.escala, '2026-12-19'); const d = reg(T.escala, '2027-01-09', { status: 'descartado' });
    const x = ctx([a, b, c, d, reg(T.casal, '2027-01-30')]);
    expect(ocorrencias(x, T.escala).map((r) => r.id)).toEqual([c.id, b.id, a.id]);
    expect(ocorrencias(x, T.escala, 2027).map((r) => r.id)).toEqual([b.id, a.id]);
  });

  test('diaLivre ignora informações, não-sessões, descartados e o registro indicado', () => {
    const esc = reg(T.escala, '2027-01-02');
    const x = ctx([esc, reg(T.lua, '2027-01-03'), reg(T.casamento, '2027-01-03'),
      reg(T.escala, '2027-01-09', { status: 'descartado' })]);
    expect(diaLivre(x, '2027-01-02')).toBe(false);
    expect(diaLivre(x, '2027-01-02', esc.id)).toBe(true);
    expect(diaLivre(x, '2027-01-03')).toBe(true);
    expect(diaLivre(x, '2027-01-09')).toBe(true);
  });

  test('n-ésimo dia da semana e ordem no mês', () => {
    expect(nEsimoDiaSemana(2027, 1, 6, 1)).toBe('2027-01-02');
    expect(nEsimoDiaSemana(2027, 1, 6, 3)).toBe('2027-01-16');
    expect(nEsimoDiaSemana(2027, 1, 6, 5)).toBe('2027-01-30');
    expect(nEsimoDiaSemana(2027, 2, 6, 5)).toBeNull();
    expect(ordemNoMes('2027-01-30')).toBe(5);
    expect(ordemNoMes('2027-01-02')).toBe(1);
  });

  test('sábado do fim de semana de sexta, sábado e domingo', () => {
    expect(sabadoDoFimDeSemana('2027-01-29')).toBe('2027-01-30');
    expect(sabadoDoFimDeSemana('2027-01-30')).toBe('2027-01-30');
    expect(sabadoDoFimDeSemana('2027-01-31')).toBe('2027-01-30');
  });

  test('formatação, nome de tipo e alerta', () => {
    expect(fmt('2027-03-07')).toBe('07/03');
    expect(nomeTipo(ctx([]), T.instrutiva)).toBe('Sessão Instrutiva');
    expect(nomeTipo(ctx([]), 'nao-existe')).toBe('tipo removido');
    const p = premissa('intervalo', T.instrutiva, {}, 'preferencia', 'p1');
    expect(alerta(p, 'a:b', ['a', 'b'], 'msg', 'faça X')).toEqual({
      chave: 'p1:a:b', forca: 'preferencia', premissaId: 'p1',
      registrosIds: ['a', 'b'], mensagem: 'msg', correcaoSugerida: 'faça X',
    });
  });
});
