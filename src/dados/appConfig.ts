import { supabase } from './supabase';

/**
 * O que o app lê de `app_config` (só as migrações e o script de backup gravam lá):
 * - `versao_minima`: a menor versão do app que o banco aceita;
 * - `versao_banco`: o número da última migração aplicada;
 * - `ultimo_backup`: quando o backup agendado rodou pela última vez (ISO; vazio = nunca).
 * Cada campo é null quando a linha não existe ou não tem um valor legível.
 */
export interface ConfigDoBanco {
  versaoMinima: number | null;
  versaoBanco: number | null;
  /** null: a linha não existe (banco sem a migração 23); '': nenhum backup registrado ainda. */
  ultimoBackup: string | null;
}

const numero = (v: unknown): number | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Das linhas de `app_config` para os campos que o app usa. Puro. */
export function lerConfig(linhas: { chave?: unknown; valor?: unknown }[]): ConfigDoBanco {
  const valor = (chave: string) => linhas.find((l) => l.chave === chave)?.valor;
  const backup = valor('ultimo_backup');
  return {
    versaoMinima: numero(valor('versao_minima')),
    versaoBanco: numero(valor('versao_banco')),
    ultimoBackup: typeof backup === 'string' ? backup.trim() : null,
  };
}

/** Lê `app_config` inteira (são poucas linhas) numa consulta só. */
export async function buscarConfig(): Promise<ConfigDoBanco> {
  const { data, error } = await supabase.from('app_config').select('chave, valor');
  if (error) throw error;
  return lerConfig(Array.isArray(data) ? data : []);
}

/** `app_config.versao_minima`: a menor versão do app que o banco aceita. null se não houver a linha. */
export async function buscarVersaoMinima(): Promise<number | null> {
  return (await buscarConfig()).versaoMinima;
}

/** Depois de quantos dias sem backup o editor é avisado (o backup agendado é semanal). */
export const DIAS_SEM_BACKUP = 8;

/**
 * Há quantos dias inteiros foi o último backup. null quando não há backup registrado (valor vazio) ou o valor
 * não é uma data. Um horário no futuro (relógio do aparelho atrasado) conta como 0.
 */
export function diasDesdeOBackup(ultimoBackup: string | null, agora: Date = new Date()): number | null {
  if (!ultimoBackup) return null;
  const t = new Date(ultimoBackup).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((agora.getTime() - t) / 86_400_000));
}

/** O backup está atrasado: nunca rodou, ou rodou há mais de 8 dias. */
export function backupAtrasado(ultimoBackup: string | null, agora: Date = new Date()): boolean {
  if (!ultimoBackup) return true;
  const t = new Date(ultimoBackup).getTime();
  if (Number.isNaN(t)) return true;
  return agora.getTime() - t > DIAS_SEM_BACKUP * 86_400_000;
}

/** O texto do aviso para o editor; null quando o backup está em dia. */
export function avisoDeBackup(ultimoBackup: string | null, agora: Date = new Date()): string | null {
  if (!backupAtrasado(ultimoBackup, agora)) return null;
  const dias = diasDesdeOBackup(ultimoBackup, agora);
  const quando = dias === null ? 'Nenhum backup registrado ainda.' : `Último backup: há ${dias} dias.`;
  return `${quando} Confira em GitHub → Actions → Backup.`;
}
