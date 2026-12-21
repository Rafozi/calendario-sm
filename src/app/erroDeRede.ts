import { erroSemRede } from '../dados/fetchComPrazo';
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

export const SEM_CONEXAO = 'Sem conexão. Tente de novo quando a internet voltar.';

/**
 * Atalho offline, num lugar só: toda carga e toda gravação das telas passa por aqui. Sem internet falha na hora com
 * um erro de rede; sem isso, com o token vencido, a renovação do login tentaria por ~25 s antes de a chamada falhar.
 */
export async function comRede<T>(acao: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw erroSemRede('sem internet');
  return acao();
}

/** Mensagem de uma ação que falhou: "Sem conexão…" quando foi a rede, senão a mensagem da própria ação. */
export const mensagemDeFalha = (e: unknown, falha: string): string => (ehErroDeRede(e) ? SEM_CONEXAO : falha);
