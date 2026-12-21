import type { Conversao } from '../dominio/motor/gerar';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * Campos gravados por uma conversão do Gerar (a Sessão de Escala já registrada no sábado da Transmissão vira a
 * Transmissão da Assistência). A Escala que o Gerar tinha criado passa a ser o registro que ele criaria para a
 * Transmissão do mês: chave do mês, premissa e motivo. A Escala lançada à mão continua manual e sem chave (o "Excluir
 * ano" não a apaga): só mudam o tipo, o título e o status. O espelho em memória é `aplicarConversoes` do motor.
 */
export const camposDaConversao = (c: Conversao) => ({
  tipo_id: c.novoTipoId, titulo: c.titulo, status: c.status,
  ...(c.chaveGeracao ? { chave_geracao: c.chaveGeracao, premissa_id: c.premissaId, descricao: c.motivo } : {}),
});

/**
 * Grava as conversões, antes das sugestões do mesmo Gerar. Só muda o registro que continua como o Gerar o viu (mesmo
 * tipo, mesma data, ainda valendo): se outro editor mexeu nele nesse meio-tempo, fica como está e o próximo Gerar
 * decide de novo. Gerar outra vez não repete nada: o mês já tem a sua Transmissão. Devolve quantos registros mudaram.
 */
export async function aplicarConversoes(conversoes: Conversao[], cliente: SupabaseClient = supabase): Promise<number> {
  let mudados = 0;
  for (const c of conversoes) {
    const { data, error } = await cliente.from('registros').update(camposDaConversao(c))
      .eq('id', c.registroId).eq('tipo_id', c.tipoAnteriorId).eq('data', c.data).in('status', ['pendente', 'confirmado'])
      .select('id');
    if (error) throw error;
    mudados += data.length;
  }
  return mudados;
}
