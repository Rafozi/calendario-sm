import { diasNoMes } from './datas';

const NOMES_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro',
  'outubro', 'novembro', 'dezembro'];

/**
 * Confere o dia e o mês de um aniversário. Devolve a mensagem de erro, ou null se estiver certo.
 * 29/02 é aceito (nos anos não bissextos aparece em 28/02).
 */
export function validarAniversario(dia: number, mes: number): string | null {
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) return 'Informe um mês de 1 a 12.';
  if (!Number.isInteger(dia) || dia < 1) return 'Informe o dia.';
  const maximo = diasNoMes(2028, mes); // 2028 é bissexto: fevereiro aceita 29
  if (dia > maximo) return `${NOMES_MESES[mes - 1][0].toUpperCase()}${NOMES_MESES[mes - 1].slice(1)} só vai até o dia ${maximo}.`;
  return null;
}
