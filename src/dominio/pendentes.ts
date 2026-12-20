import type { Registro, TipoRegistro } from './tipos';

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

export interface EscolhaDeCasal { ano: number; semestre: 1 | 2; opcoes: Registro[] }

/**
 * Sessão de Casal: uma por semestre, no 5º sábado de um mês que tenha 5 sábados. Quando o semestre tem mais de um
 * mês assim, o Gerar reserva todos (pendentes) e o editor escolhe em qual fica. Devolve os semestres com reserva
 * pendente e nenhuma Casal já confirmada (passe os registros confirmados em `confirmados`). Um semestre com uma
 * reserva só também entra: acontece quando o editor descartou as outras, e a que sobrou continua pedindo resposta
 * (confirmar ou descartar) em vez de ficar "(reserva)" para sempre.
 */
export function escolhasDeCasal(pendentes: Registro[], tipos: TipoRegistro[], confirmados: Registro[] = []): EscolhaDeCasal[] {
  const casal = tipos.find((t) => t.nome === NOME_CASAL)?.id;
  if (!casal) return [];
  const chave = (r: Registro) => `${r.data.slice(0, 4)}:${Number(r.data.slice(5, 7)) <= 6 ? 1 : 2}`;
  const jaConfirmado = new Set(confirmados.filter((r) => r.tipo_id === casal && r.status === 'confirmado').map(chave));
  const grupos = new Map<string, Registro[]>();
  for (const r of pendentes) {
    if (r.tipo_id !== casal || r.status !== 'pendente' || jaConfirmado.has(chave(r))) continue;
    grupos.set(chave(r), [...(grupos.get(chave(r)) ?? []), r]);
  }
  return [...grupos].sort(([a], [b]) => a.localeCompare(b)).map(([k, rs]) => ({
    ano: Number(k.slice(0, 4)), semestre: Number(k.slice(5)) as 1 | 2,
    opcoes: [...rs].sort((a, b) => a.data.localeCompare(b.data)),
  }));
}

/** Nome do tipo semeado pela migração inicial (o banco não tem código para tipos de evento). */
export const NOME_CASAL = 'Sessão de Casal';
