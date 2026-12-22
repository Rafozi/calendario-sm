import { deISO, diaDaSemana, diasNoMes, paraISO, somarDias } from '../datas';
import type { DataISO, Registro } from '../tipos';
import type { Alerta, ContextoAno, Premissa } from './tipos';

export const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const NOMES_MESES_MIN = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Evento que conta para as premissas: pendente ou confirmado. */
export const conta = (r: Registro): boolean => r.status === 'pendente' || r.status === 'confirmado';

export const anoDe = (d: DataISO): number => deISO(d).ano;
export const mesDe = (d: DataISO): number => deISO(d).mes;

const porData = (a: Registro, b: Registro) =>
  a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? '') || a.id.localeCompare(b.id);

export function ocorrencias(ctx: ContextoAno, tipoId: string | null, ano?: number): Registro[] {
  return ctx.registros
    .filter((r) => r.tipo_id === tipoId && conta(r) && (ano === undefined || anoDe(r.data) === ano))
    .sort(porData);
}

export function sessoesNoDia(ctx: ContextoAno, data: DataISO, ignorarId?: string): Registro[] {
  const sessao = new Set(ctx.tipos.filter((t) => t.e_sessao).map((t) => t.id));
  return ctx.registros.filter((r) => r.data === data && r.id !== ignorarId && conta(r) && sessao.has(r.tipo_id));
}

export const diaLivre = (ctx: ContextoAno, data: DataISO, ignorarId?: string): boolean =>
  sessoesNoDia(ctx, data, ignorarId).length === 0;

export function nEsimoDiaSemana(ano: number, mes: number, diaSemana: number, n: number): DataISO | null {
  const primeiro = paraISO(ano, mes, 1);
  const desloc = (diaSemana - diaDaSemana(primeiro) + 7) % 7;
  const dia = 1 + desloc + (n - 1) * 7;
  return dia <= diasNoMes(ano, mes) ? paraISO(ano, mes, dia) : null;
}

/**
 * Dias evitados (MM-DD): 1º de janeiro, 25 e 31 de dezembro. O Gerar não cria sessão nenhuma nesses dias, de tipo
 * nenhum, a não ser a Escala Anual, que tem data fixa (decisão do dono, auditorias 7 e 8). Registro lançado à mão
 * nesses dias continua valendo e não ganha alerta por isso.
 */
export const DIAS_EVITADOS: ReadonlySet<string> = new Set(['01-01', '12-25', '12-31']);
export const diaEvitado = (d: DataISO): boolean => DIAS_EVITADOS.has(d.slice(5));

export const ordemNoMes = (d: DataISO): number => Math.ceil(deISO(d).dia / 7);

/** Sábado do fim de semana: o próprio sábado, o dia anterior ao domingo, ou o próximo sábado nos outros dias. */
export function sabadoDoFimDeSemana(d: DataISO): DataISO {
  const ds = diaDaSemana(d);
  if (ds === 6) return d;
  if (ds === 0) return somarDias(d, -1);
  return somarDias(d, 6 - ds);
}

export function fmt(d: DataISO): string {
  const { dia, mes } = deISO(d);
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

export const nomeTipo = (ctx: ContextoAno, tipoId: string | null): string =>
  ctx.tipos.find((t) => t.id === tipoId)?.nome ?? 'tipo removido';

export function alerta(p: Premissa, detalhe: string, registrosIds: string[],
  mensagem: string, correcaoSugerida?: string): Alerta {
  return {
    chave: `${p.id}:${detalhe}`, forca: p.forca, premissaId: p.id, registrosIds, mensagem,
    ...(correcaoSugerida ? { correcaoSugerida } : {}),
  };
}
