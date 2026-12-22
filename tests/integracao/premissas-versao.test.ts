/**
 * Versão das premissas (migração 20261221000022): duas pessoas com nível Edição abrem a mesma premissa; quem salva
 * depois é recusado em vez de gravar por cima. E a remoção de sugestões pendentes ("refazer") só alcança o que
 * continua pendente e na versão lida.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflitoPremissa, PremissaInexistente, SOBRESCREVER, atualizarPremissa, definirAtiva,
  excluirPremissa, versaoDaPremissa, type PremissaLida,
} from '../../src/dados/premissas';
import { listarDescartadasDoAno, removerSugestoesPendentes } from '../../src/dados/refazer';
import { paraLinhaPremissa } from '../../src/dados/linhaPremissa';
import { rascunhoNovo, type RascunhoPremissa } from '../../src/dominio/motor/formulario';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let ana: SupabaseClient, bruno: SupabaseClient;
let tipoId: string;
let ordem = 9700;

beforeAll(async () => {
  [ana, bruno] = (await Promise.all([1, 1].map(cadastrar))).map((x) => x.cliente);
  const { data, error } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  if (error) throw error;
  tipoId = data.id;
});
afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await admin.from('premissas').delete().like('descricao', `${RODADA}%`);
  await limpar();
});

const rascunho = (nome: string): RascunhoPremissa => ({
  ...rascunhoNovo('dia_semana'), tipo_alvo_id: tipoId, descricao: `${RODADA} ${nome}`, parametros: { dias: [6] },
});
async function criar(nome: string): Promise<PremissaLida> {
  const { data, error } = await admin.from('premissas').insert(paraLinhaPremissa(rascunho(nome), ordem++)).select('*').single();
  if (error) throw error;
  return data as PremissaLida;
}
async function ler(cliente: SupabaseClient, id: string): Promise<PremissaLida> {
  const { data, error } = await cliente.from('premissas').select('*').eq('id', id).single();
  if (error) throw error;
  return data as PremissaLida;
}

describe('versão da premissa', () => {
  test('toda premissa tem atualizado_em, e ele muda a cada alteração', async () => {
    const { data, error } = await ana.from('premissas').select('id, atualizado_em');
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
    expect(data!.every((p) => typeof p.atualizado_em === 'string' && p.atualizado_em.length > 0)).toBe(true);

    const p = await criar('muda a versão');
    expect(versaoDaPremissa(p)).toBe(p.atualizado_em);
    expect(versaoDaPremissa(p)).not.toBe('');
    await definirAtiva(p.id, false, versaoDaPremissa(p), ana);
    const depois = await ler(ana, p.id);
    expect(depois.ativa).toBe(false);
    expect(depois.atualizado_em).not.toBe(p.atualizado_em);
    expect(new Date(depois.atualizado_em!).getTime()).toBeGreaterThan(new Date(p.atualizado_em!).getTime());
  });

  test('dois editores na mesma premissa: o segundo Salvar é recusado e o banco fica com o primeiro', async () => {
    const criada = await criar('dois editores');
    const [daAna, doBruno] = await Promise.all([ler(ana, criada.id), ler(bruno, criada.id)]);
    expect(daAna.atualizado_em).toBe(doBruno.atualizado_em);

    await atualizarPremissa(criada.id, { ...rascunho('dois editores, texto da Ana'), forca: 'obrigatoria' }, daAna.ordem, versaoDaPremissa(daAna), ana);
    await expect(atualizarPremissa(criada.id, { ...rascunho('dois editores, texto do Bruno'), ativa: false }, doBruno.ordem, versaoDaPremissa(doBruno), bruno))
      .rejects.toBeInstanceOf(ConflitoPremissa);

    const noBanco = await ler(admin, criada.id);
    expect(noBanco.descricao).toBe(`${RODADA} dois editores, texto da Ana`);
    expect(noBanco.forca).toBe('obrigatoria');
    expect(noBanco.ativa).toBe(true);

    // com a versão nova (depois de recarregar), o Bruno salva
    await atualizarPremissa(criada.id, rascunho('dois editores, texto do Bruno'), noBanco.ordem, versaoDaPremissa(noBanco), bruno);
    expect((await ler(admin, criada.id)).descricao).toBe(`${RODADA} dois editores, texto do Bruno`);
  });

  test('interruptor e exclusão com a versão velha também são recusados', async () => {
    const criada = await criar('interruptor');
    const velha = versaoDaPremissa(criada);
    await atualizarPremissa(criada.id, rascunho('interruptor, alterada'), criada.ordem, velha, ana);

    await expect(definirAtiva(criada.id, false, velha, bruno)).rejects.toBeInstanceOf(ConflitoPremissa);
    await expect(excluirPremissa(criada.id, velha, bruno)).rejects.toBeInstanceOf(ConflitoPremissa);
    const noBanco = await ler(admin, criada.id);
    expect(noBanco.ativa).toBe(true);

    // com a versão de agora, exclui; e quem tenta salvar depois recebe "excluída por outra pessoa"
    await excluirPremissa(criada.id, versaoDaPremissa(noBanco), bruno);
    const { data } = await admin.from('premissas').select('id').eq('id', criada.id);
    expect(data).toEqual([]);
    await expect(atualizarPremissa(criada.id, rascunho('interruptor, tarde demais'), criada.ordem, versaoDaPremissa(noBanco), ana))
      .rejects.toBeInstanceOf(PremissaInexistente);
    await expect(definirAtiva(criada.id, false, versaoDaPremissa(noBanco), ana)).rejects.toBeInstanceOf(PremissaInexistente);
    // excluir o que já foi excluído não é erro
    await expect(excluirPremissa(criada.id, versaoDaPremissa(noBanco), ana)).resolves.toBeUndefined();
  });

  test('sem versão não grava; SOBRESCREVER grava por cima de propósito', async () => {
    const criada = await criar('sem versão');
    await expect(atualizarPremissa(criada.id, rascunho('sem versão, não devia'), criada.ordem, '' as string, ana)).rejects.toThrow(/sem a versão/);
    await expect(definirAtiva(criada.id, false, undefined as unknown as string, ana)).rejects.toThrow(/sem a versão/);
    expect((await ler(admin, criada.id)).descricao).toBe(`${RODADA} sem versão`);

    await definirAtiva(criada.id, false, versaoDaPremissa(criada), bruno); // a versão da Ana fica velha
    await atualizarPremissa(criada.id, rascunho('sem versão, por cima'), criada.ordem, SOBRESCREVER, ana);
    expect((await ler(admin, criada.id)).descricao).toBe(`${RODADA} sem versão, por cima`);
  });

  test('o app já publicado (altera só pelo id, sem versão) continua funcionando', async () => {
    const criada = await criar('app antigo');
    const upd = await ana.from('premissas').update({ ativa: false }).eq('id', criada.id).select('id, ativa, atualizado_em');
    expect(upd.error).toBeNull();
    expect(upd.data).toHaveLength(1);
    expect(upd.data![0].ativa).toBe(false);
    expect(upd.data![0].atualizado_em).not.toBe(criada.atualizado_em);
    const del = await ana.from('premissas').delete().eq('id', criada.id).select('id');
    expect(del.error).toBeNull();
    expect(del.data).toHaveLength(1);
  });

  test('Visualização continua sem ler nem alterar premissas', async () => {
    const criada = await criar('rls');
    const { cliente: leitor } = await cadastrar(2);
    expect((await leitor.from('premissas').select('id, atualizado_em')).data).toEqual([]);
    await expect(definirAtiva(criada.id, false, versaoDaPremissa(criada), leitor)).rejects.toBeInstanceOf(PremissaInexistente);
    expect((await ler(admin, criada.id)).ativa).toBe(true);
  });
});

describe('refazer sugestões pendentes', () => {
  test('remove só a sugestão do Gerar que continua pendente e na versão lida', async () => {
    const linha = (nome: string, extra: Record<string, unknown> = {}) => ({
      tipo_id: tipoId, data: '2049-05-08', titulo: `${RODADA} refazer ${nome}`, status: 'pendente', origem: 'motor',
      chave_geracao: `${RODADA}:refazer:${nome}`, ...extra,
    });
    const { data, error } = await admin.from('registros').insert([
      linha('pendente'), linha('confirmada-depois'), linha('movida-depois'),
      linha('manual', { origem: 'manual', chave_geracao: null }),
    ]).select('id, titulo, atualizado_em');
    if (error) throw error;
    const por = (nome: string) => data.find((r) => r.titulo === `${RODADA} refazer ${nome}`)!;

    // depois de a tela ler: outra pessoa confirma uma e muda a data de outra
    expect((await bruno.from('registros').update({ status: 'confirmado' }).eq('id', por('confirmada-depois').id)).error).toBeNull();
    expect((await bruno.from('registros').update({ data: '2049-05-15' }).eq('id', por('movida-depois').id)).error).toBeNull();

    const removidos = await removerSugestoesPendentes(
      ['pendente', 'confirmada-depois', 'movida-depois', 'manual'].map((n) => ({ id: por(n).id, atualizado_em: por(n).atualizado_em })), ana);
    expect(removidos).toEqual([por('pendente').id]);

    const { data: restam } = await admin.from('registros').select('titulo, status, data').like('titulo', `${RODADA} refazer %`).order('titulo');
    expect(restam).toEqual([
      { titulo: `${RODADA} refazer confirmada-depois`, status: 'confirmado', data: '2049-05-08' },
      { titulo: `${RODADA} refazer manual`, status: 'pendente', data: '2049-05-08' },
      { titulo: `${RODADA} refazer movida-depois`, status: 'pendente', data: '2049-05-15' },
    ]);
    // a linha saiu de verdade (não ficou "descartada"): a chave está livre para o Gerar sugerir de novo
    const { data: chave } = await admin.from('registros').select('id').eq('chave_geracao', `${RODADA}:refazer:pendente`);
    expect(chave).toEqual([]);
  });

  test('mais sugestões do que cabem num lote: saem todas, e só elas', async () => {
    const linhas = Array.from({ length: 19 }, (_, i) => ({
      tipo_id: tipoId, data: '2049-06-05', titulo: `${RODADA} lote ${String(i).padStart(2, '0')}`, status: 'pendente', origem: 'motor',
      chave_geracao: `${RODADA}lote:2049:${i}`,
    }));
    const { data, error } = await admin.from('registros').insert(linhas).select('id, atualizado_em');
    if (error) throw error;
    const [fica, ...saem] = data;
    const removidos = await removerSugestoesPendentes(saem, ana);
    expect([...removidos].sort()).toEqual(saem.map((r) => r.id).sort());
    const { data: restam } = await admin.from('registros').select('id').like('titulo', `${RODADA} lote %`);
    expect(restam).toEqual([{ id: fica.id }]);
  });

  test('quem só visualiza não remove nada', async () => {
    const { data, error } = await admin.from('registros').insert({
      tipo_id: tipoId, data: '2049-06-12', titulo: `${RODADA} refazer leitor`, status: 'pendente', origem: 'motor',
      chave_geracao: `${RODADA}leitor:2049:1`,
    }).select('id, atualizado_em').single();
    if (error) throw error;
    const { cliente: leitor } = await cadastrar(2);
    expect(await removerSugestoesPendentes([data], leitor)).toEqual([]);
    expect((await admin.from('registros').select('id').eq('id', data.id)).data).toHaveLength(1);
  });

  test('datas descartadas do ano: só sugestões do Gerar descartadas, pelo ano da chave', async () => {
    const ANO = 2048;
    const linha = (nome: string, data: string, extra: Record<string, unknown> = {}) => ({
      tipo_id: tipoId, data, titulo: `${RODADA} descartada ${nome}`, status: 'descartado', origem: 'motor',
      chave_geracao: `${RODADA}desc:${ANO}:${nome}`, ...extra,
    });
    const { error } = await admin.from('registros').insert([
      linha('a', `${ANO}-03-07`),
      linha('movida', `${ANO + 1}-01-04`), // gerada para o ano, movida e descartada: conta pelo ano da chave
      linha('pendente', `${ANO}-04-04`, { status: 'pendente' }),
      linha('confirmada', `${ANO}-05-02`, { status: 'confirmado' }),
      linha('manual', `${ANO}-06-06`, { origem: 'manual', chave_geracao: null }),
      linha('outroAno', `${ANO}-07-04`, { chave_geracao: `${RODADA}desc:${ANO + 1}:1` }),
    ]);
    if (error) throw error;
    const minhas = (await listarDescartadasDoAno(ANO, ana)).filter((d) => d.tipo_id === tipoId).map((d) => d.data).sort();
    expect(minhas).toEqual([`${ANO}-03-07`, `${ANO + 1}-01-04`]);
  });
});

describe('desvios do banco antigo retirados (produção e testes estão na migração 23)', () => {
  test('toda premissa lida pelo app vem com a versão', async () => {
    const { data, error } = await ana.from('premissas').select('*').order('ordem');
    expect(error).toBeNull();
    expect((data as PremissaLida[]).every((p) => versaoDaPremissa(p) !== '')).toBe(true);
  });
});
