import { expect, test } from 'vitest';
import {
  GRAUS, GRAUS_DO_LINK_GERAL, acessoEfetivo, administra, disponivelEm, limiteVisivel, mesBloqueado, nomeDoGrau, perfilDoGrau, tiposVisiveis,
} from '../../src/dominio/acesso';
import type { Nivel } from '../../src/dominio/tipos';

const nivel = (horizonte_meses: number | null): Nivel => ({
  id: 3, nome: 'P1', tipo: 'visualizacao', horizonte_meses, ve_nao_confirmados: false,
});

test('limiteVisivel', () => {
  expect(limiteVisivel(nivel(null), '2027-01-31')).toBeNull();
  expect(limiteVisivel(nivel(1), '2027-01-31')).toBe('2027-02-28');
  expect(limiteVisivel({ ...nivel(1), tipo: 'edicao' }, '2027-01-31')).toBeNull();
});

test('mesBloqueado quando o 1º dia passa do limite', () => {
  expect(mesBloqueado(2027, 3, '2027-02-28')).toBe(true);
  expect(mesBloqueado(2027, 2, '2027-02-28')).toBe(false);
  expect(mesBloqueado(2030, 1, null)).toBe(false);
});

test('disponivelEm: quando o mês entra no horizonte', () => {
  expect(disponivelEm(2027, 6, 3)).toBe('2027-03-01');
});

test('o grau define o perfil: Corpo Instrutivo e Quadro de Sócios usam Irmandade', () => {
  expect(GRAUS.map((g) => g.codigo)).toEqual(['mestre_representante', 'quadro_de_mestre', 'corpo_do_conselho', 'corpo_instrutivo', 'quadro_de_socios']);
  expect(GRAUS.map((g) => perfilDoGrau(g.codigo))).toEqual([1, 2, 3, 4, 4]);
  expect(nomeDoGrau('corpo_do_conselho')).toBe('Corpo do Conselho');
  expect(nomeDoGrau(null)).toBe('Grau não informado');
  expect(nomeDoGrau(undefined)).toBe('Grau não informado');
});

test('no link geral não dá para escolher Mestre Representante', () => {
  expect(GRAUS_DO_LINK_GERAL.map((g) => g.codigo)).toEqual(['quadro_de_mestre', 'corpo_do_conselho', 'corpo_instrutivo', 'quadro_de_socios']);
});

test('administra: o perfil de edição ou quem recebeu o acesso de administrador', () => {
  expect(administra({ admin: false }, { tipo: 'edicao' })).toBe(true);
  expect(administra({ admin: true }, { tipo: 'visualizacao' })).toBe(true);
  expect(administra({ admin: false }, { tipo: 'visualizacao' })).toBe(false);
  // banco anterior à migração 30: a coluna não vem
  expect(administra({}, { tipo: 'visualizacao' })).toBe(false);
});

test('acessoEfetivo: o administrador vê tudo, seja qual for o perfil do grau', () => {
  const irmandade: Nivel = { ...nivel(1), id: 4, nome: 'Irmandade', tipos_ocultos: ['t1'] };
  expect(acessoEfetivo({ admin: false }, irmandade)).toEqual(irmandade);
  expect(acessoEfetivo({ admin: true }, irmandade)).toEqual({
    id: 4, nome: 'Irmandade', tipo: 'edicao', horizonte_meses: null, ve_nao_confirmados: true, tipos_ocultos: [],
  });
  // sem a coluna (banco antigo), a lista de ocultos vale como vazia
  expect(acessoEfetivo({}, nivel(3)).tipos_ocultos).toEqual([]);
});

test('tiposVisiveis tira os tipos que o perfil não vê', () => {
  const tipos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  expect(tiposVisiveis(tipos, { tipos_ocultos: ['b'] })).toEqual([{ id: 'a' }, { id: 'c' }]);
  expect(tiposVisiveis(tipos, { tipos_ocultos: [] })).toEqual(tipos);
  expect(tiposVisiveis(tipos, {})).toEqual(tipos);
  expect(tiposVisiveis(tipos, null)).toEqual(tipos);
});
