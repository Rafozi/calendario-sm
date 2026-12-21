import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** Pedidos simultâneos ao remover sugestões (cada sugestão é conferida pela própria versão). */
const LOTE = 8;

/**
 * Remove de verdade sugestões do Gerar que ainda estão pendentes, para o Gerar sugeri-las de novo (regra mudada).
 * Não é o "descartar": o descartado fica gravado e bloqueia a data no ano; aqui a linha sai e a chave fica livre.
 *
 * Só sai a sugestão que continua como a tela a leu: criada pelo Gerar, pendente e na mesma versão (`atualizado_em`).
 * A que outra pessoa acabou de confirmar, descartar, mover ou editar fica como está. Devolve os ids removidos.
 */
export async function removerSugestoesPendentes(
  sugestoes: { id: string; atualizado_em: string }[], cliente: SupabaseClient = supabase,
): Promise<string[]> {
  const removidos: string[] = [];
  for (let i = 0; i < sugestoes.length; i += LOTE) {
    const respostas = await Promise.all(sugestoes.slice(i, i + LOTE).map((s) => {
      if (!s.atualizado_em) throw new Error('removerSugestoesPendentes: sem a versão da sugestão não remove.');
      return cliente.from('registros').delete()
        .eq('id', s.id).eq('origem', 'motor').eq('status', 'pendente').eq('atualizado_em', s.atualizado_em).select('id');
    }));
    for (const { data, error } of respostas) {
      if (error) throw error;
      removidos.push(...(data as { id: string }[]).map((r) => r.id));
    }
  }
  return removidos;
}
