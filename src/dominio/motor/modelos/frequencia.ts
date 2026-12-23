import { diaDaSemana, diasNoMes, paraISO, somarDias } from '../../datas';
import type { DataISO } from '../../tipos';
import {
  NOMES_MESES_MIN, alerta, fmt, mesDe, nomeTipo, ocorrencias, ordemNoMes, sabadoDoFimDeSemana, sessoesNoDia,
} from '../contexto';
import type { ContextoAno, ParamsCondicaoLivre, ParamsFrequenciaMinima, ParamsProximidadeAlvo, Validador } from '../tipos';

export const condicaoLivre: Validador = (p, ctx) => {
  const { exige } = p.parametros as unknown as ParamsCondicaoLivre;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  const origens = new Set(ctx.premissas.filter((x) => x.ativa && x.modelo === 'proximidade_alvo' && x.tipo_alvo_id === p.tipo_alvo_id)
    .map((x) => (x.parametros as unknown as ParamsProximidadeAlvo)?.tipoOrigemId));
  return ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).flatMap((r) => {
    let dias: DataISO[];
    let mensagem: string;
    if (exige === 'proprio_dia') {
      dias = [r.data]; mensagem = `${nome} em ${fmt(r.data)}: o dia tem outra sessão`;
    } else if (exige === 'dia_anterior') {
      const antes = somarDias(r.data, -1);
      dias = [antes]; mensagem = `${nome} em ${fmt(r.data)}: o dia anterior (${fmt(antes)}) não está livre`;
    } else {
      const sab = sabadoDoFimDeSemana(r.data); const dom = somarDias(sab, 1);
      dias = [sab, dom]; mensagem = `${nome} em ${fmt(r.data)}: o fim de semana ${fmt(sab)}–${fmt(dom)} não está livre`;
    }
    // a Transmissão ainda a confirmar divide o dia com a Escala de que ela deriva: as duas viram uma ao confirmar
    const ocupando = dias.flatMap((d) => sessoesNoDia(ctx, d, r.id))
      .filter((o) => !(exige === 'proprio_dia' && r.status === 'pendente' && origens.has(o.tipo_id)));
    return ocupando.length === 0 ? [] : [alerta(p, r.id, [r.id, ...ocupando.map((o) => o.id)], mensagem)];
  });
};

const ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function periodos(ano: number, periodo: ParamsFrequenciaMinima['periodo']): { nome: string; meses: number[] }[] {
  if (periodo === 'mes') return NOMES_MESES_MIN.map((nome, i) => ({ nome, meses: [i + 1] }));
  if (periodo === 'bimestre') return [1, 3, 5, 7, 9, 11].map((m) => ({ nome: `${ABREV[m - 1]}–${ABREV[m]}`, meses: [m, m + 1] }));
  if (periodo === 'semestre') return [
    { nome: '1º semestre', meses: [1, 2, 3, 4, 5, 6] }, { nome: '2º semestre', meses: [7, 8, 9, 10, 11, 12] }];
  return [{ nome: String(ano), meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }];
}

function sabadosDoMes(ano: number, mes: number): DataISO[] {
  const out: DataISO[] = [];
  for (let dia = 1; dia <= diasNoMes(ano, mes); dia++) {
    const d = paraISO(ano, mes, dia);
    if (diaDaSemana(d) === 6) out.push(d);
  }
  return out;
}

const livre = (ctx: ContextoAno, d: DataISO) => sessoesNoDia(ctx, d).length === 0;

export const frequenciaMinima: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsFrequenciaMinima;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return periodos(ctx.ano, pr.periodo).flatMap(({ nome: periodo, meses }) => {
    const noPeriodo = (d: DataISO) => d.startsWith(`${ctx.ano}-`) && meses.includes(mesDe(d));
    if (pr.excetoSe) {
      const { tipoId, naoNoSabado = [] } = pr.excetoSe;
      const excecao = ocorrencias(ctx, tipoId, ctx.ano).some((r) => noPeriodo(r.data)
        && !(diaDaSemana(r.data) === 6 && naoNoSabado.includes(ordemNoMes(r.data))));
      if (excecao) return [];
    }
    if (pr.alvo === 'fim_de_semana_livre') {
      const n = meses.flatMap((m) => sabadosDoMes(ctx.ano, m))
        .filter((sab) => livre(ctx, sab) && livre(ctx, somarDias(sab, 1))).length;
      if (n >= pr.quantidade) return [];
      return [alerta(p, periodo, [], pr.quantidade === 1
        ? `Nenhum fim de semana livre em ${periodo}`
        : `${periodo}: ${n} fins de semana livres (mínimo ${pr.quantidade})`)];
    }
    const n = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).filter((r) => noPeriodo(r.data)).length;
    return n >= pr.quantidade ? [] : [alerta(p, periodo, [], `${periodo}: ${n} ${nome} (mínimo ${pr.quantidade})`)];
  });
};
