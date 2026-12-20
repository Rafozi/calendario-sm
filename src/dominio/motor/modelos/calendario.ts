import { dataAnual, diaDaSemana, diasNoMes, paraISO } from '../../datas';
import {
  NOMES_DIAS, NOMES_MESES_MIN, alerta, conta, fmt, mesDe, nEsimoDiaSemana, nomeTipo, ocorrencias, ordemNoMes,
} from '../contexto';
import type {
  ParamsDataFixaAnual, ParamsDiaSemana, ParamsProximidadeAlvo, ParamsRecorrenciaMensal, Validador,
} from '../tipos';

const MESES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const listaOu = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ou ${xs[xs.length - 1]}`;

export const recorrenciaMensal: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsRecorrenciaMensal;
  if (pr.apenasReservar) return [];
  const aceitos = new Set([p.tipo_alvo_id, ...(pr.tiposAceitos ?? [])]);
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return (pr.meses ?? MESES).flatMap((mes) => pr.ocorrencias.flatMap((n) => {
    const data = nEsimoDiaSemana(ctx.ano, mes, pr.diaSemana, n);
    if (!data) return [];
    const tem = ctx.registros.some((r) => r.data === data && conta(r) && aceitos.has(r.tipo_id));
    return tem ? [] : [alerta(p, data, [],
      `Falta ${nome} no ${n}º ${NOMES_DIAS[pr.diaSemana]} de ${NOMES_MESES_MIN[mes - 1]} (${fmt(data)})`,
      `Registrar ${nome} em ${fmt(data)}`)];
  }));
};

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
    const origens = ocorrencias(ctx, pr.tipoOrigemId, ctx.ano).filter((r) => r.data >= de && r.data <= ate);
    if (origens.length > 0) {
      return origens.map((o) => alerta(p, `${mes}:${o.id}`, [o.id],
        `A ${nomeOri} de ${fmt(o.data)} está a até ${pr.tolerancia} dias do dia ${pr.dia}: deveria ser ${nomeRes}`,
        `Trocar o tipo para ${nomeRes}`));
    }
    const temResultante = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).some((r) => mesDe(r.data) === mes);
    return temResultante ? [] : [alerta(p, `${mes}`, [], `Falta ${nomeRes} em ${NOMES_MESES_MIN[mes - 1]}`,
      `Criar uma ${nomeRes} extra perto do dia ${pr.dia}`)];
  });
};
