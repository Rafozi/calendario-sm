import type { DataISO } from '../tipos';

export interface LinhaInformacao { chave_geracao: string; data: DataISO; titulo: string }
export interface InformacaoGravada extends LinhaInformacao { id: string }

/**
 * Informações já gravadas cujo cadastro mudou depois (aniversário com outra data, feriado com outro nome):
 * mesma chave de geração, mas data ou título diferentes. Devolve o que atualizar em cada uma.
 */
export function informacoesParaAtualizar(gravadas: InformacaoGravada[], novas: LinhaInformacao[]) {
  const porChave = new Map(novas.map((n) => [n.chave_geracao, n]));
  return gravadas.flatMap((g) => {
    const n = porChave.get(g.chave_geracao);
    if (!n || (n.data === g.data && n.titulo === g.titulo)) return [];
    return [{ id: g.id, data: n.data, titulo: n.titulo }];
  });
}

/**
 * Aniversários já gravados para o ano cuja pessoa saiu do cadastro: a chave `aniversario:<id>:<ano>` não está
 * entre as geradas agora. Devolve os ids a apagar. Só olha aniversários do ano informado.
 */
export function aniversariosOrfaos(gravados: { id: string; chave_geracao: string }[], chavesNovas: string[], ano: number): string[] {
  const novas = new Set(chavesNovas);
  return gravados
    .filter((g) => g.chave_geracao.startsWith('aniversario:') && g.chave_geracao.endsWith(`:${ano}`) && !novas.has(g.chave_geracao))
    .map((g) => g.id);
}
