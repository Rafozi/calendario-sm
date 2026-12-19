import type { DataISO, Registro } from './tipos';

/** Minúsculas, sem acento e com espaços simples: "Sessão  ÚNICA" → "sessao unica". */
export function normalizarBusca(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Registros cujo título tem todas as palavras do termo (sem ligar para acento ou maiúscula).
 * Os próximos vêm primeiro, do mais perto ao mais longe; depois os anteriores, do mais recente.
 */
export function buscarPorNome(regs: Registro[], termo: string, hoje: DataISO, limite = 50): Registro[] {
  const palavras = normalizarBusca(termo).split(' ').filter(Boolean);
  if (palavras.length === 0) return [];
  const achados = regs.filter((r) => {
    const titulo = normalizarBusca(r.titulo);
    return palavras.every((p) => titulo.includes(p));
  });
  const proximos = achados.filter((r) => r.data >= hoje).sort((a, b) => a.data.localeCompare(b.data));
  const anteriores = achados.filter((r) => r.data < hoje).sort((a, b) => b.data.localeCompare(a.data));
  return [...proximos, ...anteriores].slice(0, limite);
}
