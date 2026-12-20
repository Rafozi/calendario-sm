import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient;
beforeAll(async () => { [editor] = (await Promise.all([1].map(cadastrar))).map((x) => x.cliente); });
afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

describe('regras fixas no banco (migração 19)', () => {
  test('"Uma sessão por dia" não pode ser desligada nem excluída', async () => {
    const { data: p } = await editor.from('premissas').select('id').eq('modelo', 'uma_sessao_por_dia').single();
    const desligar = await editor.from('premissas').update({ ativa: false }).eq('id', p!.id);
    expect(desligar.error?.message).toMatch(/não pode ser desligada/);
    const excluir = await editor.from('premissas').delete().eq('id', p!.id);
    expect(excluir.error?.message).toMatch(/não pode ser excluída/);
    // a descrição continua editável
    const { data: atual } = await editor.from('premissas').select('descricao').eq('id', p!.id).single();
    const ok = await editor.from('premissas').update({ descricao: atual!.descricao }).eq('id', p!.id);
    expect(ok.error).toBeNull();
  });

  test('registro calculado: só título e data mudam; excluir continua permitido', async () => {
    const { data: tipo } = await admin.from('tipos_registro').select('id').eq('codigo', 'feriado').single();
    const { data: r } = await admin.from('registros').insert({
      tipo_id: tipo!.id, data: '2048-04-21', titulo: `${RODADA} feriado`, origem: 'calculado', chave_geracao: `${RODADA}:feriado`,
    }).select('id').single();
    const titulo = await editor.from('registros').update({ titulo: `${RODADA} feriado novo`, data: '2048-04-22' }).eq('id', r!.id);
    expect(titulo.error).toBeNull();
    const descricao = await editor.from('registros').update({ descricao: 'editado à mão' }).eq('id', r!.id);
    expect(descricao.error?.message).toMatch(/não podem ser editados/);
    const origem = await editor.from('registros').update({ origem: 'manual' }).eq('id', r!.id);
    expect(origem.error?.message).toMatch(/não podem ser editados/);
    const excluir = await editor.from('registros').delete().eq('id', r!.id);
    expect(excluir.error).toBeNull();
  });
});
