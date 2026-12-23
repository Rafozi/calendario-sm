/**
 * Tabelas do backup, na ordem em que podem ser restauradas (cada uma só depende das anteriores).
 * Puro: usado pelo app (Exportar) e pelo script do backup semanal (Node).
 */
export const TABELAS_BACKUP = [
  'niveis', 'tipos_registro', 'aniversarios', 'convites', 'usuarios', 'premissas', 'lotes_importacao', 'registros', 'ordem_do_dia',
] as const;
export type TabelaBackup = (typeof TABELAS_BACKUP)[number];

/** Coluna que identifica cada linha (ordenar a leitura, casar no upsert). Quase todas têm `id`; a ordem do dia é por data. */
export const CHAVE_BACKUP: Readonly<Partial<Record<TabelaBackup, string>>> = { ordem_do_dia: 'data' };
export const chaveDaTabela = (t: TabelaBackup): string => CHAVE_BACKUP[t] ?? 'id';

export interface Backup {
  versao: 1;
  gerado_em: string;
  tabelas: Record<TabelaBackup, Record<string, unknown>[]>;
}
