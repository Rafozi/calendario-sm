/**
 * Cópia offline dos dados no localStorage (prefixo "calmr:").
 * Só as entradas gravadas por salvarCache são dados: ficam num índice, com limite de MAX_ENTRADAS
 * (a menos usada sai primeiro) e são apagadas ao sair da conta. Preferências do aparelho que usam o
 * mesmo prefixo (ex.: "calmr:dica-instalar-fechada") não entram no índice e continuam depois do logout.
 */
const PREFIXO = 'calmr:';
const INDICE = `${PREFIXO}__cache-indice`;
export const MAX_ENTRADAS = 12;

function lerIndice(): string[] {
  try {
    const bruto = localStorage.getItem(INDICE);
    const lista = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function gravarIndice(chaves: string[]) {
  try { localStorage.setItem(INDICE, JSON.stringify(chaves)); } catch { /* cota cheia: ignora */ }
}

export function salvarCache<T>(chave: string, dados: T, agora: Date = new Date()): void {
  // mais recente na frente; o que passar do limite é apagado
  const indice = [chave, ...lerIndice().filter((c) => c !== chave)];
  for (const velha of indice.splice(MAX_ENTRADAS)) localStorage.removeItem(PREFIXO + velha);
  gravarIndice(indice);
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify({ dados, salvoEm: agora.toISOString() }));
  } catch {
    // cota cheia: libera as entradas mais antigas e tenta mais uma vez
    for (const velha of indice.splice(1)) localStorage.removeItem(PREFIXO + velha);
    gravarIndice(indice);
    try { localStorage.setItem(PREFIXO + chave, JSON.stringify({ dados, salvoEm: agora.toISOString() })); } catch { /* ignora */ }
  }
}

export function lerCache<T>(chave: string): { dados: T; salvoEm: string } | null {
  try {
    const bruto = localStorage.getItem(PREFIXO + chave);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

/** Ao sair da conta: apaga os dados guardados no aparelho (celular compartilhado), mantém as preferências. */
export function limparCacheDeDados(): void {
  for (const chave of lerIndice()) localStorage.removeItem(PREFIXO + chave);
  // entradas antigas, de antes do índice
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith(`${PREFIXO}dados:`)) localStorage.removeItem(k);
  }
  localStorage.removeItem(INDICE);
}
