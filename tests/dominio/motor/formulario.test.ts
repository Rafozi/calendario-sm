import { describe, expect, test } from 'vitest';
import {
  MODELO_INFO, exigeTipoAlvo, gravarCampo, lerCampo, premissaUsaTipo, proximaOrdem, rascunhoNovo, validarRascunho,
  type RascunhoPremissa,
} from '../../../src/dominio/motor/formulario';
import { MODELOS } from '../../../src/dominio/motor/tipos';
import { T } from './fixtures';
import { premissasIniciais } from './premissasIniciais';

const TIPOS = Object.values(T);

describe('MODELO_INFO', () => {
  test('cobre todos os modelos e as premissas iniciais passam na validação', () => {
    expect(Object.keys(MODELO_INFO).sort()).toEqual([...MODELOS].sort());
    for (const p of premissasIniciais()) {
      expect({ ordem: p.ordem, erros: validarRascunho(p, TIPOS) }).toEqual({ ordem: p.ordem, erros: [] });
    }
  });

  test('rascunho novo de cada modelo só pede descrição, tipo e campos sem padrão', () => {
    for (const m of MODELOS) {
      const r = rascunhoNovo(m);
      expect(r.ativa).toBe(true);
      expect(validarRascunho(r, TIPOS)).toContain('Escreva uma descrição.');
    }
  });
});

describe('campos com caminho', () => {
  test('lerCampo e gravarCampo com ponto; vazio remove a chave e o objeto pai', () => {
    let p: Record<string, unknown> = { quantidade: 1 };
    p = gravarCampo(p, 'excetoSe.tipoId', 'x');
    expect(lerCampo(p, 'excetoSe.tipoId')).toBe('x');
    p = gravarCampo(p, 'excetoSe.naoNoSabado', [1, 3]);
    p = gravarCampo(p, 'excetoSe.tipoId', '');
    expect(p).toEqual({ quantidade: 1, excetoSe: { naoNoSabado: [1, 3] } });
    p = gravarCampo(p, 'excetoSe.naoNoSabado', []);
    expect(p).toEqual({ quantidade: 1 });
  });
});

describe('validarRascunho', () => {
  const base = (extra: Partial<RascunhoPremissa>): RascunhoPremissa =>
    ({ ...rascunhoNovo('intervalo'), descricao: 'x', tipo_alvo_id: T.instrutiva, ...extra });

  test('intervalo: mínimo maior que o máximo', () => {
    expect(validarRascunho(base({ parametros: { minimo: 80, maximo: 60 } }), TIPOS))
      .toEqual(['O mínimo não pode passar do máximo.']);
    expect(validarRascunho(base({ parametros: {} }), TIPOS)).toEqual(['Informe o mínimo, o máximo ou os dois.']);
  });

  test('tipo-alvo: obrigatório, inexistente ou proibido', () => {
    expect(validarRascunho(base({ tipo_alvo_id: null }), TIPOS)).toEqual(['Escolha o tipo de registro.']);
    expect(validarRascunho(base({ tipo_alvo_id: 'sumiu' }), TIPOS)).toEqual(['Escolha o tipo de registro.']);
    const ordem = { ...rascunhoNovo('ordem_primeiras'), descricao: 'x', tipo_alvo_id: T.quad,
      parametros: { sequencia: [T.quad, T.direcao] } };
    expect(validarRascunho(ordem, TIPOS)).toEqual(['Esta premissa não usa tipo de registro.']);
  });

  test('frequência de fim de semana livre não usa tipo; de tipo usa', () => {
    expect(exigeTipoAlvo('frequencia_minima', { alvo: 'fim_de_semana_livre' })).toBe(false);
    expect(exigeTipoAlvo('frequencia_minima', {})).toBe(true);
    const r = { ...rascunhoNovo('frequencia_minima'), descricao: 'x', parametros: { quantidade: 1, periodo: 'mes',
      excetoSe: { naoNoSabado: [1] } } };
    expect(validarRascunho(r, TIPOS)).toEqual(['Escolha o tipo de registro.', 'Escolha o tipo da exceção.']);
  });

  test('números fora da faixa, datas e janela', () => {
    const prox = { ...rascunhoNovo('proximidade_alvo'), descricao: 'x', tipo_alvo_id: T.transmissao,
      parametros: { tipoOrigemId: T.transmissao, dia: 40, tolerancia: 3, meses: [1] } };
    expect(validarRascunho(prox, TIPOS)).toEqual([
      '"Dia-alvo" está inválido (de 1 a 31).', 'O tipo de origem tem de ser diferente do tipo da premissa.']);
    const fixa = { ...rascunhoNovo('data_fixa_anual'), descricao: 'x', tipo_alvo_id: T.anual,
      parametros: { datas: [{ dia: 30, mes: 2, nome: 'a' }] } };
    expect(validarRascunho(fixa, TIPOS)).toEqual(['Cada data precisa de dia, mês e nome válidos.']);
    const janela = { ...rascunhoNovo('janela_primeira'), descricao: 'x', tipo_alvo_id: T.ci,
      parametros: { de: '03-10', ate: '02-20' } };
    expect(validarRascunho(janela, TIPOS)).toEqual(['A data inicial tem de vir antes da final.']);
    expect(validarRascunho({ ...janela, parametros: { de: '02-30', ate: '03-01' } }, TIPOS))
      .toEqual(['"De" está inválido.']);
  });

  test('sequência precisa de dois tipos distintos', () => {
    const r = { ...rascunhoNovo('ordem_primeiras'), descricao: 'x', parametros: { sequencia: [T.quad, T.quad] } };
    expect(validarRascunho(r, TIPOS)).toEqual(['"Sequência" está inválido.']);
    expect(validarRascunho({ ...r, parametros: { sequencia: [T.quad] } }, TIPOS))
      .toEqual(['A sequência precisa de pelo menos dois tipos.']);
  });
});

test('proximaOrdem', () => {
  expect(proximaOrdem([])).toBe(10);
  expect(proximaOrdem([{ ordem: 130 }, { ordem: 42 }])).toBe(140);
  expect(proximaOrdem([{ ordem: 135 }])).toBe(140);
});

describe('premissaUsaTipo', () => {
  test('acha o tipo no alvo e dentro dos parâmetros, em qualquer profundidade', () => {
    const com = (tipo_alvo_id: string | null, parametros: object) => ({ tipo_alvo_id, parametros: parametros as Record<string, unknown> });
    expect(premissaUsaTipo(com('t1', {}), 't1')).toBe(true);
    expect(premissaUsaTipo(com(null, { sequencia: ['t0', 't1'] }), 't1')).toBe(true);
    expect(premissaUsaTipo(com('t2', { tiposAceitos: ['t1'] }), 't1')).toBe(true);
    expect(premissaUsaTipo(com('t2', { tipoOrigemId: 't1' }), 't1')).toBe(true);
    expect(premissaUsaTipo(com('t2', { excetoSe: { tipoId: 't1', naoNoSabado: [1] } }), 't1')).toBe(true);
    expect(premissaUsaTipo(com('t2', { tiposSituacao: ['t3'], maximoPorAno: 1 }), 't1')).toBe(false);
    expect(premissaUsaTipo(com('t2', { dias: [1] }), 't1')).toBe(false);
  });
});
