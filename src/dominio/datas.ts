import type { DataISO } from './tipos';

const pad = (n: number) => String(n).padStart(2, '0');
const DIA_MS = 86_400_000;

export const NOMES_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const DIAS_SEMANA_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function paraISO(ano: number, mes: number, dia: number): DataISO {
  return `${ano}-${pad(mes)}-${pad(dia)}`;
}
export function deISO(d: DataISO) {
  const [ano, mes, dia] = d.split('-').map(Number);
  return { ano, mes, dia };
}
const paraUtc = (d: DataISO) => { const { ano, mes, dia } = deISO(d); return Date.UTC(ano, mes - 1, dia); };
const deUtc = (ms: number): DataISO => {
  const x = new Date(ms);
  return paraISO(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
};

export const somarDias = (d: DataISO, n: number): DataISO => deUtc(paraUtc(d) + n * DIA_MS);
export const diferencaDias = (de: DataISO, ate: DataISO): number =>
  Math.round((paraUtc(ate) - paraUtc(de)) / DIA_MS);
export const diaDaSemana = (d: DataISO): number => new Date(paraUtc(d)).getUTCDay();
export const diasNoMes = (ano: number, mes: number): number =>
  new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/**
 * Dia e mês que se repetem todo ano (data fixa, aniversário). 29/02 cai em 28/02 nos anos não bissextos,
 * em vez de virar uma data que não existe.
 */
export function dataAnual(ano: number, mes: number, dia: number): DataISO {
  return paraISO(ano, mes, Math.min(dia, diasNoMes(ano, mes)));
}

export function somarMeses(d: DataISO, n: number): DataISO {
  const { ano, mes, dia } = deISO(d);
  const total = ano * 12 + (mes - 1) + n;
  const a = Math.floor(total / 12);
  const m = (((total % 12) + 12) % 12) + 1;
  return paraISO(a, m, Math.min(dia, diasNoMes(a, m)));
}

export function hojeBrasil(agora: Date = new Date()): DataISO {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

/** Ano que se costuma planejar: o atual até setembro; a partir de outubro, o seguinte. */
export function anoDePlanejamento(hoje: DataISO = hojeBrasil()): number {
  const { ano, mes } = deISO(hoje);
  return mes >= 10 ? ano + 1 : ano;
}

export function gradeDoMes(ano: number, mes: number): DataISO[][] {
  const primeiro = paraISO(ano, mes, 1);
  const ultimo = paraISO(ano, mes, diasNoMes(ano, mes));
  let inicio = somarDias(primeiro, -((diaDaSemana(primeiro) + 6) % 7));
  const semanas: DataISO[][] = [];
  while (inicio <= ultimo) {
    semanas.push(Array.from({ length: 7 }, (_, i) => somarDias(inicio, i)));
    inicio = somarDias(inicio, 7);
  }
  return semanas;
}

export function formatarDataCurta(d: DataISO): string {
  const { mes, dia } = deISO(d);
  return `${DIAS_SEMANA_CURTOS[diaDaSemana(d)]}, ${pad(dia)}/${pad(mes)}`;
}
