import type { SupabaseClient } from '@supabase/supabase-js';
import type { Sugestao } from '../dominio/motor/gerar';
import { anoDaChave } from '../dominio/chaves';
import type { DataISO, Registro } from '../dominio/tipos';
import { escolhasDeCasal, tipoCasal, type EscolhaDeCasal } from '../dominio/pendentes';
import { paraLinhasSugestao } from './linhasSugestao';
import { listarPremissas } from './premissas';
import { COLUNAS, ehFuncaoAusente, normalizar } from './registros';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';

/**
 * Chave → data de tudo o que o Gerar já gravou para o ano, inclusive descartados (o motor usa a data do descartado).
 * Pelo ano da chave, não pela data atual, como em `excluirGeracaoDoAno`: uma sessão gerada para este ano, movida para
 * o outro e descartada continua marcando a sua ocorrência, e o Gerar não a sugere de novo (auditoria 5, B1).
 */
export async function listarChavesGeracao(ano: number): Promise<Map<string, DataISO>> {
  const linhas = await todasAsPaginas<{ chave_geracao: string; data: DataISO }>((i, f) => supabase.from('registros')
    .select('chave_geracao, data').like('chave_geracao', `%:${ano}%`).order('id').range(i, f));
  return chavesDoAno(linhas, ano);
}

/** O `like` do banco também pega chaves de outro ano que tenham o número no meio (ex.: um id); aqui fica só o ano certo. */
export function chavesDoAno(linhas: { chave_geracao: string; data: DataISO }[], ano: number): Map<string, DataISO> {
  return new Map(linhas.filter((r) => anoDaChave(r.chave_geracao) === ano).map((r) => [r.chave_geracao, r.data]));
}

