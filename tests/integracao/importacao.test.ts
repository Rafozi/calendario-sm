/**
 * Importar regional no banco (migração 26): quem pode gravar, lote e registros de uma vez só, duplicados pulados,
 * desfazer o lote, e a premissa "evento regional no mesmo dia". Tudo com datas de 2051 e títulos da rodada (fictícios).
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { desfazerLote, importarRegional, resumoDoLote } from '../../src/dados/importacao';
import { tituloNormalizado, type LinhaParaGravar, type MapeamentoSalvo } from '../../src/dominio/importacao';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, visitante: SupabaseClient, idEditor: string;
const MAPA: MapeamentoSalvo = { colunas: { data: 'data', titulo: 'titulo' }, jeitoPadrao: 'evento' };
const arquivo = (nome: string) => `${RODADA} ${nome}.csv`;
const linha = (data: string, titulo: string, jeito: 'evento' | 'sessao' | 'informacao' = 'evento', extra: Partial<LinhaParaGravar> = {}): LinhaParaGravar =>
  ({ data, hora: null, titulo: `${RODADA} ${titulo}`, descricao: null, jeito, ...extra });
const doLote = async (lote: string) => (await admin.from('registros')
  .select('id, data, hora, titulo, descricao, status, origem, lote_id, criado_por, tipo:tipos_registro(codigo, categoria)')
  .eq('lote_id', lote).order('data')).data ?? [];
const lotesDaRodada = async () => (await admin.from('lotes_importacao').select('id, arquivo_nome, quantidade, criado_por, mapeamento')
  .like('arquivo_nome', `${RODADA}%`).order('criado_em')).data ?? [];

beforeAll(async () => {
  const [e, v] = await Promise.all([1, 2].map(cadastrar));
  editor = e.cliente; idEditor = e.id; visitante = v.cliente;
});
afterAll(async () => {
  // apagar o lote apaga os registros dele
  await admin.from('lotes_importacao').delete().like('arquivo_nome', `${RODADA}%`);
  await limpar();
});

describe('importar_regional', () => {
  test('o editor grava o lote e os registros: evento confirmado do tipo Regional, informação sem status', async () => {
    const r = await importarRegional(arquivo('primeira'), MAPA, [
      linha('2051-03-04', 'Encontro de exemplo', 'evento', { hora: '09:00', descricao: '  Detalhe  ' }),
      linha('2051-04-20', 'Aniversário do Núcleo Exemplo', 'informacao'),
    ], editor);
    expect(r.gravados).toBe(2);
    expect(r.pulados).toBe(0);
    expect(r.lote_id).toMatch(/^[0-9a-f-]{36}$/);

    const lotes = await lotesDaRodada();
    expect(lotes).toHaveLength(1);
    expect(lotes[0]).toMatchObject({ id: r.lote_id, arquivo_nome: arquivo('primeira'), quantidade: 2, criado_por: idEditor, mapeamento: MAPA });

    const regs = await doLote(r.lote_id!);
    expect(regs).toHaveLength(2);
    expect(regs[0]).toMatchObject({ data: '2051-03-04', hora: '09:00:00', descricao: 'Detalhe', status: 'confirmado', origem: 'regional',
      criado_por: idEditor, tipo: { codigo: 'regional', categoria: 'evento' } });
    expect(regs[1]).toMatchObject({ data: '2051-04-20', hora: null, descricao: null, status: null, origem: 'regional',
      tipo: { codigo: 'regional_info', categoria: 'informacao' } });
  });

  test('reimportar: o que já existe é pulado (sem ligar para acento, maiúscula e espaços), e sem nada novo não nasce lote', async () => {
    const repetida = await importarRegional(arquivo('repetida'), MAPA, [
      { ...linha('2051-03-04', 'x'), titulo: `${RODADA}  ENCONTRO de  Exemplo`.toUpperCase().replace(RODADA.toUpperCase(), RODADA) },
      { ...linha('2051-04-20', 'x', 'informacao'), titulo: `${RODADA} Aniversario do Nucleo Exemplo` },
    ], editor);
    expect(repetida).toEqual({ lote_id: null, gravados: 0, pulados: 2 });
    expect((await lotesDaRodada()).map((l) => l.arquivo_nome)).toEqual([arquivo('primeira')]);

    // planilha atualizada: uma linha nova, uma que já existe e uma repetida dentro do próprio arquivo
    const atualizada = await importarRegional(arquivo('atualizada'), MAPA, [
      linha('2051-03-04', 'Encontro de exemplo'),
      linha('2051-06-10', 'Encontro novo'),
      linha('2051-06-10', 'ENCONTRO NOVO'),
      // mesmo título em outro dia não é duplicado
      linha('2051-06-11', 'Encontro novo'),
    ], editor);
    expect(atualizada.gravados).toBe(2);
    expect(atualizada.pulados).toBe(2);
    expect((await doLote(atualizada.lote_id!)).map((x) => x.data)).toEqual(['2051-06-10', '2051-06-11']);
    const lote = (await lotesDaRodada()).find((l) => l.id === atualizada.lote_id);
    expect(lote!.quantidade).toBe(2);
  });

  test('tudo ou nada: uma linha recusada desfaz o lote e as linhas boas', async () => {
    const antes = (await lotesDaRodada()).length;
    const contar = async () => (await admin.from('registros').select('id', { count: 'exact', head: true }).like('titulo', `${RODADA} atomica%`)).count;
    // data que não existe
    await expect(importarRegional(arquivo('quebrada'), MAPA, [
      linha('2051-07-01', 'atomica boa'), linha('2051-02-31', 'atomica data impossível'),
    ], editor)).rejects.toBeTruthy();
    // título em branco e jeito desconhecido
    await expect(importarRegional(arquivo('quebrada'), MAPA, [
      linha('2051-07-01', 'atomica boa'), { data: '2051-07-02', hora: null, titulo: '   ', descricao: null, jeito: 'evento' },
    ], editor)).rejects.toMatchObject({ message: expect.stringMatching(/Nada foi gravado/) });
    await expect(importarRegional(arquivo('quebrada'), MAPA, [
      linha('2051-07-01', 'atomica boa'), { ...linha('2051-07-02', 'atomica jeito'), jeito: 'outro' as never },
    ], editor)).rejects.toMatchObject({ message: expect.stringMatching(/Nada foi gravado/) });
    // hora que não existe
    await expect(importarRegional(arquivo('quebrada'), MAPA, [
      linha('2051-07-01', 'atomica boa'), linha('2051-07-02', 'atomica hora', 'evento', { hora: '25:00' }),
    ], editor)).rejects.toBeTruthy();
    await expect(importarRegional(arquivo('vazia'), MAPA, [], editor)).rejects.toMatchObject({ message: expect.stringMatching(/Nenhuma linha/) });
    expect(await contar()).toBe(0);
    expect((await lotesDaRodada()).length).toBe(antes);
  });

  test('Visualização não importa, não cria lote nem registro regional, e não desfaz', async () => {
    await expect(importarRegional(arquivo('visitante'), MAPA, [linha('2051-08-01', 'do visitante')], visitante))
      .rejects.toMatchObject({ message: expect.stringMatching(/Só o nível Edição/) });
    const direto = await visitante.from('lotes_importacao').insert({ arquivo_nome: arquivo('visitante direto') });
    expect(direto.error).not.toBeNull();
    const lote = (await lotesDaRodada())[0];
    await expect(desfazerLote(lote.id, visitante)).rejects.toMatchObject({ message: expect.stringMatching(/Só o nível Edição/) });
    // apagar ou alterar direto na tabela: a RLS não deixa alcançar a linha
    await visitante.from('lotes_importacao').delete().eq('id', lote.id);
    await visitante.from('lotes_importacao').update({ arquivo_nome: 'trocado' }).eq('id', lote.id);
    const depois = await lotesDaRodada();
    expect(depois.find((l) => l.id === lote.id)?.arquivo_nome).toBe(lote.arquivo_nome);
    expect(depois.some((l) => l.arquivo_nome.includes('visitante'))).toBe(false);
    expect((await admin.from('registros').select('id').like('titulo', `${RODADA} do visitante%`)).data).toEqual([]);
    expect((await doLote(lote.id)).length).toBe(2);
    // ler o histórico pode (quem lê registros lê os lotes)
    const { data: lidos, error } = await visitante.from('lotes_importacao').select('id').eq('id', lote.id);
    expect(error).toBeNull();
    expect(lidos).toHaveLength(1);
  });

  test('sem login ninguém chama as funções nem lê os lotes', async () => {
    const { novoCliente } = await import('./ambiente');
    const anon = novoCliente();
    expect((await anon.rpc('importar_regional', { p_arquivo: 'x', p_mapeamento: {}, p_linhas: [linha('2051-08-02', 'anon')] })).error).not.toBeNull();
    expect((await anon.rpc('desfazer_lote_importacao', { p_lote: '00000000-0000-4000-8000-000000000000' })).error).not.toBeNull();
    const lidos = await anon.from('lotes_importacao').select('id');
    expect(lidos.error !== null || (lidos.data ?? []).length === 0).toBe(true);
  });
});

describe('registro regional, um a um', () => {
  test('o editor edita e exclui um registro regional pela tabela (como a tela de registro faz)', async () => {
    const r = await importarRegional(arquivo('um a um'), MAPA, [linha('2051-09-01', 'para editar'), linha('2051-09-02', 'para excluir')], editor);
    const [a, b] = await doLote(r.lote_id!);
    const editar = await editor.from('registros').update({ titulo: `${RODADA} editado à mão`, data: '2051-09-03' }).eq('id', a.id).select('titulo, data, origem, lote_id');
    expect(editar.error).toBeNull();
    expect(editar.data).toEqual([{ titulo: `${RODADA} editado à mão`, data: '2051-09-03', origem: 'regional', lote_id: r.lote_id }]);
    const excluir = await editor.from('registros').delete().eq('id', b.id).select('id');
    expect(excluir.error).toBeNull();
    expect(excluir.data).toHaveLength(1);
    // o lote continua, com um registro, e ele conta como editado à mão
    const lote = (await admin.from('lotes_importacao').select('id, criado_em').eq('id', r.lote_id!).single()).data!;
    expect(await resumoDoLote(lote, editor)).toEqual({ total: 1, editados: 1 });
  });

  test('lote recém-gravado: nenhum registro conta como editado', async () => {
    const r = await importarRegional(arquivo('intacto'), MAPA, [linha('2051-09-10', 'intacto a'), linha('2051-09-11', 'intacto b')], editor);
    const lote = (await admin.from('lotes_importacao').select('id, criado_em').eq('id', r.lote_id!).single()).data!;
    expect(await resumoDoLote(lote, editor)).toEqual({ total: 2, editados: 0 });
  });
});

describe('desfazer_lote_importacao', () => {
  test('apaga só os registros daquele lote (inclusive o editado à mão) e o lote', async () => {
    const a = await importarRegional(arquivo('desfazer a'), MAPA, [linha('2051-10-01', 'lote a 1'), linha('2051-10-02', 'lote a 2')], editor);
    const b = await importarRegional(arquivo('desfazer b'), MAPA, [linha('2051-10-01', 'lote b 1')], editor);
    const { data: tipo } = await admin.from('tipos_registro').select('id').eq('codigo', 'regional').single();
    await admin.from('registros').insert({ tipo_id: tipo!.id, data: '2051-10-01', titulo: `${RODADA} manual no mesmo dia`, origem: 'manual' });
    const [primeiro] = await doLote(a.lote_id!);
    await editor.from('registros').update({ titulo: `${RODADA} lote a 1 editado` }).eq('id', primeiro.id);

    expect(await desfazerLote(a.lote_id!, editor)).toBe(2);
    expect(await doLote(a.lote_id!)).toEqual([]);
    expect((await admin.from('lotes_importacao').select('id').eq('id', a.lote_id!)).data).toEqual([]);
    // o outro lote e o registro lançado à mão ficam
    expect(await doLote(b.lote_id!)).toHaveLength(1);
    expect((await admin.from('registros').select('id').eq('titulo', `${RODADA} manual no mesmo dia`)).data).toHaveLength(1);
    // desfazer de novo: o lote não existe mais
    await expect(desfazerLote(a.lote_id!, editor)).rejects.toMatchObject({ message: expect.stringMatching(/não existe mais/) });
    // depois de desfeito, a mesma planilha entra de novo (não é mais duplicada)
    const deNovo = await importarRegional(arquivo('desfazer a'), MAPA, [linha('2051-10-02', 'lote a 2')], editor);
    expect(deNovo.gravados).toBe(1);
  });
});

describe('premissa "evento regional no mesmo dia" e apoio', () => {
  test('existe uma só, obrigatória; pode ser desligada, não pode ser excluída, trocar de modelo nem ter uma segunda', async () => {
    const { data: ps } = await editor.from('premissas').select('id, forca, ativa, tipo_alvo_id, descricao').eq('modelo', 'evento_regional');
    expect(ps).toHaveLength(1);
    const p = ps![0];
    expect(p.tipo_alvo_id).toBeNull();
    expect(p.descricao).toMatch(/Evento regional no mesmo dia de uma sessão do núcleo/);
    const desligar = await editor.from('premissas').update({ ativa: false }).eq('id', p.id);
    expect(desligar.error).toBeNull();
    const religar = await editor.from('premissas').update({ ativa: p.ativa }).eq('id', p.id);
    expect(religar.error).toBeNull();
    expect((await editor.from('premissas').delete().eq('id', p.id)).error?.message).toMatch(/não pode ser excluída/);
    expect((await editor.from('premissas').update({ modelo: 'uma_sessao_por_dia' }).eq('id', p.id)).error?.message).toMatch(/não pode mudar de modelo/);
    const segunda = await editor.from('premissas').insert({ ordem: 7, modelo: 'evento_regional', tipo_alvo_id: null, parametros: {}, forca: 'obrigatoria', descricao: `${RODADA} segunda` });
    expect(segunda.error).not.toBeNull();
    const { data: depois } = await admin.from('premissas').select('id, ativa').eq('modelo', 'evento_regional');
    expect(depois).toEqual([{ id: p.id, ativa: p.ativa }]);
  });

  test('o tipo "Informação Regional" existe como informação, com a cor do regional', async () => {
    const { data } = await editor.from('tipos_registro').select('nome, categoria, cor, e_sessao').eq('codigo', 'regional_info').single();
    expect(data).toEqual({ nome: 'Informação Regional', categoria: 'informacao', cor: '#7c3aed', e_sessao: false });
  });

  test('o título normalizado do banco é o mesmo do app', async () => {
    for (const t of ['  N. Samaúma  ', 'Sessão\u00a0 de\tAÇÃO', 'Encontro Regional — 2051', 'ÀÉÎÕÜ ç Ç ñ']) {
      const { data, error } = await editor.rpc('titulo_normalizado', { t });
      expect(error).toBeNull();
      expect(data, t).toBe(tituloNormalizado(t));
    }
  });

  test('migração 27: o tipo "Sessão Regional" existe como evento que não é sessão do núcleo', async () => {
    const { data } = await editor.from('tipos_registro').select('nome, categoria, e_sessao').eq('codigo', 'regional_sessao').single();
    expect(data).toEqual({ nome: 'Sessão Regional', categoria: 'evento', e_sessao: false });
  });

  test('migração 27: o jeito "sessao" grava com o tipo Sessão Regional, confirmado, origem regional', async () => {
    const r = await importarRegional(arquivo('sessao regional'), MAPA, [
      linha('2051-11-06', 'Sessão regional de exemplo', 'sessao', { hora: '20:00' }),
      linha('2051-11-07', 'Encontro depois da sessão', 'evento'),
      linha('2051-11-08', 'Aviso depois da sessão', 'informacao'),
    ], editor);
    expect(r.gravados).toBe(3);
    const regs = await doLote(r.lote_id!);
    expect(regs.map((x) => [x.data, x.status, x.origem, (x.tipo as unknown as { codigo: string }).codigo])).toEqual([
      ['2051-11-06', 'confirmado', 'regional', 'regional_sessao'],
      ['2051-11-07', 'confirmado', 'regional', 'regional'],
      ['2051-11-08', null, 'regional', 'regional_info'],
    ]);
    expect(regs[0].hora).toBe('20:00:00');
    // reimportar a sessão com outro jeito continua sendo o mesmo registro: é pulada
    const deNovo = await importarRegional(arquivo('sessao regional de novo'), MAPA, [linha('2051-11-06', 'Sessão regional de exemplo', 'evento')], editor);
    expect(deNovo).toEqual({ lote_id: null, gravados: 0, pulados: 1 });
    expect(await desfazerLote(r.lote_id!, editor)).toBe(3);
  });

  test('versão: o banco está na 27 e continua exigindo o app 26', async () => {
    const { data } = await editor.from('app_config').select('chave, valor').in('chave', ['versao_banco', 'versao_minima']);
    const valor = (chave: string) => Number(data!.find((l) => l.chave === chave)?.valor);
    expect(valor('versao_banco')).toBeGreaterThanOrEqual(27);
    expect(valor('versao_minima')).toBe(26);
  });
});
