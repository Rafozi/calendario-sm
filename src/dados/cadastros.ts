import type { Aniversario, Grau, Nivel, TipoRegistro, Usuario } from '../dominio/tipos';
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
/** Os parâmetros de um perfil de visualização. Só o que mudou vai ao banco. */
export const salvarNivel = (id: number, d: Partial<Pick<Nivel, 'horizonte_meses' | 've_nao_confirmados' | 'tipos_ocultos'>>) =>
  ok(supabase.from('niveis').update(d).eq('id', id).select('id').single());

export const listarAniversarios = () =>
  ok<Aniversario[]>(supabase.from('aniversarios').select('*').order('mes').order('dia'));
export const salvarAniversario = (a: Omit<Aniversario, 'id'> & { id?: string }) =>
  ok(supabase.from('aniversarios').upsert(a).select().single());
export const excluirAniversario = (id: string) => ok(supabase.from('aniversarios').delete().eq('id', id));

export const listarUsuarios = () => ok<Usuario[]>(supabase.from('usuarios').select('*').order('nome'));
/**
 * Altera o grau (o perfil acompanha, pelo banco), o acesso de administrador ou o ativo de uma pessoa. Só administrador
 * consegue; `.single()` faz a recusa silenciosa do banco (nenhuma linha alterada) virar erro.
 */
export const salvarUsuario = (id: string, d: { grau?: Grau; admin?: boolean; ativo?: boolean }) =>
  ok(supabase.from('usuarios').update(d).eq('id', id).select('id').single());

export async function buscarMeuUsuario(id: string): Promise<{ usuario: Usuario; nivel: Nivel } | null> {
  const { data, error } = await supabase.from('usuarios').select('*, nivel:niveis(*)').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { nivel, ...usuario } = data as Usuario & { nivel: Nivel };
  return { usuario, nivel };
}
