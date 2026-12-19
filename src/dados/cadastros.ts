import type { Aniversario, Nivel, TipoRegistro, Usuario } from '../dominio/tipos';
import { supabase } from './supabase';

async function ok<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export const listarTipos = () =>
  ok<TipoRegistro[]>(supabase.from('tipos_registro').select('*').order('categoria').order('nome'));
export const salvarTipo = (t: Omit<TipoRegistro, 'id'> & { id?: string }) =>
  ok(supabase.from('tipos_registro').upsert({ ...t, e_sessao: t.categoria === 'evento' && t.e_sessao }).select().single());
export const excluirTipo = (id: string) => ok(supabase.from('tipos_registro').delete().eq('id', id));

export const listarNiveis = () => ok<Nivel[]>(supabase.from('niveis').select('*').order('id'));
export const salvarNivel = (id: number, d: { horizonte_meses: number | null; ve_nao_confirmados: boolean }) =>
  ok(supabase.from('niveis').update(d).eq('id', id));

export const listarAniversarios = () =>
  ok<Aniversario[]>(supabase.from('aniversarios').select('*').order('mes').order('dia'));
export const salvarAniversario = (a: Omit<Aniversario, 'id'> & { id?: string }) =>
  ok(supabase.from('aniversarios').upsert(a).select().single());
export const excluirAniversario = (id: string) => ok(supabase.from('aniversarios').delete().eq('id', id));

export const listarUsuarios = () => ok<Usuario[]>(supabase.from('usuarios').select('*').order('nome'));
export const salvarUsuario = (id: string, d: { nivel_id: number; ativo: boolean }) =>
  ok(supabase.from('usuarios').update(d).eq('id', id));

export async function buscarMeuUsuario(id: string): Promise<{ usuario: Usuario; nivel: Nivel } | null> {
  const { data, error } = await supabase.from('usuarios').select('*, nivel:niveis(*)').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { nivel, ...usuario } = data as Usuario & { nivel: Nivel };
  return { usuario, nivel };
}
