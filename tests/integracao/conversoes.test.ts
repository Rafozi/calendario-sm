import { afterAll, beforeAll, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aplicarConversoes } from '../../src/dados/conversoes';
import type { Conversao } from '../../src/dominio/motor/gerar';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, total: SupabaseClient;
let escala: string, transmissao: string, premissa: string;

beforeAll(async () => {
  [editor, total] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente);
  const tipo = async (nome: string) => (await admin.from('tipos_registro').select('id').eq('nome', nome).single()).data!.id as string;
  escala = await tipo('Sessão de Escala');
  transmissao = await tipo('Transmissão da Assistência');
  premissa = (await admin.from('premissas').select('id').limit(1).single()).data!.id;
});
afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

const conversao = (registroId: string, data: string, chaveGeracao: string | null): Conversao => ({
  registroId, data, tipoAnteriorId: escala, novoTipoId: transmissao, titulo: `${RODADA} Transmissão`, status: 'confirmado',
  chaveGeracao, premissaId: premissa, motivo: 'motivo de teste',
});

test('Escala gerada vira a Transmissão do mês; a manual continua manual; repetir não muda nada', async () => {
  const { data: linhas } = await admin.from('registros').insert([
    { tipo_id: escala, data: '2046-01-20', titulo: `${RODADA} gerada`, status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}:esc` },
    { tipo_id: escala, data: '2046-03-24', titulo: `${RODADA} manual`, status: 'confirmado', origem: 'manual' },
  ]).select('id, data').order('data');
  const [gerada, manual] = linhas!;
  const lista = [conversao(gerada.id, '2046-01-20', `${RODADA}:trans`), conversao(manual.id, '2046-03-24', null)];

  // quem só visualiza não converte
  expect(await aplicarConversoes(lista, total)).toBe(0);
  expect(await aplicarConversoes(lista, editor)).toBe(2);
  expect(await aplicarConversoes(lista, editor)).toBe(0);

  const { data } = await admin.from('registros').select('tipo_id, status, origem, chave_geracao, data')
    .like('titulo', `${RODADA}%`).order('data');
  expect(data).toEqual([
    { tipo_id: transmissao, status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}:trans`, data: '2046-01-20' },
    { tipo_id: transmissao, status: 'confirmado', origem: 'manual', chave_geracao: null, data: '2046-03-24' },
  ]);
});

test('registro que outro editor moveu ou descartou fica como está', async () => {
  const { data: linhas } = await admin.from('registros').insert([
    { tipo_id: escala, data: '2046-05-19', titulo: `${RODADA} movida`, status: 'confirmado', origem: 'manual' },
    { tipo_id: escala, data: '2046-07-21', titulo: `${RODADA} descartada`, status: 'descartado', origem: 'manual' },
  ]).select('id, data').order('data');
  const [movida, descartada] = linhas!;
  expect(await aplicarConversoes(
    [conversao(movida.id, '2046-05-26', null), conversao(descartada.id, '2046-07-21', null)], editor)).toBe(0);
  const { data } = await admin.from('registros').select('tipo_id').in('id', [movida.id, descartada.id]);
  expect(data!.every((r) => r.tipo_id === escala)).toBe(true);
});
