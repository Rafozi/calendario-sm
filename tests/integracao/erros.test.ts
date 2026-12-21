import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RODADA, admin, cadastrar, limpar, novoCliente } from './ambiente';

// erros_app (migração 23): qualquer pessoa logada grava o próprio erro; só o nível Edição lê e limpa.
let editor: SupabaseClient, visitante: SupabaseClient;
let idEditor: string, idVisitante: string;
const marca = `${RODADA} erro`;

beforeAll(async () => {
  const [e, v] = await Promise.all([1, 4].map(cadastrar));
  editor = e.cliente; idEditor = e.id;
  visitante = v.cliente; idVisitante = v.id;
});
afterAll(async () => {
  await admin.from('erros_app').delete().like('mensagem', `${RODADA}%`);
  await limpar();
});

const doTeste = async () => {
  const { data, error } = await admin.from('erros_app').select('usuario, tela, mensagem, versao_app, criado_em')
    .like('mensagem', `${marca}%`).order('mensagem');
  if (error) throw error;
  return data;
};

describe('erros_app', () => {
  test('visitante grava o próprio erro; o banco preenche quem e quando', async () => {
    const r = await visitante.from('erros_app').insert({
      tela: '/lista', mensagem: `${marca} do visitante`, pilha: 'Error: x\n    at Tela', versao_app: 23, agente: 'teste',
    });
    expect(r.error).toBeNull();
    const linhas = await doTeste();
    expect(linhas).toHaveLength(1);
    expect(linhas[0].usuario).toBe(idVisitante);
    expect(linhas[0].tela).toBe('/lista');
    expect(linhas[0].versao_app).toBe(23);
    expect(Math.abs(Date.now() - Date.parse(linhas[0].criado_em))).toBeLessThan(5 * 60_000);
  });

  test('ninguém grava em nome de outra pessoa nem escolhe a data', async () => {
    const outro = await visitante.from('erros_app').insert({ mensagem: `${marca} forjado`, usuario: idEditor });
    expect(outro.error).not.toBeNull();
    const data = await visitante.from('erros_app').insert({ mensagem: `${marca} com data`, criado_em: '2001-01-01T00:00:00Z' });
    expect(data.error).not.toBeNull();
    expect((await doTeste()).map((l) => l.mensagem)).toEqual([`${marca} do visitante`]);
  });

  test('visitante não lê, não altera e não apaga', async () => {
    const ler = await visitante.from('erros_app').select('id');
    // a RLS esconde as linhas (ou a leitura é recusada)
    expect(ler.error !== null || (ler.data ?? []).length === 0).toBe(true);
    const alterar = await visitante.from('erros_app').update({ mensagem: `${marca} alterado` }).like('mensagem', `${marca}%`).select('id');
    expect(alterar.error !== null || (alterar.data ?? []).length === 0).toBe(true);
    await visitante.from('erros_app').delete().like('mensagem', `${marca}%`);
    expect(await doTeste()).toHaveLength(1);
  });

  test('sem login não grava nem lê', async () => {
    const anonimo = novoCliente();
    const gravar = await anonimo.from('erros_app').insert({ mensagem: `${marca} anônimo` });
    expect(gravar.error).not.toBeNull();
    const ler = await anonimo.from('erros_app').select('id');
    expect(ler.error !== null || (ler.data ?? []).length === 0).toBe(true);
    expect(await doTeste()).toHaveLength(1);
  });

  test('limites de tamanho: mensagem vazia ou grande demais é recusada', async () => {
    const vazia = await visitante.from('erros_app').insert({ mensagem: '' });
    expect(vazia.error).not.toBeNull();
    const grande = await visitante.from('erros_app').insert({ mensagem: `${marca} ${'x'.repeat(2001)}` });
    expect(grande.error).not.toBeNull();
    const pilha = await visitante.from('erros_app').insert({ mensagem: `${marca} pilha`, pilha: 'p'.repeat(8001) });
    expect(pilha.error).not.toBeNull();
    expect(await doTeste()).toHaveLength(1);
  });

  test('editor lê os erros de todos (o mais novo primeiro) e limpa; ninguém altera', async () => {
    const meu = await editor.from('erros_app').insert({ tela: '/premissas', mensagem: `${marca} do editor`, versao_app: 23 });
    expect(meu.error).toBeNull();
    const { data, error } = await editor.from('erros_app').select('usuario, mensagem, criado_em')
      .like('mensagem', `${marca}%`).order('criado_em', { ascending: false });
    expect(error).toBeNull();
    expect(data!.map((l) => l.mensagem)).toEqual([`${marca} do editor`, `${marca} do visitante`]);
    expect(data!.map((l) => l.usuario)).toEqual([idEditor, idVisitante]);

    const alterar = await editor.from('erros_app').update({ mensagem: `${marca} alterado` }).like('mensagem', `${marca}%`).select('id');
    expect(alterar.error !== null || (alterar.data ?? []).length === 0).toBe(true);

    // "Limpar" da tela: apaga até o mais novo da lista
    const limpar2 = await editor.from('erros_app').delete().like('mensagem', `${marca}%`).lte('criado_em', data![0].criado_em).select('id');
    expect(limpar2.error).toBeNull();
    expect(limpar2.data).toHaveLength(2);
    expect(await doTeste()).toEqual([]);
  });
});
