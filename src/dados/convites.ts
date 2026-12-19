import type { Convite } from '../dominio/tipos';
import { supabase } from './supabase';

export async function listarConvites(): Promise<Convite[]> {
  const { data, error } = await supabase.from('convites').select('*').order('criado_em', { ascending: false });
  if (error) throw error;
  return data;
}

export async function criarConvite(d: { nivel_id: number; validade_dias: number; max_usos: number | null }): Promise<Convite> {
  const expira_em = new Date(Date.now() + d.validade_dias * 864e5).toISOString();
  const { data, error } = await supabase.from('convites')
    .insert({ nivel_id: d.nivel_id, expira_em, max_usos: d.max_usos }).select().single();
  if (error) throw error;
  return data;
}

export async function revogarConvite(id: string): Promise<void> {
  const { error } = await supabase.from('convites').update({ revogado: true }).eq('id', id);
  if (error) throw error;
}

export async function verificarConvite(token: string) {
  const { data, error } = await supabase.rpc('verificar_convite', { p_token: token });
  if (error) throw error;
  return data[0] as { valido: boolean; motivo: string; nivel_nome: string | null };
}
