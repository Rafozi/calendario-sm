import type { SupabaseClient } from '@supabase/supabase-js';
import type { Sugestao } from '../dominio/motor/gerar';
import type { Registro } from '../dominio/tipos';
import { paraLinhasSugestao } from './linhasSugestao';
import { COLUNAS, normalizar } from './registros';
import { supabase } from './supabase';

export async function listarChavesGeracao(ano: number): Promise<Set<string>> {
  const { data, error } = await supabase.from('registros').select('chave_geracao')
    .gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`).not('chave_geracao', 'is', null);
  if (error) throw error;
  return new Set(data.map((r) => r.chave_geracao as string));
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
  const { data, error } = await supabase.from('registros').select(COLUNAS)
    .eq('status', 'pendente').order('data').order('hora', { nullsFirst: true });
  if (error) throw error;
  return data.map(normalizar);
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
  const { data, error } = await cliente.from('registros').select('origem, status')
    .gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`).not('chave_geracao', 'is', null);
  if (error) throw error;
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
  const { data, error } = await cliente.from('registros').delete()
    .gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`).not('chave_geracao', 'is', null).select('id');
  if (error) throw error;
  return data.length;
}
