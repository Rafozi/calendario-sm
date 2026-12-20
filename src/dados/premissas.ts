import { premissaUsaTipo, type RascunhoPremissa } from '../dominio/motor/formulario';
import type { Premissa } from '../dominio/motor/tipos';
import { paraLinhaPremissa } from './linhaPremissa';
import { supabase } from './supabase';

export async function listarPremissas(): Promise<Premissa[]> {
  const { data, error } = await supabase.from('premissas').select('*').order('ordem');
  if (error) throw error;
  return data as Premissa[];
}

export async function definirAtiva(id: string, ativa: boolean): Promise<void> {
  const { error } = await supabase.from('premissas').update({ ativa }).eq('id', id);
  if (error) throw error;
}

export async function criarPremissa(r: RascunhoPremissa, ordem: number): Promise<Premissa> {
  const { data, error } = await supabase.from('premissas').insert(paraLinhaPremissa(r, ordem)).select('*').single();
  if (error) throw error;
  return data as Premissa;
}

export async function atualizarPremissa(id: string, r: RascunhoPremissa, ordem: number): Promise<void> {
  const { error } = await supabase.from('premissas').update(paraLinhaPremissa(r, ordem)).eq('id', id);
  if (error) throw error;
}

export async function excluirPremissa(id: string): Promise<void> {
  const { error } = await supabase.from('premissas').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Premissas que dependem do tipo (como tipo-alvo ou dentro dos parâmetros). Usar antes de excluir um tipo:
 * apagar o tipo apagaria as premissas dele em silêncio e deixaria as outras apontando para nada.
 */
export async function premissasQueUsamTipo(tipoId: string): Promise<Premissa[]> {
  return (await listarPremissas()).filter((p) => premissaUsaTipo(p, tipoId));
}