export async function gravarSugestoes(s: Sugestao[]): Promise<number> {
  if (s.length === 0) return 0;
  const { data, error } = await supabase.from('registros')
    .upsert(paraLinhasSugestao(s), { onConflict: 'chave_geracao', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;
  return data.length;
}

export async function listarPendentes(): Promise<Registro[]> {
  const linhas = await todasAsPaginas<Registro>((i, f) => supabase.from('registros').select(COLUNAS)
    .eq('status', 'pendente').order('data').order('hora', { nullsFirst: true }).order('id').range(i, f));
  return linhas.map(normalizar);
}

/** Registros confirmados de um tipo (ex.: Sessão de Casal, para saber quais semestres já têm a sua). */
export async function listarConfirmadosDoTipo(tipoId: string): Promise<Registro[]> {
  const linhas = await todasAsPaginas<Registro>((i, f) => supabase.from('registros').select(COLUNAS)
    .eq('tipo_id', tipoId).eq('status', 'confirmado').order('data').order('id').range(i, f));
  return linhas.map(normalizar);
}

/**
 * Quantas decisões esperam o editor, sem baixar a fila (para o selo da aba Registrar). É o mesmo número do título
 * de Pendentes: as reservas de Casal que aparecem num cartão de escolha contam como uma decisão por cartão, não uma
 * por reserva (veja `tamanhoDaFila`).
 */
export async function contarPendentes(): Promise<number> {
  const { count, error } = await supabase.from('registros').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  if (error) throw error;
  const total = count ?? 0;
  if (total === 0) return 0;
  const casal = tipoCasal(await listarPremissas());
  if (!casal) return total;
  const { data, error: e } = await supabase.from('registros').select(COLUNAS).eq('status', 'pendente').eq('tipo_id', casal);
  if (e) throw e;
  const reservas = (data as Registro[]).map(normalizar);
  if (reservas.length === 0) return total;
  return tamanhoDaFila(total, escolhasDeCasal(reservas, casal, await listarConfirmadosDoTipo(casal)));
}

/** Pendentes na tela: as linhas da fila mais um por cartão de escolha de Casal (as reservas do cartão não contam uma a uma). */
export function tamanhoDaFila(pendentes: number, escolhas: EscolhaDeCasal[]): number {
  const emEscolha = escolhas.reduce((n, e) => n + e.opcoes.length, 0);
  return pendentes - emEscolha + escolhas.length;
}

/**
 * Confirma ou descarta só os registros que ainda estão pendentes e devolve os ids que mudaram. Quem já foi
 * confirmado ou descartado por outra pessoa (a fila na tela estava velha) fica como está: sem isso, "Confirmar o
 * mês" ressuscitava como confirmada uma sessão que outro editor tinha acabado de descartar (auditoria 6, M6).
 */
export async function decidirPendentes(ids: string[], status: 'confirmado' | 'descartado'): Promise<string[]> {
  const mudados: string[] = [];
  for (let i = 0; i < ids.length; i += LOTE_IDS) {
    const { data, error } = await supabase.from('registros').update({ status })
      .in('id', ids.slice(i, i + LOTE_IDS)).eq('status', 'pendente').select('id');
    if (error) throw error;
    mudados.push(...(data as { id: string }[]).map((r) => r.id));
  }
  return mudados;
}

/** Como `decidirPendentes`, devolvendo só quantos mudaram (menos que `ids.length`: outra pessoa já tinha decidido os demais). */
export async function definirStatus(ids: string[], status: 'confirmado' | 'descartado'): Promise<number> {
  return (await decidirPendentes(ids, status)).length;
}

/**
 * Descarta um registro em qualquer status (Descartar no formulário, Suspender num alerta): aqui o editor escolheu
 * este registro, já confirmado ou não. Devolve false se ele não existe mais.
 */
export async function descartarRegistro(id: string): Promise<boolean> {
  const { data, error } = await supabase.from('registros').update({ status: 'descartado' }).eq('id', id).select('id');
  if (error) throw error;
  return data.length > 0;
}

/** Desfazer: volta para pendente só os que ainda estão no status aplicado (ninguém mexeu neles depois). */
export async function voltarParaPendente(ids: string[], statusAplicado: 'confirmado' | 'descartado'): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('registros').update({ status: 'pendente' }).in('id', ids).eq('status', statusAplicado);
  if (error) throw error;
}

export interface ResumoGeracao { sessoes: number; confirmadas: number; informacoes: number }

/**
 * Quantos registros o "Gerar" criou para o ano (sessões do motor e informações calculadas). Pelo ano da chave, o
 * mesmo critério de `excluirGeracaoDoAno`: o número do diálogo "Excluir ano" é o que será apagado. Antes contava
 * pela data do registro, e uma sessão gerada para 2027 e movida para 2028 era contada num ano e apagada com o outro
 * (auditoria 7).
 */
export async function resumoGeracaoDoAno(ano: number, cliente: SupabaseClient = supabase): Promise<ResumoGeracao> {
  const linhas = await todasAsPaginas<LinhaResumo>((i, f) => cliente.from('registros')
    .select('origem, status, chave_geracao').like('chave_geracao', `%:${ano}%`).order('id').range(i, f));
  return resumirGeracao(linhas, ano);
}

interface LinhaResumo { origem: string; status: string | null; chave_geracao: string }

/** Resumo só do que tem a chave do ano (o `like` do banco também traz chaves com o número no meio). */
export function resumirGeracao(linhas: LinhaResumo[], ano: number): ResumoGeracao {
  const doAno = linhas.filter((r) => anoDaChave(r.chave_geracao) === ano);
  const sessoes = doAno.filter((r) => r.origem === 'motor');
  return {
    sessoes: sessoes.filter((r) => r.status !== 'descartado').length,
    confirmadas: sessoes.filter((r) => r.status === 'confirmado').length,
    informacoes: doAno.filter((r) => r.origem === 'calculado').length,
  };
}

/**
 * Desfaz o "Gerar" do ano: apaga tudo o que ele criou (inclusive o que foi confirmado, movido ou descartado).
 * Registros criados à mão não têm chave de geração e ficam.
 */
export async function excluirGeracaoDoAno(ano: number, cliente: SupabaseClient = supabase): Promise<number> {
  // No banco, de uma vez só (função da migração 23): o ano não fica apagado pela metade, e é por ela que as
  // informações calculadas podem sair (a exclusão direta delas pela API é recusada).
  const { data, error } = await cliente.rpc('excluir_geracao_do_ano', { p_ano: ano });
  if (!error) return typeof data === 'number' ? data : 0;
  if (!ehFuncaoAusente(error)) throw error;
  // banco ainda sem a migração 23: o caminho antigo, direto na tabela
  // pelo ano da chave, não pela data atual: um registro gerado para este ano e movido para o seguinte também sai,
  // e um gerado para o ano seguinte que veio para este fica
  const candidatos = await todasAsPaginas<{ id: string; chave_geracao: string }>((i, f) => cliente.from('registros')
    .select('id, chave_geracao').like('chave_geracao', `%:${ano}%`).order('id').range(i, f));
  const ids = candidatos.filter((r) => anoDaChave(r.chave_geracao) === ano).map((r) => r.id);
  let apagados = 0;
  for (let i = 0; i < ids.length; i += LOTE_IDS) {
    const { data: lote, error: e } = await cliente.from('registros').delete().in('id', ids.slice(i, i + LOTE_IDS)).select('id');
    if (e) throw e;
    apagados += lote.length;
  }
  return apagados;
}

const LOTE_IDS = 150;
