import { DIAS_SEMANA_CURTOS, deISO, diaDaSemana } from './datas';
import type { DataISO } from './tipos';

/** Dia da semana por extenso, como o Gerar escreve no motivo ("…em dom, 14/03: domingo, 63 dias da anterior…"). */
const DIAS_POR_EXTENSO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const dois = (n: number) => String(n).padStart(2, '0');
/** Mantém a caixa da primeira letra do texto que estava escrito ("Dom" continua com maiúscula). */
const comACaixaDe = (modelo: string, texto: string) =>
  (modelo[0] !== modelo[0].toLowerCase() ? texto[0].toUpperCase() + texto.slice(1) : texto);

/**
 * A descrição de um registro que mudou de dia: troca as menções à data ANTIGA do próprio registro pela nova, do jeito
 * que estavam escritas:
 * - "dom, 14/03" vira "sáb, 20/03" (com o dia da semana da data nova);
 * - "14/03" solto vira "20/03";
 * - "14/03/2027" vira "20/03/2027" (só quando o ano escrito é o da data antiga);
 * - o dia da semana por extenso logo depois da data ("em dom, 14/03: domingo, …") acompanha.
 * Outras datas citadas ficam como estão ("a 63 dias da anterior, em 10/01"). Sem menção à data antiga, devolve igual.
 * Não acrescenta nada (nenhum "movido de X para Y").
 */
export function descricaoComData<T extends string | null>(descricao: T, dataAntiga: DataISO, dataNova: DataISO): T {
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  if (!descricao || dataAntiga === dataNova || !ISO.test(dataAntiga) || !ISO.test(dataNova)) return descricao;
  const de = deISO(dataAntiga);
  const para = deISO(dataNova);
  const semanaDe = diaDaSemana(dataAntiga);
  const semanaPara = diaDaSemana(dataNova);
  const curtos = DIAS_SEMANA_CURTOS.join('|');
  const extensos = DIAS_POR_EXTENSO.map((d) => `${d}(?:-feira)?`).join('|');
  const padrao = new RegExp(
    // dia da semana antes (opcional): "dom, " ou "domingo, "
    `(?:(?<![\\p{L}\\d])(${curtos}|${extensos}),? )?`
    // a data antiga, sem ser pedaço de outro número ou de outra data
    + `(?<![\\d/])${dois(de.dia)}/${dois(de.mes)}`
    // o ano (opcional): só vale se for o da data antiga; "14/03/2026" de outro ano e "14/03/5" não são a data antiga
    + `(?:/(\\d{4})(?![\\d/])|(?![\\d/]))`
    // dia da semana por extenso logo depois (opcional): ": domingo"
    + `(?:(: )(${extensos})(?![\\p{L}\\d-]))?`,
    'giu',
  );
  const texto = (descricao as string).replace(padrao, (tudo: string, antes?: string, ano?: string, sep?: string, depois?: string) => {
    if (ano !== undefined && Number(ano) !== de.ano) return tudo;
    let saida = '';
    if (antes !== undefined) {
      const virgula = tudo.slice(antes.length, antes.length + 1) === ',' ? ', ' : ' ';
      saida += comACaixaDe(antes, nomeDoDia(antes, semanaPara)) + virgula;
    }
    saida += `${dois(para.dia)}/${dois(para.mes)}${ano !== undefined ? `/${para.ano}` : ''}`;
    if (sep !== undefined && depois !== undefined) {
      // só acompanha quando o que estava escrito era mesmo o dia da semana da data antiga
      const eraODia = depois.toLowerCase().replace('-feira', '') === DIAS_POR_EXTENSO[semanaDe];
      saida += sep + (eraODia ? comACaixaDe(depois, nomeDoDia(depois, semanaPara)) : depois);
    }
    return saida;
  });
  return texto as T;
}

/** O dia da semana novo, no mesmo jeito do que estava escrito: curto ("sáb"), por extenso ("sábado") ou com "-feira". */
function nomeDoDia(escrito: string, semana: number): string {
  const e = escrito.toLowerCase();
  if (DIAS_SEMANA_CURTOS.includes(e)) return DIAS_SEMANA_CURTOS[semana];
  const feira = e.endsWith('-feira') && semana >= 1 && semana <= 5;
  return DIAS_POR_EXTENSO[semana] + (feira ? '-feira' : '');
}
