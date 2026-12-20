import { paraISO, somarDias } from '../datas';
import type { DataISO } from '../tipos';

export function pascoa(ano: number): DataISO {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return paraISO(ano, mes, dia);
}

/**
 * Feriados nacionais e pontos facultativos (Carnaval, Corpus Christi). `nome` é o que aparece no calendário;
 * `chave` não muda quando o nome muda, para o registro já gerado ser atualizado em vez de duplicado.
 */
export function feriadosNacionais(ano: number): { data: DataISO; nome: string; chave: string }[] {
  const p = pascoa(ano);
  const fixos: [number, number, string][] = [
    [1, 1, 'Confraternização Universal'], [4, 21, 'Tiradentes'], [5, 1, 'Dia do Trabalho'],
    [9, 7, 'Independência do Brasil'], [10, 12, 'Nossa Senhora Aparecida'], [11, 2, 'Finados'],
    [11, 15, 'Proclamação da República'], [11, 20, 'Dia da Consciência Negra'], [12, 25, 'Natal'],
  ];
  const lista = [
    ...fixos.map(([m, d, nome]) => ({ data: paraISO(ano, m, d), nome, chave: nome })),
    { data: somarDias(p, -48), nome: 'Segunda de Carnaval (ponto facultativo)', chave: 'Carnaval (segunda)' },
    { data: somarDias(p, -47), nome: 'Carnaval (ponto facultativo)', chave: 'Carnaval' },
    { data: somarDias(p, -2), nome: 'Sexta-feira Santa', chave: 'Sexta-feira Santa' },
    { data: somarDias(p, 60), nome: 'Corpus Christi (ponto facultativo)', chave: 'Corpus Christi' },
  ];
  return lista.sort((x, y) => x.data.localeCompare(y.data));
}
