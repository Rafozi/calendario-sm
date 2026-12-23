import type { DataISO, Registro, Status } from '../tipos';
import { dataFixaAnual, diaSemana, proximidadeAlvo, recorrenciaMensal } from './modelos/calendario';
import { eventoRegional, suspensaoPerto, umaSessaoPorDia } from './modelos/dia';
import { condicaoLivre, frequenciaMinima } from './modelos/frequencia';
import { excecaoLimitada, intervalo, janelaPrimeira, ordemPrimeiras } from './modelos/sequencia';
import type { Alerta, ContextoAno, Modelo, Premissa, Validador } from './tipos';

const VALIDADORES: Record<Modelo, Validador> = {
  recorrencia_mensal: recorrenciaMensal, data_fixa_anual: dataFixaAnual, dia_semana: diaSemana,
  proximidade_alvo: proximidadeAlvo, intervalo, janela_primeira: janelaPrimeira,
  ordem_primeiras: ordemPrimeiras, excecao_limitada: excecaoLimitada,
  condicao_livre: condicaoLivre, frequencia_minima: frequenciaMinima,
  uma_sessao_por_dia: umaSessaoPorDia, suspensao_perto: suspensaoPerto, evento_regional: eventoRegional,
};

/** Alertas das premissas obrigatórias e de preferência. As desejáveis nunca viram alerta. */
export function validar(ctx: ContextoAno): Alerta[] {
  return validarTudo(ctx).filter((a) => a.forca !== 'desejavel');
}

/** Inclui as premissas desejáveis: só o Gerar usa, para desempatar datas. */
export function validarTudo(ctx: ContextoAno): Alerta[] {
  return ctx.premissas
    .filter((p) => p.ativa && VALIDADORES[p.modelo])
    .sort((a, b) => a.ordem - b.ordem)
    .flatMap((p) => {
      try { return VALIDADORES[p.modelo](p, ctx); }
      catch { return [alertaPremissaComDefeito(p)]; }
    });
}

/**
 * Premissa com parâmetros que não fazem sentido (ex.: editada à mão no banco, ou apontando para um tipo apagado):
 * vira um alerta em vez de derrubar a tela ou o "Gerar".
 */
export function alertaPremissaComDefeito(p: Premissa): Alerta {
  const nome = p.descricao?.trim() || p.modelo;
  return {
    chave: `${p.id}:defeito`, forca: 'obrigatoria', premissaId: p.id, registrosIds: [],
    mensagem: `A premissa "${nome}" tem um problema nos parâmetros e não foi aplicada. Abra e salve de novo.`,
  };
}

export const NOVO_ID = '__novo__';
export interface Mudanca { id: string | null; tipo_id: string; data: DataISO; hora: string | null; status: Status | null }

export function simularMudanca(registros: Registro[], m: Mudanca): Registro[] {
  const campos = { tipo_id: m.tipo_id, data: m.data, hora: m.hora, status: m.status };
  if (m.id && registros.some((r) => r.id === m.id)) {
    return registros.map((r) => (r.id === m.id ? { ...r, ...campos } : r));
  }
  return [...registros, {
    id: NOVO_ID, ...campos, titulo: '', descricao: null, origem: 'manual', chave_geracao: null, atualizado_em: '',
  }];
}

export interface Comparacao { novos: Alerta[]; resolvidos: Alerta[]; continuam: Alerta[] }

export function compararAlertas(antes: Alerta[], depois: Alerta[], registroId: string): Comparacao {
  const chavesAntes = new Set(antes.map((a) => a.chave));
  const chavesDepois = new Set(depois.map((a) => a.chave));
  return {
    novos: depois.filter((a) => !chavesAntes.has(a.chave)),
    resolvidos: antes.filter((a) => !chavesDepois.has(a.chave)),
    continuam: depois.filter((a) => chavesAntes.has(a.chave) && a.registrosIds.includes(registroId)),
  };
}

export function alertasDaMudanca(base: Omit<ContextoAno, 'ano'>, m: Mudanca, anos: number[]): Comparacao {
  const simulados = simularMudanca(base.registros, m);
  const idAlvo = m.id && base.registros.some((r) => r.id === m.id) ? m.id : NOVO_ID;
  const partes = [...new Set(anos)].map((ano) => compararAlertas(
    validar({ ...base, ano }), validar({ ...base, ano, registros: simulados }), idAlvo));
  return {
    novos: partes.flatMap((x) => x.novos),
    resolvidos: partes.flatMap((x) => x.resolvidos),
    continuam: partes.flatMap((x) => x.continuam),
  };
}
