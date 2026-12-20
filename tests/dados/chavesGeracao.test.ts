import { expect, test, vi } from 'vitest';

// banco de mentira: guarda os filtros da consulta e devolve as linhas que o teste puser em `linhas`
const consulta = vi.hoisted(() => ({ filtros: [] as string[], linhas: [] as { chave_geracao: string; data: string }[] }));
vi.mock('../../src/dados/supabase', () => {
  const construtor = {
    select: () => construtor,
    like: (col: string, padrao: string) => { consulta.filtros.push(`like ${col} ${padrao}`); return construtor; },
    gte: (col: string, v: string) => { consulta.filtros.push(`gte ${col} ${v}`); return construtor; },
    lte: (col: string, v: string) => { consulta.filtros.push(`lte ${col} ${v}`); return construtor; },
    not: () => construtor,
    order: () => construtor,
    range: async () => ({ data: consulta.linhas, error: null }),
  };
  return { supabase: { from: () => construtor } };
});
import { chavesDoAno, listarChavesGeracao } from '../../src/dados/geracao';

const DIRECAO = '0b5c1f0e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';
const QUADRO = '6f2e8a10-2028-4b1c-8d3e-5f4a3b2c1d0e';

test('chaves pelo ano da chave: a Direção de 2027 movida para 2028 e descartada continua no Gerar de 2027', async () => {
  consulta.filtros = [];
  consulta.linhas = [
    { chave_geracao: `${DIRECAO}:2027:5`, data: '2028-01-07' }, // movida para o ano seguinte (e descartada)
    { chave_geracao: `${QUADRO}:2028:1`, data: '2027-12-30' }, // de 2028, movida para 2027: não é do Gerar de 2027
    { chave_geracao: `${QUADRO}:2027:3`, data: '2027-05-13' },
  ];
  const chaves = await listarChavesGeracao(2027);
  expect(consulta.filtros).toEqual([`like chave_geracao %:2027%`]);
  expect([...chaves]).toEqual([[`${DIRECAO}:2027:5`, '2028-01-07'], [`${QUADRO}:2027:3`, '2027-05-13']]);
});

test('chavesDoAno descarta chaves de outro ano que só têm o número no meio', () => {
  const linhas = [
    { chave_geracao: `${QUADRO}:2029:1`, data: '2029-01-11' }, // o id do tipo contém "2028", mas a chave é de 2029
    { chave_geracao: 'lua:2028-01-07', data: '2028-01-07' },
    { chave_geracao: `aniversario:${QUADRO}:2028`, data: '2028-03-02' },
  ];
  expect([...chavesDoAno(linhas, 2028).keys()]).toEqual(['lua:2028-01-07', `aniversario:${QUADRO}:2028`]);
});
