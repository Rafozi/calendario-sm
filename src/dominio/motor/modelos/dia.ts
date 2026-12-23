import { diferencaDias } from '../../datas';
import type { DataISO, Registro } from '../../tipos';
import { alerta, anoDe, conta, fmt, nomeTipo, ocorrencias, sessoesNoDia } from '../contexto';
import type { Alerta, ContextoAno, ParamsCondicaoLivre, ParamsSuspensaoPerto, Premissa, Validador } from '../tipos';

const dataComAno = (d: DataISO) => `${fmt(d)}/${anoDe(d)}`;

/** Tipos que já têm "Dia livre: o próprio dia" obrigatória: o validador deles avisa o choque, então aqui não repete. */
function tiposComDiaLivreProprio(ctx: ContextoAno): Set<string | null> {
  return new Set(ctx.premissas.filter((p) => p.ativa && p.modelo === 'condicao_livre' && p.forca === 'obrigatoria'
    && (p.parametros as unknown as ParamsCondicaoLivre).exige === 'proprio_dia').map((p) => p.tipo_alvo_id));
}

/** Premissas "pode ser suspensa perto de" ativas, para achar quem suspender quando há choque. */
function suspensoes(ctx: ContextoAno): { tipoId: string; pr: ParamsSuspensaoPerto }[] {
  return ctx.premissas.filter((p) => p.ativa && p.modelo === 'suspensao_perto' && p.tipo_alvo_id)
    .map((p) => ({ tipoId: p.tipo_alvo_id!, pr: p.parametros as unknown as ParamsSuspensaoPerto }));
}

/**
 * Uma sessão por dia, para todos os tipos (decisão do núcleo, 20/12/2026). Só acusa os choques entre tipos que não
 * têm "Dia livre: o próprio dia" (ex.: Escala, Escala Anual, Casal); os outros já são avisados pela própria premissa.
 * Escala no dia da Escala Anual: a Escala deve ser suspensa (a tela oferece o botão).
 */
export const umaSessaoPorDia: Validador = (p, ctx) => {
  const cobertos = tiposComDiaLivreProprio(ctx);
  const susp = suspensoes(ctx);
  const dias = new Map<DataISO, Registro[]>();
  for (const r of ctx.registros) {
    if (anoDe(r.data) !== ctx.ano || dias.has(r.data)) continue;
    const doDia = sessoesNoDia(ctx, r.data).filter((x) => !cobertos.has(x.tipo_id));
    if (doDia.length >= 2) dias.set(r.data, doDia);
  }
  const out: Alerta[] = [];
  for (const [data, doDia] of [...dias].sort(([a], [b]) => a.localeCompare(b))) {
    const ids = doDia.map((r) => r.id);
    const suspensivel = doDia.find((r) => susp.some((s) => s.tipoId === r.tipo_id
      && doDia.some((o) => o.tipo_id === s.pr.tipoReferenciaId)));
    if (suspensivel) {
      const ref = doDia.find((o) => susp.some((s) => s.tipoId === suspensivel.tipo_id && s.pr.tipoReferenciaId === o.tipo_id))!;
      const nome = nomeTipo(ctx, suspensivel.tipo_id); const nomeRef = nomeTipo(ctx, ref.tipo_id);
      out.push({ ...alerta(p, data, ids, `${nome} no dia da ${nomeRef} (${fmt(data)}): suspenda a ${nome}`,
        `Suspender a ${nome} de ${fmt(data)}`),
        acao: { tipo: 'suspender', registroId: suspensivel.id, motivo: `privilegiar a ${nomeRef} de ${fmt(data)}` } });
      continue;
    }
    const nomes = [...new Set(doDia.map((r) => nomeTipo(ctx, r.tipo_id)))];
    out.push(alerta(p, data, ids, nomes.length === 1
      ? `${fmt(data)}: ${doDia.length} ${nomes[0]} no mesmo dia`
      : `${fmt(data)}: duas sessões no mesmo dia (${nomes.join(' e ')})`));
  }
  return out;
};

/**
 * Pode ser suspensa perto de outra (ex.: Escala a até 2 dias de uma Escala Anual): alerta de preferência com o botão
 * "Suspender". No mesmo dia quem avisa é "Uma sessão por dia", como obrigatório.
 */
