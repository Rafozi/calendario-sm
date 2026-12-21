import { describe, expect, test } from 'vitest';
import { dataFixaAnual, diaSemana, proximidadeAlvo, recorrenciaMensal } from '../../../src/dominio/motor/modelos/calendario';
import { T, ctx, premissa, reg } from './fixtures';

describe('recorrencia_mensal', () => {
  const p = premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1, 3], meses: [1], tiposAceitos: [T.transmissao] });
  test('sem alertas quando 1º e 3º sábado têm Escala (ou Transmissão aceita)', () => {
    const x = ctx([reg(T.escala, '2027-01-02'), reg(T.transmissao, '2027-01-16')]);
    expect(recorrenciaMensal(p, x)).toEqual([]);
  });
  test('alerta a data que falta; descartado não conta', () => {
    const x = ctx([reg(T.escala, '2027-01-02'), reg(T.escala, '2027-01-16', { status: 'descartado' })]);
    const a = recorrenciaMensal(p, x);
    expect(a).toHaveLength(1);
    expect(a[0].chave).toBe(`${p.id}:2027-01-16`);
    expect(a[0].mensagem).toBe('Falta Sessão de Escala no 3º sábado de janeiro (16/01)');
    expect(a[0].correcaoSugerida).toBe('Registrar Sessão de Escala em 16/01');
  });
  test('sem meses usa o ano todo; apenasReservar não alerta', () => {
    const todos = premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1] });
    expect(recorrenciaMensal(todos, ctx([]))).toHaveLength(12);
    const reserva = premissa('recorrencia_mensal', T.casal, { diaSemana: 6, ocorrencias: [5], apenasReservar: true });
    expect(recorrenciaMensal(reserva, ctx([]))).toEqual([]);
  });
});

describe('data_fixa_anual', () => {
  const p = premissa('data_fixa_anual', T.anual, { datas: [{ dia: 6, mes: 1, nome: 'Reis' }, { dia: 24, mes: 12, nome: 'Natal' }] });
  test('alerta a data fixa sem registro', () => {
    const a = dataFixaAnual(p, ctx([reg(T.anual, '2027-01-06')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Falta Sessão de Escala Anual "Natal" em 24/12']);
  });
});

describe('dia_semana', () => {
  test('Instrutiva fora do domingo gera alerta com o registro', () => {
    const p = premissa('dia_semana', T.instrutiva, { dias: [0] });
    const ok = reg(T.instrutiva, '2027-03-07'); const errada = reg(T.instrutiva, '2027-03-20');
    const a = diaSemana(p, ctx([ok, errada]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([errada.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva em 20/03: deveria ser em domingo');
  });
  test('Casal precisa ser 5º sábado; vários dias aparecem com "ou"', () => {
    const casal = premissa('dia_semana', T.casal, { dias: [6], ocorrencias: [5] });
    expect(diaSemana(casal, ctx([reg(T.casal, '2027-01-30')]))).toEqual([]);
    expect(diaSemana(casal, ctx([reg(T.casal, '2027-01-23')]))[0].mensagem)
      .toBe('Sessão de Casal em 23/01: deveria ser em 5º sábado');
    const ci = premissa('dia_semana', T.ci, { dias: [5, 6] });
    expect(diaSemana(ci, ctx([reg(T.ci, '2027-01-31')]))[0].mensagem)
      .toBe('Sessão de Caráter Instrutivo em 31/01: deveria ser em sexta ou sábado');
  });
  test('ignora ocorrências de outros anos', () => {
    const p = premissa('dia_semana', T.instrutiva, { dias: [0] });
    expect(diaSemana(p, ctx([reg(T.instrutiva, '2026-12-26')]))).toEqual([]);
  });
});

describe('proximidade_alvo', () => {
  const p = premissa('proximidade_alvo', T.transmissao, { tipoOrigemId: T.escala, dia: 22, tolerancia: 3, meses: [1, 3] });
  test('Escala de 20/03 (±3 do dia 22) deveria ser Transmissão', () => {
    const esc = reg(T.escala, '2027-03-20');
    const a = proximidadeAlvo(p, ctx([esc, reg(T.transmissao, '2027-01-23')]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([esc.id]);
    expect(a[0].mensagem).toBe('A Sessão de Escala de 20/03 está a até 3 dias do dia 22: deveria ser Transmissão da Assistência');
    expect(a[0].correcaoSugerida).toBe('Trocar o tipo para Transmissão da Assistência');
  });
  test('mês que já tem a Transmissão em outro dia: a Escala perto do dia 22 fica como está (auditoria 6, B2)', () => {
    const regs = [reg(T.escala, '2027-03-20'), reg(T.transmissao, '2027-03-09'), reg(T.transmissao, '2027-01-23')];
    expect(proximidadeAlvo(p, ctx(regs))).toEqual([]);
  });
  test('mês sem Escala na janela e sem Transmissão pede extra', () => {
    const a = proximidadeAlvo(p, ctx([reg(T.escala, '2027-01-16'), reg(T.transmissao, '2027-03-20')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Falta Transmissão da Assistência em janeiro']);
    expect(a[0].correcaoSugerida).toBe('Criar uma Transmissão da Assistência extra perto do dia 22');
  });
});
