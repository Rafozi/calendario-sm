import type { Premissa } from './motor/tipos';
import type { Registro } from './tipos';

const maiuscula = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
const semPonto = (s: string) => s.trim().replace(/\.$/, '').toLocaleLowerCase('pt-BR');

/**
 * O motivo do motor costuma começar repetindo o título ou o tipo ("Sessão de Escala: 1º sábado de janeiro.",
 * "Sessão do Quadro em qui, 07/01: quinta, atende…", "Sessão de Escala Anual de data fixa: Sessão de Reis.").
 * Na fila de Pendentes o título e o tipo já aparecem logo acima, então mostra só o que vem depois do primeiro ": ".
 * Se o que sobra é só o título de novo, não mostra nada (null). "<nome> extra: …" vira "Extra: …".
 */
export function motivoSemTitulo(titulo: string, motivo: string | null, nomeTipo?: string): string | null {
  if (!motivo) return null;
  const corte = motivo.indexOf(': ');
  if (corte < 0) return motivo;
  const antes = motivo.slice(0, corte);
  const resto = motivo.slice(corte + 2).trim();
  const base = [titulo, nomeTipo].filter((n): n is string => !!n && antes.startsWith(n)).sort((a, b) => b.length - a.length)[0];
  if (!base || !resto) return motivo;
  if (semPonto(resto) === semPonto(titulo)) return null;
  if (antes.slice(base.length).trim() === 'extra') return `Extra: ${resto}`;
  return maiuscula(resto);
}

/**
 * O motivo do alerta de suspender vem do motor como fragmento ("privilegiar a Sessão de Escala Anual de 06/01",
 * "já há Sessão de Casal confirmada no 1º semestre (27/03)"). Para o diálogo, vira frase: maiúscula e ponto,
 * com "Para" na frente quando começa por verbo de finalidade.
 */
export function fraseDoMotivo(motivo: string | undefined): string | null {
  const m = motivo?.trim();
  if (!m) return null;
  const frase = /^privilegiar\b/i.test(m) ? `Para ${m.charAt(0).toLocaleLowerCase('pt-BR')}${m.slice(1)}` : maiuscula(m);
  return /[.!?]$/.test(frase) ? frase : `${frase}.`;
}

/**
 * Tipo da Sessão de Casal: o alvo da premissa de recorrência mensal que só reserva datas (5º sábado, uma por
 * semestre). Achar pela premissa, e não pelo nome, deixa renomear o tipo em Mais › Tipos sem sumir com os cartões.
 * Prefere a premissa ativa; uma desligada ainda serve para as reservas que já existem.
 */
export function tipoCasal(premissas: Pick<Premissa, 'modelo' | 'parametros' | 'tipo_alvo_id' | 'ativa'>[]): string | undefined {
  const reservas = premissas.filter((p) => p.modelo === 'recorrencia_mensal' && p.parametros?.apenasReservar === true && p.tipo_alvo_id);
  return (reservas.find((p) => p.ativa) ?? reservas[0])?.tipo_alvo_id ?? undefined;
}

export interface EscolhaDeCasal { ano: number; semestre: 1 | 2; opcoes: Registro[] }

/**
 * Sessão de Casal: uma por semestre, no 5º sábado de um mês que tenha 5 sábados. Quando o semestre tem mais de um
 * mês assim, o Gerar reserva todos (pendentes) e o editor escolhe em qual fica. Devolve os semestres com reserva
 * pendente e nenhuma Casal já confirmada (passe os registros confirmados em `confirmados`). Um semestre com uma
 * reserva só também entra: acontece quando o editor descartou as outras, e a que sobrou continua pedindo resposta
 * (confirmar ou descartar) em vez de ficar "(reserva)" para sempre. `casal` é o id do tipo (veja `tipoCasal`).
 */
export function escolhasDeCasal(pendentes: Registro[], casal: string | undefined, confirmados: Registro[] = []): EscolhaDeCasal[] {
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
