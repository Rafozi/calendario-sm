import type { DataISO, Registro } from '../dominio/tipos';
import { COLUNAS, normalizar } from './registros';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';
import { TABELAS_BACKUP, type Backup, type TabelaBackup } from './tabelasBackup';

/** Registros do período, inclusive os descartados. */
export async function listarRegistrosParaExportar(de: DataISO, ate: DataISO): Promise<Registro[]> {
  const linhas = await todasAsPaginas<Registro>((i, f) => supabase.from('registros').select(COLUNAS)
    .gte('data', de).lte('data', ate).order('data').order('id').range(i, f));
  return linhas.map(normalizar);
}

/** Tudo o que o editor lê, tabela por tabela, na ordem de restauração. Todas as tabelas têm `id`. */
export async function montarBackup(): Promise<Backup> {
  const tabelas = {} as Backup['tabelas'];
  for (const t of TABELAS_BACKUP as readonly TabelaBackup[]) {
    tabelas[t] = await todasAsPaginas<Record<string, unknown>>((i, f) =>
      supabase.from(t).select('*').order('id').range(i, f));
  }
  return { versao: 1, gerado_em: new Date().toISOString(), tabelas };
}
