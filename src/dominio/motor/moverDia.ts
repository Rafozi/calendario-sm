import { diferencaDias, paraISO } from '../datas';
import type { DataISO, Registro } from '../tipos';
import { anoDe, diaEvitado } from './contexto';
import { PERTO_DA_VIRADA } from './sugerirDia';
import type { Alerta, ContextoAno, Forca } from './tipos';
import { validar } from './validar';

/**
 * Mudar um registro de dia pelo Calendário (arrastar, ou "Mudar de dia"): o que acontece em cada dia possível.
 *
 * - `origem`: o dia em que o registro já está.
 * - `bloqueado`: não dá para soltar ali (`motivo` diz por quê): outro ano.
 *   Dia evitado (01/01, 25/12, 31/12) e dia em que o mesmo tipo foi descartado NÃO bloqueiam: a regra do dono é que
 *   esses dias não entram na sugestão, mas não impedem o registro feito à mão (e mudar de dia aqui é à mão). Eles só
 *   levam uma nota neutra em `avisos`.
 * - `limpo`: nenhum alerta novo.
 * - `preferencia`: só alertas de preferência novos.
 * - `obrigatorio`: cria pelo menos um alerta obrigatório. Pode soltar (é decisão do editor), mas a confirmação avisa.
 */
export type EstadoDoDia = 'origem' | 'bloqueado' | 'limpo' | 'preferencia' | 'obrigatorio';

export interface ResultadoDoDia {
  data: DataISO;
  estado: EstadoDoDia;
  motivo?: string;
  /** Alertas que a mudança cria (obrigatórios primeiro). Perto da virada, os do ano vizinho levam "(em 2028)". */
  novos: { mensagem: string; forca: Forca }[];
  /** Mensagens dos alertas que a mudança resolve. */
  resolvidos: string[];
  /** Notas neutras (dia evitado, tipo descartado neste dia): não mudam o estado. */
  avisos: string[];
}

export const NOTA_DIA_EVITADO = 'Dia que o app evita sugerir (01/01, 25/12 e 31/12).';
export const NOTA_DESCARTADO = 'Você descartou uma sessão deste tipo neste dia.';

export interface OpcoesMover {
  /** Descartados do ano (tipo e data): o mesmo tipo nunca vai para esses dias. */
  descartadas?: readonly Pick<Registro, 'tipo_id' | 'data'>[];
}

const PESO: Record<Forca, number> = { obrigatoria: 0, preferencia: 1, desejavel: 2 };

/**
 * O resultado de mover `registro` para cada um dos `dias`, simulando a mudança e conferindo o ano com `validar` (e o ano
 * vizinho quando o dia fica perto da virada, como em sugerirDia.ts). Calcula os alertas de antes uma vez só.
 */
export function resultadosDosDias(ctx: ContextoAno, registro: Registro, dias: readonly DataISO[],
  opcoes: OpcoesMover = {}): Map<DataISO, ResultadoDoDia> {
  // o registro pode ainda não estar no contexto (acabou de ser criado): entra nele para a simulação
  const base = ctx.registros.some((r) => r.id === registro.id) ? ctx.registros : [...ctx.registros, registro];
  const ctxBase = { ...ctx, registros: base };
  const descartadas = new Set((opcoes.descartadas ?? []).map((d) => `${d.tipo_id}|${d.data}`));
  const inicio = paraISO(ctx.ano, 1, 1);
  const fim = paraISO(ctx.ano, 12, 31);
  let antes: Alerta[] | null = null;
  const antesVizinho = new Map<number, Alerta[]>();
  const doVizinho = (ano: number) => {
    let a = antesVizinho.get(ano);
    if (!a) { a = validar({ ...ctxBase, ano }); antesVizinho.set(ano, a); }
    return a;
  };

  const saida = new Map<DataISO, ResultadoDoDia>();
  for (const d of dias) {
    const vazio = { data: d, novos: [], resolvidos: [], avisos: [] };
    if (d === registro.data) { saida.set(d, { ...vazio, estado: 'origem' }); continue; }
    if (anoDe(d) !== ctx.ano) { saida.set(d, { ...vazio, estado: 'bloqueado', motivo: 'Só dá para mudar de dia dentro do mesmo ano.' }); continue; }
    const avisos: string[] = [];
    if (diaEvitado(d)) avisos.push(NOTA_DIA_EVITADO);
    if (descartadas.has(`${registro.tipo_id}|${d}`)) avisos.push(NOTA_DESCARTADO);
    antes ??= validar(ctxBase);
    const registros = base.map((r) => (r.id === registro.id ? { ...r, data: d } : r));
    const novos: ResultadoDoDia['novos'] = [];
    const resolvidos: string[] = [];
    const comparar = (a: Alerta[], depois: Alerta[], sufixo: string) => {
      const ca = new Set(a.map((x) => x.chave));
      const cd = new Set(depois.map((x) => x.chave));
      for (const x of depois) if (!ca.has(x.chave)) novos.push({ mensagem: x.mensagem + sufixo, forca: x.forca });
      for (const x of a) if (!cd.has(x.chave)) resolvidos.push(x.mensagem + sufixo);
    };
    comparar(antes, validar({ ...ctxBase, registros }), '');
    const vizinho = diferencaDias(inicio, d) < PERTO_DA_VIRADA || diferencaDias(inicio, registro.data) < PERTO_DA_VIRADA ? ctx.ano - 1
      : diferencaDias(d, fim) < PERTO_DA_VIRADA || diferencaDias(registro.data, fim) < PERTO_DA_VIRADA ? ctx.ano + 1 : null;
    if (vizinho !== null) comparar(doVizinho(vizinho), validar({ ...ctxBase, ano: vizinho, registros }), ` (em ${vizinho})`);
    novos.sort((a, b) => PESO[a.forca] - PESO[b.forca]);
    const estado: EstadoDoDia = novos.some((a) => a.forca === 'obrigatoria') ? 'obrigatorio' : novos.length ? 'preferencia' : 'limpo';
    saida.set(d, { data: d, estado, novos, resolvidos, avisos });
  }
  return saida;
}

/** O resultado de um dia só (o seletor "Mudar de dia"). */
export function resultadoDoDia(ctx: ContextoAno, registro: Registro, dia: DataISO, opcoes: OpcoesMover = {}): ResultadoDoDia {
  return resultadosDosDias(ctx, registro, [dia], opcoes).get(dia)!;
}
