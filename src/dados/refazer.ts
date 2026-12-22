import type { SupabaseClient } from '@supabase/supabase-js';
import { anoDaChave } from '../dominio/chaves';
import type { DataDescartada } from '../dominio/impacto';
import type { DataISO } from '../dominio/tipos';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';

/** Pedidos simultâneos ao remover sugestões (cada sugestão é conferida pela própria versão). */
const LOTE = 8;

/**
 * A remoção parou no meio (rede, servidor): `removidos` são os ids que já tinham saído quando parou. Um pedido que
 * falhou pode ter chegado ao banco mesmo assim, então a lista é "pelo menos estes".
 */
export class RefazerInterrompido extends Error {
  removidos: string[];
  causa: unknown;
  constructor(removidos: string[], causa: unknown) {
    super('A remoção das sugestões parou no meio.');
    this.removidos = removidos;
    this.causa = causa;
  }
}

/**
 * Remove de verdade sugestões do Gerar que ainda estão pendentes, para o Gerar sugeri-las de novo (regra mudada).
 * Não é o "descartar": o descartado fica gravado e bloqueia a data no ano; aqui a linha sai e a chave fica livre.
 *
 * Só sai a sugestão que continua como a tela a leu: criada pelo Gerar, pendente e na mesma versão (`atualizado_em`).
 * A que outra pessoa acabou de confirmar, descartar, mover ou editar fica como está. Devolve os ids removidos.
 * Se um pedido falha, lança `RefazerInterrompido` com o que já tinha saído.
 */
export async function removerSugestoesPendentes(
  sugestoes: { id: string; atualizado_em: string }[], cliente: SupabaseClient = supabase,
): Promise<string[]> {
  if (sugestoes.some((s) => !s.atualizado_em)) throw new Error('removerSugestoesPendentes: sem a versão da sugestão não remove.');
  const removidos: string[] = [];
  for (let i = 0; i < sugestoes.length; i += LOTE) {
    const respostas = await Promise.allSettled(sugestoes.slice(i, i + LOTE).map((s) => cliente.from('registros').delete()
      .eq('id', s.id).eq('origem', 'motor').eq('status', 'pendente').eq('atualizado_em', s.atualizado_em).select('id')));
    let falha: unknown = null;
    for (const r of respostas) {
      if (r.status === 'rejected') { falha ??= r.reason; continue; }
      if (r.value.error) { falha ??= r.value.error; continue; }
      removidos.push(...(r.value.data as { id: string }[]).map((x) => x.id));
    }
    if (falha) throw new RefazerInterrompido(removidos, falha);
  }
  return removidos;
}

/**
 * As datas em que uma sugestão do Gerar deste ano está descartada, por tipo. Pelo ano da chave, como
 * `listarChavesGeracao`. O Gerar não sugere de novo o mesmo tipo nesses dias (descartar é definitivo no ano):
 * a chave descartada o motor já respeita; isto cobre a mesma data voltando com outro número de chave, o que
 * acontecia depois de um Refazer (auditoria 8).
 */
export async function listarDescartadasDoAno(ano: number, cliente: SupabaseClient = supabase): Promise<DataDescartada[]> {
  const linhas = await todasAsPaginas<{ tipo_id: string; data: DataISO; chave_geracao: string }>((i, f) => cliente.from('registros')
    .select('tipo_id, data, chave_geracao').eq('status', 'descartado').eq('origem', 'motor')
    .like('chave_geracao', `%:${ano}%`).order('id').range(i, f));
  return linhas.filter((r) => anoDaChave(r.chave_geracao) === ano).map((r) => ({ tipo_id: r.tipo_id, data: r.data }));
}
