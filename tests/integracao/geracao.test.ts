import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { excluirGeracaoDoAno, resumoGeracaoDoAno } from '../../src/dados/geracao';
import { paraLinhasSugestao } from '../../src/dados/linhasSugestao';
import type { Sugestao } from '../../src/dominio/motor/gerar';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, total: SupabaseClient;
let sugestoes: Sugestao[];

beforeAll(async () => {
  [editor, total] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente);
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão Instrutiva').single();
  const { data: premissa } = await admin.from('premissas').select('id').eq('modelo', 'intervalo').limit(1).single();
  sugestoes = [1, 2].map((i) => ({
    tipoId: tipo!.id, data: `2031-03-0${i}`, hora: null, titulo: `${RODADA} sugestão ${i}`,
    chaveGeracao: `${RODADA}:sug:${i}`, premissaId: premissa!.id, motivo: 'motivo de teste', status: 'pendente',
  }));
});
afterAll(async () => {
  await admin.from('registros').delete().like('chave_geracao', `${RODADA}:%`);
  await limpar();
});

const gravar = (c: SupabaseClient, s: Sugestao[]) => c.from('registros')
  .upsert(paraLinhasSugestao(s), { onConflict: 'chave_geracao', ignoreDuplicates: true }).select('id');

describe('gravação de sugestões', () => {
  test('editor grava como pendente e regravar não duplica nem altera', async () => {
    const r1 = await gravar(editor, sugestoes);
    expect(r1.error).toBeNull();
    expect(r1.data).toHaveLength(2);
    await editor.from('registros').update({ status: 'descartado' }).eq('chave_geracao', `${RODADA}:sug:1`);
    const r2 = await gravar(editor, sugestoes);
    expect(r2.data).toHaveLength(0);
    const { data } = await admin.from('registros').select('status, origem, descricao, chave_geracao')
      .like('chave_geracao', `${RODADA}:%`).order('chave_geracao');
    expect(data).toEqual([
      { status: 'descartado', origem: 'motor', descricao: 'motivo de teste', chave_geracao: `${RODADA}:sug:1` },
      { status: 'pendente', origem: 'motor', descricao: 'motivo de teste', chave_geracao: `${RODADA}:sug:2` },
    ]);
  });

  test('editor lê chaves inclusive de descartados; visualização não grava', async () => {
    const { data } = await editor.from('registros').select('chave_geracao')
      .gte('data', '2031-01-01').lte('data', '2031-12-31').not('chave_geracao', 'is', null);
    expect(data!.map((r) => r.chave_geracao)).toEqual(expect.arrayContaining([`${RODADA}:sug:1`, `${RODADA}:sug:2`]));
    const r = await gravar(total, [{ ...sugestoes[0], chaveGeracao: `${RODADA}:sug:x` }]);
    expect(r.error).not.toBeNull();
  });
});

describe('excluir o ano gerado', () => {
  test('editor apaga só o que o Gerar criou; registro manual fica; visualização não apaga', async () => {
    const ano = 2042;
    const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
    await admin.from('registros').insert([
      { tipo_id: tipo!.id, data: `${ano}-01-04`, titulo: `${RODADA} gerada`, status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}:${ano}-01-04` },
      { tipo_id: tipo!.id, data: `${ano}-01-18`, titulo: `${RODADA} pendente`, status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}:${ano}-01-18` },
      { tipo_id: tipo!.id, data: `${ano}-02-01`, titulo: `${RODADA} manual`, status: 'confirmado', origem: 'manual' },
    ]);
    expect(await resumoGeracaoDoAno(ano, editor)).toEqual({ sessoes: 2, confirmadas: 1, informacoes: 0, descartadas: 0, total: 2 });
    await total.from('registros').delete().gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`);
    expect((await resumoGeracaoDoAno(ano, editor)).sessoes).toBe(2);
    expect(await excluirGeracaoDoAno(ano, editor)).toBe(2);
    const { data } = await admin.from('registros').select('titulo').gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`);
    expect(data!.map((r) => r.titulo)).toEqual([`${RODADA} manual`]);
  });
});

describe('excluir o ano gerado usa o ano da chave, não a data atual', () => {
  test('registro gerado para o ano e movido para o seguinte sai; o do ano seguinte que veio para cá fica', async () => {
    const ano = 2043;
    const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
    await admin.from('registros').insert([
      { tipo_id: tipo!.id, data: `${ano + 1}-01-02`, titulo: `${RODADA} movida para frente`, status: 'confirmado', origem: 'motor',
        chave_geracao: `${RODADA}:${ano}-12-26` },
      { tipo_id: tipo!.id, data: `${ano}-12-30`, titulo: `${RODADA} do ano seguinte`, status: 'confirmado', origem: 'motor',
        chave_geracao: `${RODADA}:${ano + 1}-01-06` },
    ]);
    expect(await excluirGeracaoDoAno(ano, editor)).toBe(1);
    const { data } = await admin.from('registros').select('titulo').like('chave_geracao', `${RODADA}:%`)
      .gte('data', `${ano}-01-01`).lte('data', `${ano + 1}-12-31`);
    expect(data!.map((r) => r.titulo)).toEqual([`${RODADA} do ano seguinte`]);
  });
});
