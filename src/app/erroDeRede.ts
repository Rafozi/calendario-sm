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

export const SEM_INTERNET_ENTRAR = 'Sem conexão. Confira a internet e tente de novo.';
export const SERVIDOR_ENTRAR = 'Não foi possível entrar agora. Tente de novo em instantes.';
export const SENHA_ENTRAR = 'E-mail ou senha incorretos.';

/**
 * O que dizer quando o login falha. O servidor respondeu com erro (500 e vizinhos, ou 429): "tente de novo em
 * instantes", mesmo que a biblioteca de login chame isso de erro "retentável" (`AuthRetryableFetchError`, o mesmo
 * nome que ela dá à falta de rede; antes, por causa do nome, o 500 aparecia como "Sem conexão": auditoria 7).
 * Sem resposta nenhuma (sem status): é a conexão. Status 400: credenciais erradas.
 */
export function mensagemDeEntrada(falha: unknown, online?: boolean): string {
  const status = typeof falha === 'object' && falha !== null && 'status' in falha ? Number((falha as { status: unknown }).status) : 0;
  if (status >= 500 || status === 429) return SERVIDOR_ENTRAR;
  if (ehErroDeRede(falha, online) || !status) return SEM_INTERNET_ENTRAR;
  return SENHA_ENTRAR;
}

/** Mensagem de uma ação que falhou: "Sem conexão…" quando foi a rede, senão a mensagem da própria ação. */
export const mensagemDeFalha = (e: unknown, falha: string): string => (ehErroDeRede(e) ? SEM_CONEXAO : falha);
