import { listarTipos } from '../dados/cadastros';
import type { TipoRegistro } from '../dominio/tipos';

/** Os tipos quase nunca mudam: guarda em memória por VALIDADE_MS em vez de buscar a cada troca de mês. */
const VALIDADE_MS = 5 * 60 * 1000;
let guardado: { quando: number; promessa: Promise<TipoRegistro[]> } | null = null;

export function tiposEmCache(agora = Date.now()): Promise<TipoRegistro[]> {
  if (guardado && agora - guardado.quando < VALIDADE_MS) return guardado.promessa;
  const promessa = listarTipos();
  const este = { quando: agora, promessa };
  guardado = este;
  // falha não fica guardada: a próxima chamada tenta de novo
  promessa.catch(() => { if (guardado === este) guardado = null; });
  return promessa;
}

/** Depois de criar, editar ou excluir um tipo. */
export function esquecerTipos(): void {
  guardado = null;
}
