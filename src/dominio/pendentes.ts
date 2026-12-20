/**
 * O motivo do motor costuma repetir o título ("Sessão de Escala: 1º sábado de janeiro.").
 * Na fila de Pendentes o título já aparece logo acima, então mostra só o resto.
 */
export function motivoSemTitulo(titulo: string, motivo: string | null): string | null {
  if (!motivo) return null;
  const prefixo = `${titulo}: `;
  if (!motivo.startsWith(prefixo) || motivo.length === prefixo.length) return motivo;
  const resto = motivo.slice(prefixo.length);
  return resto.charAt(0).toLocaleUpperCase('pt-BR') + resto.slice(1);
}
