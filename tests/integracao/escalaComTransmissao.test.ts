import { afterAll, beforeAll, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, cadastrar, limpar } from './ambiente';

/**
 * Regra de 23/12/2026: no dia de Escala ficam a Escala confirmada e a Transmissão a confirmar. Quando o administrador
 * confirma a Transmissão, o banco junta as duas num registro só, "Sessão de Escala com Transmissão da Assistência"
 * (gatilho da migração 32). Os registros destes testes ficam em 2047, ano que nenhum outro teste usa.
 */
const NOME = 'Transmissão da Assistência';
const JUNTAS = 'Sessão de Escala com Transmissão da Assistência';
let editor: SupabaseClient;
let escala: string, transmissao: string;

const doDia = async (data: string) => (await admin.from('registros').select('tipo_id, titulo, status')
  .eq('data', data).in('tipo_id', [escala, transmissao]).neq('status', 'descartado').order('titulo')).data;
const criar = async (data: string, statusDaTransmissao: 'pendente' | 'confirmado' = 'pendente') => {
  const { data: linhas, error } = await admin.from('registros').insert([
    { tipo_id: escala, data, titulo: 'Sessão de Escala', status: 'confirmado', origem: 'manual' },
    { tipo_id: transmissao, data, titulo: NOME, status: 'pendente', origem: 'manual' },
  ]).select('id, tipo_id');
  expect(error).toBeNull();
  const id = linhas!.find((r) => r.tipo_id === transmissao)!.id as string;
  if (statusDaTransmissao === 'confirmado') await editor.from('registros').update({ status: 'confirmado' }).eq('id', id);
  return id;
};
const apagar = () => admin.from('registros').delete().gte('data', '2047-01-01').lte('data', '2047-12-31').in('tipo_id', [escala, transmissao]);

beforeAll(async () => {
  editor = (await cadastrar(1)).cliente;
  const tipo = async (nome: string) => (await admin.from('tipos_registro').select('id').eq('nome', nome).single()).data!.id as string;
  escala = await tipo('Sessão de Escala');
  transmissao = await tipo(NOME);
  await apagar();
});
afterAll(async () => { await apagar(); await limpar(); });

test('a confirmar, ficam as duas no dia', async () => {
  await criar('2047-01-19');
  expect(await doDia('2047-01-19')).toEqual([
    { tipo_id: escala, titulo: 'Sessão de Escala', status: 'confirmado' },
    { tipo_id: transmissao, titulo: NOME, status: 'pendente' },
  ]);
});

test('confirmar a Transmissão junta as duas num registro só, com o nome combinado', async () => {
  const id = await criar('2047-03-16');
  const { data, error } = await editor.from('registros').update({ status: 'confirmado' }).eq('id', id).eq('status', 'pendente').select('titulo');
  expect(error).toBeNull();
  expect(data).toEqual([{ titulo: JUNTAS }]);
  expect(await doDia('2047-03-16')).toEqual([{ tipo_id: transmissao, titulo: JUNTAS, status: 'confirmado' }]);
});

test('desfazer a confirmação devolve as duas: a Escala confirmada e a Transmissão a confirmar', async () => {
  const id = await criar('2047-05-18', 'confirmado');
  expect(await doDia('2047-05-18')).toEqual([{ tipo_id: transmissao, titulo: JUNTAS, status: 'confirmado' }]);
  const { error } = await editor.from('registros').update({ status: 'pendente' }).eq('id', id).eq('status', 'confirmado');
  expect(error).toBeNull();
  expect(await doDia('2047-05-18')).toEqual([
    { tipo_id: escala, titulo: 'Sessão de Escala', status: 'confirmado' },
    { tipo_id: transmissao, titulo: NOME, status: 'pendente' },
  ]);
  // e confirmar de novo junta outra vez
  await editor.from('registros').update({ status: 'confirmado' }).eq('id', id);
  expect(await doDia('2047-05-18')).toEqual([{ tipo_id: transmissao, titulo: JUNTAS, status: 'confirmado' }]);
});

test('Transmissão confirmada num dia sem Escala fica com o nome dela; movida para um dia de Escala, junta', async () => {
  const { data: t } = await admin.from('registros')
    .insert({ tipo_id: transmissao, data: '2047-07-27', titulo: NOME, status: 'confirmado', origem: 'manual' }).select('id').single();
  expect(await doDia('2047-07-27')).toEqual([{ tipo_id: transmissao, titulo: NOME, status: 'confirmado' }]);
  await admin.from('registros').insert({ tipo_id: escala, data: '2047-07-20', titulo: 'Sessão de Escala', status: 'confirmado', origem: 'manual' });
  const { error } = await editor.from('registros').update({ data: '2047-07-20' }).eq('id', t!.id);
  expect(error).toBeNull();
  expect(await doDia('2047-07-20')).toEqual([{ tipo_id: transmissao, titulo: JUNTAS, status: 'confirmado' }]);
});

test('título escrito à mão não é trocado ao juntar; outros tipos no dia não são apagados', async () => {
  const { data: linhas } = await admin.from('registros').insert([
    { tipo_id: escala, data: '2047-09-21', titulo: 'Sessão de Escala', status: 'confirmado', origem: 'manual' },
    { tipo_id: transmissao, data: '2047-09-21', titulo: 'Transmissão com visita', status: 'pendente', origem: 'manual' },
  ]).select('id, tipo_id');
  await editor.from('registros').update({ status: 'confirmado' }).eq('id', linhas!.find((r) => r.tipo_id === transmissao)!.id);
  expect(await doDia('2047-09-21')).toEqual([{ tipo_id: transmissao, titulo: 'Transmissão com visita', status: 'confirmado' }]);
  // confirmar uma Escala não apaga nada
  const { data: e } = await admin.from('registros')
    .insert({ tipo_id: escala, data: '2047-11-02', titulo: 'Sessão de Escala', status: 'pendente', origem: 'manual' }).select('id').single();
  await editor.from('registros').update({ status: 'confirmado' }).eq('id', e!.id);
  expect(await doDia('2047-11-02')).toEqual([{ tipo_id: escala, titulo: 'Sessão de Escala', status: 'confirmado' }]);
});
