import { diasNoMes, paraISO } from '../datas';
import type { Aniversario, InformacaoCalculada } from '../tipos';

export function aniversariosDoAno(ano: number, lista: Aniversario[]): InformacaoCalculada[] {
  return lista.map((a) => ({
    codigoTipo: 'aniversario' as const,
    data: paraISO(ano, a.mes, Math.min(a.dia, diasNoMes(ano, a.mes))),
    titulo: `Aniversário ${a.nome}`,
    chave_geracao: `aniversario:${a.id}:${ano}`,
  })).sort((x, y) => x.data.localeCompare(y.data));
}
