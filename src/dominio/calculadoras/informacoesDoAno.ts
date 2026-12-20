import type { Aniversario, InformacaoCalculada } from '../tipos';
import { aniversariosDoAno } from './aniversarios';
import { datasComemorativas } from './comemorativas';
import { feriadosNacionais } from './feriados';
import { fasesDaLua } from './luas';

export function informacoesDoAno(ano: number, aniversarios: Aniversario[]): InformacaoCalculada[] {
  const todas: InformacaoCalculada[] = [
    ...fasesDaLua(ano).map((l) => ({
      codigoTipo: 'lua' as const, data: l.data, titulo: l.nome, chave_geracao: `lua:${l.data}`,
    })),
    ...feriadosNacionais(ano).map((f) => ({
      codigoTipo: 'feriado' as const, data: f.data, titulo: f.nome,
      chave_geracao: `feriado:${f.data}:${f.chave}`,
    })),
    ...datasComemorativas(ano).map((c) => ({
      codigoTipo: 'comemorativa' as const, data: c.data, titulo: c.nome,
      chave_geracao: `comemorativa:${c.data}:${c.nome}`,
    })),
    ...aniversariosDoAno(ano, aniversarios),
  ];
  return todas.sort((x, y) => x.data.localeCompare(y.data));
}
