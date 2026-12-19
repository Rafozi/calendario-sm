import { paraISO, somarMeses } from './datas';
import type { DataISO, Nivel } from './tipos';

export function limiteVisivel(nivel: Nivel, hoje: DataISO): DataISO | null {
  if (nivel.tipo === 'edicao' || nivel.horizonte_meses === null) return null;
  return somarMeses(hoje, nivel.horizonte_meses);
}

export const mesBloqueado = (ano: number, mes: number, limite: DataISO | null) =>
  limite !== null && paraISO(ano, mes, 1) > limite;

export const disponivelEm = (ano: number, mes: number, horizonte: number): DataISO =>
  somarMeses(paraISO(ano, mes, 1), -horizonte);
