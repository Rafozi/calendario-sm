import { dataAnual, diaDaSemana, diasNoMes, paraISO } from '../../datas';
import {
  NOMES_DIAS, NOMES_MESES_MIN, alerta, conta, diaEvitado, fmt, mesDe, nEsimoDiaSemana, nomeTipo, ocorrencias, ordemNoMes,
} from '../contexto';
import { datasSuspensiveis } from './dia';
import { periodos } from './frequencia';
import type {
  Alerta, ContextoAno, ParamsFrequenciaMinima, Premissa,
  ParamsDataFixaAnual, ParamsDiaSemana, ParamsProximidadeAlvo, ParamsRecorrenciaMensal, Validador,
} from '../tipos';

const MESES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const listaOu = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ou ${xs[xs.length - 1]}`;

export const recorrenciaMensal: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsRecorrenciaMensal;
  if (pr.apenasReservar) return reservasSobrando(p, ctx);
  const aceitos = new Set([p.tipo_alvo_id, ...(pr.tiposAceitos ?? [])]);
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  // Escala suspensa por estar perto da Escala Anual não falta
  const suspensivel = datasSuspensiveis(ctx, p.tipo_alvo_id);
  return (pr.meses ?? MESES).flatMap((mes) => pr.ocorrencias.flatMap((n) => {
    const data = nEsimoDiaSemana(ctx.ano, mes, pr.diaSemana, n);
    // em dia evitado (1º sábado em 01/01) o Gerar não cria a sessão, e por isso ela também não "falta"; quem quiser
    // lança à mão (decisão do dono, auditoria 8)
    if (!data || diaEvitado(data)) return [];
    const tem = ctx.registros.some((r) => r.data === data && conta(r) && aceitos.has(r.tipo_id));
    return tem || suspensivel(data) ? [] : [alerta(p, data, [],
      `Falta ${nome} no ${n}º ${NOMES_DIAS[pr.diaSemana]} de ${NOMES_MESES_MIN[mes - 1]} (${fmt(data)})`,
      `Registrar ${nome} em ${fmt(data)}`)];
  }));
};

/**
 * Reservas (ex.: Casal no 5º sábado) com "Frequência mínima" de 1 por período:
 * - uma 2ª confirmada no mesmo período é obrigatória (uma por semestre de verdade), com o botão de suspender;
 * - quando uma do período já está confirmada, as reservas pendentes sobram (preferência, com o botão de suspender).
 */
function reservasSobrando(p: Premissa, ctx: ContextoAno): Alerta[] {
  const freq = ctx.premissas.find((x) => x.ativa && x.modelo === 'frequencia_minima' && x.tipo_alvo_id === p.tipo_alvo_id
    && (x.parametros as unknown as ParamsFrequenciaMinima).quantidade === 1);
  if (!freq) return [];
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return periodos(ctx.ano, (freq.parametros as unknown as ParamsFrequenciaMinima).periodo).flatMap(({ nome: periodo, meses }) => {
    const doPeriodo = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).filter((r) => meses.includes(mesDe(r.data)));
    const confirmadas = doPeriodo.filter((r) => r.status === 'confirmado').sort((a, b) => a.data.localeCompare(b.data));
    const confirmada = confirmadas[0];
    if (!confirmada) return [];
    const motivo = `já há ${nome} confirmada no ${periodo} (${fmt(confirmada.data)})`;
    const repetidas = confirmadas.slice(1).map((r) => ({
      ...alerta(p, `repetida:${r.id}`, [r.id, confirmada.id],
        `Duas ${nome} confirmadas no ${periodo} (${fmt(confirmada.data)} e ${fmt(r.data)}): só pode haver uma.`,
        `Suspender a ${nome} de ${fmt(r.data)}`),
      forca: 'obrigatoria' as const, acao: { tipo: 'suspender' as const, registroId: r.id, motivo },
    }));
    const sobrando = doPeriodo.filter((r) => r.status === 'pendente').map((r) => ({
      ...alerta(p, `sobra:${r.id}`, [r.id, confirmada.id],
        `Já há ${nome} confirmada no ${periodo} (${fmt(confirmada.data)}): a reserva de ${fmt(r.data)} pode ser descartada.`,
        `Descartar a reserva de ${fmt(r.data)}`),
      forca: 'preferencia' as const, acao: { tipo: 'suspender' as const, registroId: r.id, motivo },
    }));
    return [...repetidas, ...sobrando];
  });
}

export const dataFixaAnual: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsDataFixaAnual;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return pr.datas.flatMap(({ dia, mes, nome: n }) => {
    const data = dataAnual(ctx.ano, mes, dia);
    const tem = ctx.registros.some((r) => r.data === data && conta(r) && r.tipo_id === p.tipo_alvo_id);
    return tem ? [] : [alerta(p, data, [], `Falta ${nome} "${n}" em ${fmt(data)}`, `Registrar ${nome} em ${fmt(data)}`)];
  });
};

export const diaSemana: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsDiaSemana;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  const dias = listaOu(pr.dias.map((d) => NOMES_DIAS[d]));
  const descricao = pr.ocorrencias ? `${listaOu(pr.ocorrencias.map((n) => `${n}º`))} ${dias}` : dias;
  return ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).flatMap((r) => {
    const ok = pr.dias.includes(diaDaSemana(r.data)) && (!pr.ocorrencias || pr.ocorrencias.includes(ordemNoMes(r.data)));
    return ok ? [] : [alerta(p, r.id, [r.id], `${nome} em ${fmt(r.data)}: deveria ser em ${descricao}`)];
  });
};

export const proximidadeAlvo: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsProximidadeAlvo;
  const nomeRes = nomeTipo(ctx, p.tipo_alvo_id);
  const nomeOri = nomeTipo(ctx, pr.tipoOrigemId);
  return pr.meses.flatMap((mes) => {
    const de = paraISO(ctx.ano, mes, Math.max(1, pr.dia - pr.tolerancia));
    const ate = paraISO(ctx.ano, mes, Math.min(diasNoMes(ctx.ano, mes), pr.dia + pr.tolerancia));
    // o mês já tem a sua (em qualquer dia): a de origem perto do dia fica como está. É a mesma conta do Gerar, que não
    // cria uma segunda no mês; sem isso, a Sessão de Escala do 3º sábado ganhava "deveria ser Transmissão" mesmo com a
    // Transmissão lançada à mão em outro dia (auditoria 6, B2)
    const temResultante = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).some((r) => mesDe(r.data) === mes);
    if (temResultante) return [];
    const origens = ocorrencias(ctx, pr.tipoOrigemId, ctx.ano).filter((r) => r.data >= de && r.data <= ate);
    if (origens.length > 0) {
      return origens.map((o) => alerta(p, `${mes}:${o.id}`, [o.id],
        `A ${nomeOri} de ${fmt(o.data)} está a até ${pr.tolerancia} dias do dia ${pr.dia}: deveria ser ${nomeRes}`,
        `Trocar o tipo para ${nomeRes}`));
    }
    return [alerta(p, `${mes}`, [], `Falta ${nomeRes} em ${NOMES_MESES_MIN[mes - 1]}`,
      `Criar uma ${nomeRes} extra perto do dia ${pr.dia}`)];
  });
};