export const suspensaoPerto: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsSuspensaoPerto;
  const nome = nomeTipo(ctx, p.tipo_alvo_id); const nomeRef = nomeTipo(ctx, pr.tipoReferenciaId);
  const refs = ocorrencias(ctx, pr.tipoReferenciaId);
  return ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).flatMap((r) => {
    const ref = refs.find((x) => { const d = Math.abs(diferencaDias(x.data, r.data)); return d >= 1 && d <= pr.dias; });
    if (!ref) return [];
    const d = Math.abs(diferencaDias(ref.data, r.data));
    return [{ ...alerta(p, r.id, [r.id, ref.id],
      `${nome} de ${dataComAno(r.data)} a ${d} ${d === 1 ? 'dia' : 'dias'} da ${nomeRef} de ${fmt(ref.data)}: pode ser suspensa.`,
      `Suspender a ${nome} de ${fmt(r.data)}`),
      acao: { tipo: 'suspender' as const, registroId: r.id, motivo: `privilegiar a ${nomeRef} de ${fmt(ref.data)}` } }];
  });
};

/** Datas do tipo que podem faltar sem alerta: a até `dias` de uma ocorrência do tipo de referência (já suspensas). */
export function datasSuspensiveis(ctx: ContextoAno, tipoId: string | null): (data: DataISO) => boolean {
  const regras: Premissa[] = ctx.premissas.filter((p) => p.ativa && p.modelo === 'suspensao_perto' && p.tipo_alvo_id === tipoId);
  if (regras.length === 0) return () => false;
  return (data) => regras.some((p) => {
    const pr = p.parametros as unknown as ParamsSuspensaoPerto;
    return ocorrencias(ctx, pr.tipoReferenciaId).some((x) => Math.abs(diferencaDias(x.data, data)) <= pr.dias);
  });
}

/**
 * Eventos regionais que contam para o alerta, por dia: evento (pendente ou confirmado) que não é sessão e que veio da
 * importação regional (origem `regional`) ou é do tipo "Regional" ou "Sessão Regional" lançado à mão. A "Informação Regional" (aniversário
 * de núcleo, aviso) é informação, não tem status e nunca entra aqui.
 */
export function eventosRegionaisPorDia(ctx: ContextoAno): Map<DataISO, Registro[]> {
  const sessao = new Set(ctx.tipos.filter((t) => t.e_sessao).map((t) => t.id));
  const tipoRegional = new Set(ctx.tipos.filter((t) => t.codigo === 'regional' || t.codigo === 'regional_sessao').map((t) => t.id));
  const dias = new Map<DataISO, Registro[]>();
  for (const r of ctx.registros) {
    if (!conta(r) || sessao.has(r.tipo_id) || !(r.origem === 'regional' || tipoRegional.has(r.tipo_id))) continue;
    dias.set(r.data, [...(dias.get(r.data) ?? []), r]);
  }
  return dias;
}

/**
 * Evento regional no mesmo dia de uma sessão do núcleo (decisão do dono, fase 5): um alerta por sessão. O Gerar usa o
 * mesmo alerta para não sugerir sessão nesses dias; a Escala e a Escala Anual, de data fixa, nascem e ganham o alerta.
 */
export const eventoRegional: Validador = (p, ctx) => {
  const regionais = eventosRegionaisPorDia(ctx);
  if (regionais.size === 0) return [];
  const sessao = new Set(ctx.tipos.filter((t) => t.e_sessao).map((t) => t.id));
  return ctx.registros
    .filter((r) => anoDe(r.data) === ctx.ano && conta(r) && sessao.has(r.tipo_id) && regionais.has(r.data))
    .sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id))
    .map((s) => {
      const doDia = regionais.get(s.data)!;
      const nomes = doDia.map((r) => `"${r.titulo}"`).join(', ');
      return alerta(p, s.id, [s.id, ...doDia.map((r) => r.id)], doDia.length === 1
        ? `${nomeTipo(ctx, s.tipo_id)} em ${fmt(s.data)}: mesmo dia do evento regional ${nomes}`
        : `${nomeTipo(ctx, s.tipo_id)} em ${fmt(s.data)}: mesmo dia de ${doDia.length} eventos regionais (${nomes})`);
    });
};
