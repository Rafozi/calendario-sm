import type { DataISO } from '../dominio/tipos';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';

/**
 * A ordem escolhida para os dias com mais de um registro (tabela `ordem_do_dia`, migração 28). Ver src/dominio/ordem.ts.
 * Se o banco ainda não tem a tabela (migração não aplicada), a leitura devolve "sem ordem" e o app segue com a ordem de sempre.
 */

/** O erro diz que a tabela não existe (banco anterior à migração 28)? */
export function tabelaAusente(e: unknown): boolean {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  return code === 'PGRST205' || code === '42P01' || /ordem_do_dia/.test(message ?? '') && /(does not exist|schema cache|not find)/i.test(message ?? '');
}

export async function listarOrdemDoDia(de: DataISO, ate: DataISO): Promise<Map<DataISO, string[]>> {
  try {
    const linhas = await todasAsPaginas<{ data: DataISO; ids: string[] }>((i, f) => supabase.from('ordem_do_dia')
      .select('data, ids').gte('data', de).lte('data', ate).order('data').range(i, f));
    return new Map(linhas.map((l) => [l.data, l.ids ?? []]));
  } catch (e) {
    if (tabelaAusente(e)) return new Map();
    throw e;
  }
}

/** Grava a ordem de um dia (só o nível Edição consegue: o banco recusa os outros). */
export async function gravarOrdemDoDia(data: DataISO, ids: readonly string[]): Promise<void> {
  const { error } = await supabase.from('ordem_do_dia').upsert({ data, ids: [...ids] }, { onConflict: 'data' });
  if (error) throw error;
}
