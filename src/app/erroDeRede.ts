/**
 * Falha de rede (sem internet, servidor fora do ar) ou outro erro (permissão, bug)?
 * Só a de rede deve virar o aviso "Sem conexão". O supabase-js devolve a falha do fetch como
 * um erro cuja mensagem contém "Failed to fetch" (Chrome), "Load failed" (Safari) ou "NetworkError" (Firefox).
 */
export function ehErroDeRede(e: unknown, online = typeof navigator === 'undefined' ? true : navigator.onLine): boolean {
  if (!online) return true;
  if (e instanceof TypeError) return true;
  const msg = typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(msg);
}
