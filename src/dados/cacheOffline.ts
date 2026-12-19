const PREFIXO = 'calmr:';

export function salvarCache<T>(chave: string, dados: T, agora: Date = new Date()): void {
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify({ dados, salvoEm: agora.toISOString() }));
  } catch { /* cota cheia: ignora */ }
}

export function lerCache<T>(chave: string): { dados: T; salvoEm: string } | null {
  try {
    const bruto = localStorage.getItem(PREFIXO + chave);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}
