import { dataAnual } from '../datas';
import type { Aniversario, InformacaoCalculada } from '../tipos';

export function aniversariosDoAno(ano: number, lista: Aniversario[]): InformacaoCalculada[] {
  return lista.map((a) => ({
    codigoTipo: 'aniversario' as const,
    data: dataAnual(ano, a.mes, a.dia),
    titulo: `Aniversário ${a.nome}`,
    chave_geracao: `aniversario:${a.id}:${ano}`,
  })).sort((x, y) => x.data.localeCompare(y.data));
}
