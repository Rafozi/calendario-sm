import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

const hoje = hojeBrasil();
const titulos = {
  passado: `${RODADA} passado`, d20: `${RODADA} +20`, d45: `${RODADA} +45`, d120: `${RODADA} +120`,
  pend20: `${RODADA} pendente +20`, desc20: `${RODADA} descartado +20`, info20: `${RODADA} info +20`,
};
let editor: SupabaseClient, total: SupabaseClient, p1: SupabaseClient, p2: SupabaseClient;

async function visiveis(c: SupabaseClient) {
  const { data, error } = await c.from('registros').select('titulo').like('titulo', `${RODADA}%`);
  if (error) throw error;
  return new Set(data.map((r) => r.titulo));
}

beforeAll(async () => {
  const { data: tipos } = await admin.from('tipos_registro').select('id, nome, codigo');
  const escala = tipos!.find((t) => t.nome === 'Sessão de Escala')!.id;
  const lua = tipos!.find((t) => t.codigo === 'lua')!.id;
  const linha = (titulo: string, dias: number, extra: object = {}) =>
    ({ tipo_id: escala, data: somarDias(hoje, dias), titulo, ...extra });
  const { error } = await admin.from('registros').insert([
    linha(titulos.passado, -30), linha(titulos.d20, 20), linha(titulos.d45, 45),
    linha(titulos.d120, 120), linha(titulos.pend20, 20, { status: 'pendente' }),
    linha(titulos.desc20, 20, { status: 'descartado' }),
    { tipo_id: lua, data: somarDias(hoje, 20), titulo: titulos.info20 },
  ]);
  if (error) throw error;
  [editor, total, p1, p2] = (await Promise.all([1, 2, 3, 4].map(cadastrar))).map((x) => x.cliente);
});

afterAll(async () => {
  await admin.from('niveis').update({ ve_nao_confirmados: false }).eq('id', 2);
  await limpar();
});

describe('leitura de registros por perfil', () => {
  test('Irmandade (1 mês): só até +1 mês, sem pendente/descartado; vê passado e informação', async () => {
    const v = await visiveis(p2);
    expect(v.has(titulos.passado)).toBe(true);
    expect(v.has(titulos.d20)).toBe(true);
    expect(v.has(titulos.info20)).toBe(true);
    expect(v.has(titulos.d45)).toBe(false);
    expect(v.has(titulos.pend20)).toBe(false);
    expect(v.has(titulos.desc20)).toBe(false);
  });
  test('Corpo do Conselho (3 meses): vê +45, não vê +120', async () => {
    const v = await visiveis(p1);
    expect(v.has(titulos.d45)).toBe(true);
    expect(v.has(titulos.d120)).toBe(false);
  });
  test('Quadro de Mestre: vê +120; pendente só com ve_nao_confirmados', async () => {
    let v = await visiveis(total);
    expect(v.has(titulos.d120)).toBe(true);
    expect(v.has(titulos.pend20)).toBe(false);
    await admin.from('niveis').update({ ve_nao_confirmados: true }).eq('id', 2);
    v = await visiveis(total);
    expect(v.has(titulos.pend20)).toBe(true);
    expect(v.has(titulos.desc20)).toBe(false);
  });
  test('Mestre Representante vê tudo, inclusive descartado', async () => {
    const v = await visiveis(editor);
    expect(v.size).toBe(Object.keys(titulos).length);
  });
});

describe('escrita e tabelas restritas', () => {
  test('visualização não escreve registros', async () => {
    const { data: t } = await p1.from('tipos_registro').select('id').limit(1).single();
    const { error } = await p1.from('registros').insert({ tipo_id: t!.id, data: hoje, titulo: `${RODADA} x` });
    expect(error).not.toBeNull();
  });
  test('visualização não lê convites, aniversários nem outros usuários', async () => {
    expect((await p1.from('convites').select('id')).data).toEqual([]);
    expect((await p1.from('aniversarios').select('id')).data).toEqual([]);
    const { data: us } = await p1.from('usuarios').select('id');
    expect(us).toHaveLength(1);
  });
  test('visualização não altera perfis', async () => {
    await p1.from('niveis').update({ horizonte_meses: 99 }).eq('id', 3);
    const { data } = await admin.from('niveis').select('horizonte_meses').eq('id', 3).single();
    expect(data!.horizonte_meses).toBe(3);
  });
  test('edição cria registro e lê convites', async () => {
    const { data: t } = await editor.from('tipos_registro').select('id').limit(1).single();
    const { error } = await editor.from('registros').insert({ tipo_id: t!.id, data: hoje, titulo: `${RODADA} criado` });
    expect(error).toBeNull();
    expect((await editor.from('convites').select('id')).data!.length).toBeGreaterThan(0);
  });
});
