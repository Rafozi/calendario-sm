import { describe, expect, test } from 'vitest';
import { condicaoLivre, frequenciaMinima } from '../../../src/dominio/motor/modelos/frequencia';
import { T, ctx, premissa, reg } from './fixtures';

describe('condicao_livre', () => {
  test('Instrutiva com sábado anterior ocupado', () => {
    const p = premissa('condicao_livre', T.instrutiva, { exige: 'dia_anterior' }, 'preferencia');
    const esc = reg(T.escala, '2027-01-02'); const i = reg(T.instrutiva, '2027-01-03');
    const a = condicaoLivre(p, ctx([esc, i, reg(T.instrutiva, '2027-01-10')]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([i.id, esc.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva em 03/01: o dia anterior (02/01) não está livre');
  });
  test('Caráter Instrutivo numa sexta exige o fim de semana seguinte livre', () => {
    const p = premissa('condicao_livre', T.ci, { exige: 'fim_de_semana' });
    const ci = reg(T.ci, '2027-01-29');
    expect(condicaoLivre(p, ctx([ci, reg(T.casamento, '2027-01-30'), reg(T.lua, '2027-01-31')]))).toEqual([]);
    expect(condicaoLivre(p, ctx([ci, reg(T.casal, '2027-01-30')]))[0].mensagem)
      .toBe('Sessão de Caráter Instrutivo em 29/01: o fim de semana 30/01–31/01 não está livre');
  });
  test('Direção no próprio dia: só ela não ocupa', () => {
    const p = premissa('condicao_livre', T.direcao, { exige: 'proprio_dia' });
    expect(condicaoLivre(p, ctx([reg(T.direcao, '2027-02-13')]))).toEqual([]);
    expect(condicaoLivre(p, ctx([reg(T.direcao, '2027-02-06'), reg(T.escala, '2027-02-06')]))[0].mensagem)
      .toBe('Sessão da Direção em 06/02: o dia tem outra sessão');
  });
});

describe('frequencia_minima', () => {
  test('fim de semana livre por mês', () => {
    const p = premissa('frequencia_minima', null, { quantidade: 1, periodo: 'mes', alvo: 'fim_de_semana_livre' });
    // janeiro: sábados 02, 09, 16, 23, 30 todos ocupados
    const jan = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30'].map((d) => reg(T.escala, d));
    const a = frequenciaMinima(p, ctx(jan));
    expect(a.map((x) => x.mensagem)).toEqual(['Nenhum fim de semana livre em janeiro']);
    expect(a[0].chave).toBe(`${p.id}:janeiro`);
  });
  test('domingo ocupado também tira o fim de semana', () => {
    const p = premissa('frequencia_minima', null, { quantidade: 1, periodo: 'mes', alvo: 'fim_de_semana_livre' });
    const regs = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23'].map((d) => reg(T.escala, d));
    expect(frequenciaMinima(p, ctx([...regs, reg(T.instrutiva, '2027-01-31')])).map((x) => x.mensagem))
      .toEqual(['Nenhum fim de semana livre em janeiro']);
    expect(frequenciaMinima(p, ctx(regs))).toEqual([]);
  });
  test('Casal 1 por semestre', () => {
    const p = premissa('frequencia_minima', T.casal, { quantidade: 1, periodo: 'semestre' });
    expect(frequenciaMinima(p, ctx([reg(T.casal, '2027-01-30')])).map((x) => x.mensagem))
      .toEqual(['2º semestre: 0 Sessão de Casal (mínimo 1)']);
  });
  test('Extra por bimestre, exceto com Transmissão extra', () => {
    const p = premissa('frequencia_minima', T.extra,
      { quantidade: 1, periodo: 'bimestre', excetoSe: { tipoId: T.transmissao, naoNoSabado: [1, 3] } }, 'preferencia');
    const regs = [
      reg(T.extra, '2027-01-07'),          // jan–fev ok
      reg(T.transmissao, '2027-03-20'),    // 3º sábado: não é extra
      reg(T.transmissao, '2027-05-22'),    // 4º sábado: extra → pula mai–jun
      reg(T.extra, '2027-07-08'), reg(T.extra, '2027-09-09'), reg(T.extra, '2027-11-04'),
    ];
    expect(frequenciaMinima(p, ctx(regs)).map((x) => x.mensagem)).toEqual(['mar–abr: 0 Sessão Extra (irmandade) (mínimo 1)']);
  });
  test('Caráter Instrutivo pelo menos 1 no ano', () => {
    const p = premissa('frequencia_minima', T.ci, { quantidade: 1, periodo: 'ano' });
    expect(frequenciaMinima(p, ctx([])).map((x) => x.mensagem)).toEqual(['2027: 0 Sessão de Caráter Instrutivo (mínimo 1)']);
  });
});
