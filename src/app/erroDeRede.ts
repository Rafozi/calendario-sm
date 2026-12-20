import type { DataISO } from '../dominio/tipos';

/**
 * Falha de rede (sem internet, servidor fora do ar) ou outro erro (permissão, bug)?
 * Só a de rede deve virar o aviso "Sem conexão". O supabase-js devolve a falha do fetch como
 * um erro cuja mensagem contém "Failed to fetch" (Chrome), "Load failed" (Safari) ou "NetworkError" (Firefox).
 * Um TypeError qualquer (bug de código) não conta: senão o bug apareceria como "Sem conexão".
 */
export function ehErroDeRede(e: unknown, online = typeof navigator === 'undefined' ? true : navigator.onLine): boolean {
  if (!online) return true;
  const msg = typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(msg);
}

/** Chave da cópia offline: por mês, para não mudar todo dia na Lista (que vai de hoje−366 a hoje+800). */
export const chaveDoIntervalo = (de: DataISO, ate: DataISO) => `dados:${de.slice(0, 7)}:${ate.slice(0, 7)}`;
