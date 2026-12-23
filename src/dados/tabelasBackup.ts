/**
 * Tabelas do backup, na ordem em que podem ser restauradas (cada uma só depende das anteriores).
 * Puro: usado pelo app (Exportar) e pelo script do backup semanal (Node).
 */
export const TABELAS_BACKUP = [
  'niveis', 'tipos_registro', 'aniversarios', 'convites', 'usuarios', 'premissas', 'lotes_importacao', 'registros',
] as const;
export type TabelaBackup = (typeof TABELAS_BACKUP)[number];

export interface Backup {
  versao: 1;
  gerado_em: string;
  tabelas: Record<TabelaBackup, Record<string, unknown>[]>;
}
