import type { Convite, Grau } from '../dominio/tipos';
import { supabase } from './supabase';

export async function listarConvites(): Promise<Convite[]> {
  const { data, error } = await supabase.from('convites').select('*').order('criado_em', { ascending: false });
  if (error) throw error;
  return data;
}

/**
 * `grau_fixo` vazio = link geral (a pessoa escolhe o grau no cadastro); 'mestre_representante' = link do Mestre
 * Representante, que o banco limita a 1 cadastro e 24 horas.
 */
export async function criarConvite(d: { grau_fixo: Grau | null; validade_dias: number; max_usos: number | null }): Promise<Convite> {
  const expira_em = new Date(Date.now() + d.validade_dias * 864e5).toISOString();
  const { data, error } = await supabase.from('convites')
    .insert({ grau_fixo: d.grau_fixo, expira_em, max_usos: d.max_usos }).select().single();
  if (error) throw error;
  return data;
}

export async function revogarConvite(id: string): Promise<void> {
  const { error } = await supabase.from('convites').update({ revogado: true }).eq('id', id);
  if (error) throw error;
}

export interface ConviteVerificado {
  valido: boolean; motivo: string; nivel_nome: string | null;
  /** O grau já definido pelo link (link do Mestre Representante); null no link geral. */
  grau_fixo?: Grau | null;
  /** Link geral: a pessoa escolhe o grau. Não vem (undefined) de um banco anterior à migração 30, que não conhece grau. */
  geral?: boolean | null;
}

export async function verificarConvite(token: string): Promise<ConviteVerificado> {
  const { data, error } = await supabase.rpc('verificar_convite', { p_token: token });
  if (error) throw error;
  return data[0] as ConviteVerificado;
}
