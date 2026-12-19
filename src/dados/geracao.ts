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
