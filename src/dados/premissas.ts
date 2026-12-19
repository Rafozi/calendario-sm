import type { Premissa } from '../dominio/motor/tipos';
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
