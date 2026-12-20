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
