import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { marcarBackup } from '../../scripts/backup.mjs';
import { excluirGeracaoDoAno, resumoGeracaoDoAno } from '../../src/dados/geracao';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, visitante: SupabaseClient;
beforeAll(async () => { [editor, visitante] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente); });
afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

describe('regras fixas no banco (migrações 19, 20 e 23)', () => {
  test('"Uma sessão por dia" é editável (ligar/desligar, descrição), mas não pode ser excluída nem trocar de modelo', async () => {
    const { data: p } = await editor.from('premissas').select('id, ativa, descricao').eq('modelo', 'uma_sessao_por_dia').single();
    const desligar = await editor.from('premissas').update({ ativa: false }).eq('id', p!.id);
    expect(desligar.error).toBeNull();
    const religar = await editor.from('premissas').update({ ativa: p!.ativa }).eq('id', p!.id);
    expect(religar.error).toBeNull();
    const ok = await editor.from('premissas').update({ descricao: p!.descricao }).eq('id', p!.id);
    expect(ok.error).toBeNull();
    const excluir = await editor.from('premissas').delete().eq('id', p!.id);
    expect(excluir.error?.message).toMatch(/não pode ser excluída/);
    // trocar o modelo tiraria a proteção contra exclusão (auditoria 7, B7)
    const trocar = await editor.from('premissas').update({ modelo: 'intervalo' }).eq('id', p!.id);
    expect(trocar.error?.message).toMatch(/não pode mudar de modelo/);
    const { data: depois } = await admin.from('premissas').select('modelo, ativa').eq('id', p!.id).single();
    expect(depois).toEqual({ modelo: 'uma_sessao_por_dia', ativa: p!.ativa });
  });

  test('app_config.versao_minima: todos leem, ninguém grava pelo app', async () => {
    const { data, error } = await editor.from('app_config').select('valor').eq('chave', 'versao_minima').single();
    expect(error).toBeNull();
    expect(Number(data!.valor)).toBeGreaterThanOrEqual(20);
    const gravar = await editor.from('app_config').update({ valor: '1' }).eq('chave', 'versao_minima').select();
    // a RLS não tem política de escrita: o update não acha linha nenhuma (ou é recusado)
    expect(gravar.error !== null || (gravar.data ?? []).length === 0).toBe(true);
    const { data: depois } = await admin.from('app_config').select('valor').eq('chave', 'versao_minima').single();
    expect(depois!.valor).toBe(data!.valor);
  });

  test('app_config: versao_banco e ultimo_backup são lidos por todos; só o service_role grava', async () => {
    const { data, error } = await editor.from('app_config').select('chave, valor').in('chave', ['versao_banco', 'ultimo_backup']);
    expect(error).toBeNull();
    const valor = (chave: string) => data!.find((l) => l.chave === chave)?.valor;
    expect(Number(valor('versao_banco'))).toBeGreaterThanOrEqual(23);
    expect(typeof valor('ultimo_backup')).toBe('string');
    const antes = valor('ultimo_backup');
    const gravar = await editor.from('app_config').update({ valor: '2001-01-01T00:00:00Z' }).eq('chave', 'ultimo_backup').select();
    expect(gravar.error !== null || (gravar.data ?? []).length === 0).toBe(true);
    const inserir = await editor.from('app_config').insert({ chave: `${RODADA}-chave`, valor: 'x' });
    expect(inserir.error).not.toBeNull();
    // o script do backup (service_role) grava, do jeito que scripts/backup.mjs faz; o valor de antes é devolvido no fim
    try {
      const quando = await marcarBackup(admin, '2030-01-02T03:04:05.000Z');
      expect(quando).toBe('2030-01-02T03:04:05.000Z');
      const { data: lido } = await editor.from('app_config').select('valor').eq('chave', 'ultimo_backup').single();
      expect(lido!.valor).toBe('2030-01-02T03:04:05.000Z');
    } finally {
      await admin.from('app_config').update({ valor: antes ?? '' }).eq('chave', 'ultimo_backup');
    }
  });

  test('registro calculado: nada muda nem é apagado por chamada direta; só pelas rotinas do app', async () => {
    const { data: tipo } = await admin.from('tipos_registro').select('id').eq('codigo', 'feriado').single();
    const { data: r } = await admin.from('registros').insert({
      tipo_id: tipo!.id, data: '2048-04-21', titulo: `${RODADA} feriado`, origem: 'calculado', chave_geracao: `${RODADA}:feriado`,
    }).select('id').single();
    const estado = async () => (await admin.from('registros').select('titulo, data, descricao, origem').eq('id', r!.id).maybeSingle()).data;

    // direto na tabela (o que a tela nunca faz): título, data, descrição, origem e exclusão são recusados
    const titulo = await editor.from('registros').update({ titulo: `${RODADA} feriado novo` }).eq('id', r!.id);
    expect(titulo.error?.message).toMatch(/não podem ser editados/);
    const data = await editor.from('registros').update({ data: '2048-04-22' }).eq('id', r!.id);
    expect(data.error?.message).toMatch(/não podem ser editados/);
    const descricao = await editor.from('registros').update({ descricao: 'editado à mão' }).eq('id', r!.id);
    expect(descricao.error?.message).toMatch(/não podem ser editados/);
    const origem = await editor.from('registros').update({ origem: 'manual' }).eq('id', r!.id);
    expect(origem.error?.message).toMatch(/não podem ser editados/);
    const excluir = await editor.from('registros').delete().eq('id', r!.id);
    expect(excluir.error?.message).toMatch(/não podem ser excluídos/);
    expect(await estado()).toEqual({ titulo: `${RODADA} feriado`, data: '2048-04-21', descricao: null, origem: 'calculado' });

    // a rotina "Gerar informações" atualiza data e título (e só isso)
    const rotina = await editor.rpc('atualizar_informacoes_calculadas',
      { p_mudancas: [{ id: r!.id, data: '2048-04-22', titulo: `${RODADA} feriado novo` }] });
    expect(rotina.error).toBeNull();
    expect(rotina.data).toBe(1);
    expect(await estado()).toEqual({ titulo: `${RODADA} feriado novo`, data: '2048-04-22', descricao: null, origem: 'calculado' });
    // a liberação vale só dentro da rotina: a chamada seguinte, direta, continua recusada
    const deNovo = await editor.from('registros').update({ titulo: `${RODADA} outro` }).eq('id', r!.id);
    expect(deNovo.error?.message).toMatch(/não podem ser editados/);

    // a rotina dos aniversários só apaga aniversário: este feriado fica
    const naoAniversario = await editor.rpc('excluir_aniversarios_calculados', { p_ids: [r!.id] });
    expect(naoAniversario.error).toBeNull();
    expect(naoAniversario.data).toBe(0);
    expect(await estado()).not.toBeNull();
    await admin.from('registros').delete().eq('id', r!.id);
  });

  test('as rotinas dos calculados são só do nível Edição', async () => {
    const { data: tipo } = await admin.from('tipos_registro').select('id').eq('codigo', 'aniversario').single();
    const chave = `aniversario:${RODADA}:2048`;
    const { data: r } = await admin.from('registros').insert({
      tipo_id: tipo!.id, data: '2048-05-05', titulo: `${RODADA} aniversário`, origem: 'calculado', chave_geracao: chave,
    }).select('id').single();
    const existe = async () => ((await admin.from('registros').select('id').eq('id', r!.id)).data ?? []).length === 1;

    for (const chamada of [
      visitante.rpc('excluir_aniversarios_calculados', { p_ids: [r!.id] }),
      visitante.rpc('atualizar_informacoes_calculadas', { p_mudancas: [{ id: r!.id, data: '2048-05-06', titulo: 'x' }] }),
      visitante.rpc('excluir_geracao_do_ano', { p_ano: 2048 }),
    ]) {
      expect((await chamada).error?.message).toMatch(/Só o nível Edição/);
    }
    expect(await existe()).toBe(true);

    // o editor apaga o aniversário órfão pela rotina (é o que o "Gerar informações" faz)
    const apagar = await editor.rpc('excluir_aniversarios_calculados', { p_ids: [r!.id] });
    expect(apagar.error).toBeNull();
    expect(apagar.data).toBe(1);
    expect(await existe()).toBe(false);
  });

  test('Excluir ano apaga também as informações calculadas do ano, pela rotina do banco', async () => {
    const ano = 2049;
    const { data: tipos } = await admin.from('tipos_registro').select('id, codigo, nome');
    const lua = tipos!.find((t) => t.codigo === 'lua')!.id;
    const escala = tipos!.find((t) => t.nome === 'Sessão de Escala')!.id;
    const { error } = await admin.from('registros').insert([
      { tipo_id: lua, data: `${ano}-01-07`, titulo: `${RODADA} lua`, origem: 'calculado', chave_geracao: `${RODADA}lua:${ano}-01-07` },
      { tipo_id: escala, data: `${ano + 1}-01-03`, titulo: `${RODADA} movida`, status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}esc:${ano}:1` },
      { tipo_id: escala, data: `${ano}-12-30`, titulo: `${RODADA} do ano seguinte`, status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}esc:${ano + 1}:1` },
      { tipo_id: escala, data: `${ano}-02-06`, titulo: `${RODADA} manual`, status: 'confirmado', origem: 'manual' },
    ]);
    expect(error).toBeNull();
    // o número do diálogo é o que será apagado: pelo ano da chave, não pela data (auditoria 7)
    const resumo = await resumoGeracaoDoAno(ano, editor);
    expect(resumo.sessoes).toBeGreaterThanOrEqual(1);
    expect(resumo.informacoes).toBeGreaterThanOrEqual(1);
    // (o banco de testes é compartilhado: pode haver sobra de outra rodada com chave de 2049, inclusive descartada,
    // que o resumo não conta e o Excluir ano também apaga; por isso "pelo menos")
    const apagados = await excluirGeracaoDoAno(ano, editor);
    expect(apagados).toBeGreaterThanOrEqual(resumo.sessoes + resumo.informacoes);
    expect(await resumoGeracaoDoAno(ano, editor)).toEqual({ sessoes: 0, confirmadas: 0, informacoes: 0, descartadas: 0, total: 0 });
    const { data: sobrou } = await admin.from('registros').select('titulo').like('titulo', `${RODADA}%`)
      .in('titulo', [`${RODADA} lua`, `${RODADA} movida`, `${RODADA} do ano seguinte`, `${RODADA} manual`]);
    expect(sobrou!.map((x) => x.titulo).sort()).toEqual([`${RODADA} do ano seguinte`, `${RODADA} manual`]);
  });
});
