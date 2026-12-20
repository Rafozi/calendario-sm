/** Prazo de cada tentativa de chamada à API. Rede ruim (Wi-Fi sem saída) não deixa a tela esperando sem fim. */
export const PRAZO_MS = 10_000;

/**
 * Erro que o postgrest-js não tenta de novo (nome AbortError) e que o app reconhece como falta de rede
 * (mensagem com "Failed to fetch"). Usado quando o aparelho está sem internet ou a tentativa passou do prazo.
 */
export function erroSemRede(motivo: string): Error {
  const e = new Error(`Failed to fetch (${motivo})`);
  e.name = 'AbortError';
  return e;
}

/**
 * `fetch` para o cliente do Supabase:
 * - sem internet (`navigator.onLine === false`): falha na hora, sem as 3 novas tentativas do postgrest-js;
 * - com internet: cada tentativa tem prazo de `prazoMs`; passado o prazo, falha sem nova tentativa.
 * Um `signal` vindo de quem chamou (ex.: `.abortSignal()`) continua valendo.
 */
export function fetchComPrazo(
  base: typeof fetch = (...a) => fetch(...a),
  prazoMs = PRAZO_MS,
  online: () => boolean = () => typeof navigator === 'undefined' || navigator.onLine,
): typeof fetch {
  return async (entrada, init = {}) => {
    if (!online()) throw erroSemRede('sem internet');
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), prazoMs);
    const externo = init.signal;
    const repassar = () => controle.abort();
    if (externo) {
      if (externo.aborted) controle.abort();
      else externo.addEventListener('abort', repassar, { once: true });
    }
    try {
      return await base(entrada, { ...init, signal: controle.signal });
    } catch (e) {
      // passou do prazo (não foi quem chamou que cancelou): vira falta de rede, sem nova tentativa
      if (controle.signal.aborted && !externo?.aborted) throw erroSemRede('prazo');
      throw e;
    } finally {
      clearTimeout(relogio);
      externo?.removeEventListener('abort', repassar);
    }
  };
}
