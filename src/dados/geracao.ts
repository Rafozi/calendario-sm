import type { SupabaseClient } from '@supabase/supabase-js';
import type { Sugestao } from '../dominio/motor/gerar';
import { anoDaChave } from '../dominio/chaves';
import type { DataISO, Registro } from '../dominio/tipos';
import { paraLinhasSugestao } from './linhasSugestao';
import { COLUNAS, normalizar } from './registros';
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

/** Quantos registros esperam confirmação, sem baixar a fila (para o selo da aba Registrar). */
export async function contarPendentes(): Promise<number> {
  const { count, error } = await supabase.from('registros').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  if (error) throw error;
  return count ?? 0;
}

export async function definirStatus(ids: string[], status: 'confirmado' | 'descartado'): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('registros').update({ status }).in('id', ids);
  if (error) throw error;
}

/** Desfazer: volta para pendente só os que ainda estão no status aplicado (ninguém mexeu neles depois). */
export async function voltarParaPendente(ids: string[], statusAplicado: 'confirmado' | 'descartado'): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('registros').update({ status: 'pendente' }).in('id', ids).eq('status', statusAplicado);
  if (error) throw error;
}

export interface ResumoGeracao { sessoes: number; confirmadas: number; informacoes: number }

/** Quantos registros o "Gerar" criou no ano (sessões do motor e informações calculadas). */
export async function resumoGeracaoDoAno(ano: number, cliente: SupabaseClient = supabase): Promise<ResumoGeracao> {
  const data = await todasAsPaginas<{ origem: string; status: string | null }>((i, f) => cliente.from('registros')
    .select('origem, status').gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`).not('chave_geracao', 'is', null)
    .order('id').range(i, f));
  const sessoes = data.filter((r) => r.origem === 'motor');
  return {
    sessoes: sessoes.filter((r) => r.status !== 'descartado').length,
    confirmadas: sessoes.filter((r) => r.status === 'confirmado').length,
    informacoes: data.filter((r) => r.origem === 'calculado').length,
  };
}

/**
 * Desfaz o "Gerar" do ano: apaga tudo o que ele criou (inclusive o que foi confirmado, movido ou descartado).
 * Registros criados à mão não têm chave de geração e ficam.
 */
export async function excluirGeracaoDoAno(ano: number, cliente: SupabaseClient = supabase): Promise<number> {
  // pelo ano da chave, não pela data atual: um registro gerado para este ano e movido para o seguinte também sai,
  // e um gerado para o ano seguinte que veio para este fica
  const candidatos = await todasAsPaginas<{ id: string; chave_geracao: string }>((i, f) => cliente.from('registros')
    .select('id, chave_geracao').like('chave_geracao', `%:${ano}%`).order('id').range(i, f));
  const ids = candidatos.filter((r) => anoDaChave(r.chave_geracao) === ano).map((r) => r.id);
  let apagados = 0;
  for (let i = 0; i < ids.length; i += LOTE_IDS) {
    const { data, error } = await cliente.from('registros').delete().in('id', ids.slice(i, i + LOTE_IDS)).select('id');
    if (error) throw error;
    apagados += data.length;
  }
  return apagados;
}

const LOTE_IDS = 150;
