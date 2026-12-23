import type { SupabaseClient } from '@supabase/supabase-js';
import { lerMapeamentoSalvo, type LinhaParaGravar, type MapeamentoSalvo } from '../dominio/importacao';
import type { DataISO, Registro } from '../dominio/tipos';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';

/** Uma planilha regional gravada (tabela `lotes_importacao`, migração 26). */
export interface LoteImportacao {
  id: string;
  criado_em: string;
  criado_por: string | null;
  /** Nome de quem importou, quando o cadastro ainda existe (preenchido por `listarLotes`). */
  quem: string | null;
  arquivo_nome: string;
  mapeamento: MapeamentoSalvo | null;
  /** Quantos registros a planilha gravou. Alguns podem ter sido excluídos um a um depois. */
  quantidade: number;
}

export interface ResultadoImportacao { lote_id: string | null; gravados: number; pulados: number }

/** Registros regionais já gravados no período (data e título), para a prévia marcar os duplicados. */
export async function listarRegionais(de: DataISO, ate: DataISO): Promise<Pick<Registro, 'data' | 'titulo'>[]> {
  return todasAsPaginas<Pick<Registro, 'data' | 'titulo'>>((i, f) => supabase.from('registros').select('data, titulo')
    .eq('origem', 'regional').gte('data', de).lte('data', ate).order('data').order('id').range(i, f));
}

/**
 * Grava a planilha: o lote e os registros dele numa transação só (função `importar_regional` do banco). Uma linha
 * recusada desfaz tudo. O banco pula de novo o que já existe (outra pessoa pode ter importado enquanto a prévia
 * estava aberta) e devolve quantos gravou e quantos pulou.
 */
export async function importarRegional(
  arquivo: string, mapeamento: MapeamentoSalvo, linhas: LinhaParaGravar[], cliente: SupabaseClient = supabase,
): Promise<ResultadoImportacao> {
  const { data, error } = await cliente.rpc('importar_regional', { p_arquivo: arquivo, p_mapeamento: mapeamento, p_linhas: linhas });
  if (error) throw error;
  const r = (data ?? {}) as Partial<ResultadoImportacao>;
  return { lote_id: r.lote_id ?? null, gravados: Number(r.gravados ?? 0), pulados: Number(r.pulados ?? 0) };
}

/** As planilhas já gravadas, da mais nova para a mais antiga. */
export async function listarLotes(): Promise<LoteImportacao[]> {
  const { data, error } = await supabase.from('lotes_importacao')
    .select('id, criado_em, criado_por, arquivo_nome, mapeamento, quantidade').order('criado_em', { ascending: false }).limit(100);
  if (error) throw error;
  const lotes = (data ?? []) as (Omit<LoteImportacao, 'quem' | 'mapeamento'> & { mapeamento: unknown })[];
  const nomes = new Map<string, string>();
  const ids = [...new Set(lotes.map((l) => l.criado_por).filter((u): u is string => !!u))];
  if (ids.length > 0) {
    try {
      const { data: us } = await supabase.from('usuarios').select('id, nome').in('id', ids);
      if (Array.isArray(us)) for (const u of us as { id: string; nome: string | null }[]) if (u.nome) nomes.set(u.id, u.nome);
    } catch { /* sem os nomes a lista continua útil */ }
  }
  return lotes.map((l) => ({ ...l, mapeamento: lerMapeamentoSalvo(l.mapeamento), quem: (l.criado_por && nomes.get(l.criado_por)) || null }));
}

/**
 * Para o diálogo do "Desfazer lote": quantos registros o lote ainda tem e quantos deles foram editados à mão depois
 * da importação (a versão do registro é mais nova do que o lote).
 */
export async function resumoDoLote(lote: Pick<LoteImportacao, 'id' | 'criado_em'>, cliente: SupabaseClient = supabase): Promise<{ total: number; editados: number }> {
  const contar = async (editados: boolean) => {
    let q = cliente.from('registros').select('id', { count: 'exact', head: true }).eq('lote_id', lote.id);
    if (editados) q = q.gt('atualizado_em', lote.criado_em);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  };
  const [total, editados] = await Promise.all([contar(false), contar(true)]);
  return { total, editados };
}

/** Apaga os registros do lote (também os editados à mão depois) e o lote. Devolve quantos registros saíram. */
export async function desfazerLote(id: string, cliente: SupabaseClient = supabase): Promise<number> {
  const { data, error } = await cliente.rpc('desfazer_lote_importacao', { p_lote: id });
  if (error) throw error;
  return Number(data ?? 0);
}
