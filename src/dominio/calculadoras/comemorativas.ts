import { diaDaSemana, paraISO, somarDias } from '../datas';
import type { DataISO } from '../tipos';
import { pascoa } from './feriados';

export function enesimoDiaDaSemana(ano: number, mes: number, diaSemana: number, n: number): DataISO {
  const primeiro = paraISO(ano, mes, 1);
  const desloc = (diaSemana - diaDaSemana(primeiro) + 7) % 7;
  return somarDias(primeiro, desloc + (n - 1) * 7);
}

export function datasComemorativas(ano: number): { data: DataISO; nome: string }[] {
  return [
    { data: pascoa(ano), nome: 'Páscoa' },
    { data: enesimoDiaDaSemana(ano, 5, 0, 2), nome: 'Dia das Mães' },
    { data: enesimoDiaDaSemana(ano, 8, 0, 2), nome: 'Dia dos Pais' },
  ];
}
