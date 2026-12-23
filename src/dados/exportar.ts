import type { DataISO, Registro } from '../dominio/tipos';
import { COLUNAS, normalizar } from './registros';
import { tabelaAusente } from './ordemDoDia';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';
import { TABELAS_BACKUP, chaveDaTabela, type Backup, type TabelaBackup } from './tabelasBackup';

/** Registros do período, inclusive os descartados. */
export async function listarRegistrosParaExportar(de: DataISO, ate: DataISO): Promise<Registro[]> {
  const linhas = await todasAsPaginas<Registro>((i, f) => supabase.from('registros').select(COLUNAS)
    .gte('data', de).lte('data', ate).order('data').order('id').range(i, f));
  return linhas.map(normalizar);
}

/** Tudo o que o editor lê, tabela por tabela, na ordem de restauração. Ordena pela chave de cada tabela (`id`, ou `data` na ordem do dia). */
export async function montarBackup(): Promise<Backup> {
  const tabelas = {} as Backup['tabelas'];
  for (const t of TABELAS_BACKUP as readonly TabelaBackup[]) {
    try {
      tabelas[t] = await todasAsPaginas<Record<string, unknown>>((i, f) =>
        supabase.from(t).select('*').order(chaveDaTabela(t)).range(i, f));
    } catch (e) {
      // banco anterior à migração 28 (sem a tabela da ordem do dia): o backup sai sem ela
      if (t === 'ordem_do_dia' && tabelaAusente(e)) tabelas[t] = []; else throw e;
    }
  }
  return { versao: 1, gerado_em: new Date().toISOString(), tabelas };
}
