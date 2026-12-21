import type { SupabaseClient } from '@supabase/supabase-js';
import { premissaUsaTipo, type RascunhoPremissa } from '../dominio/motor/formulario';
import type { Premissa } from '../dominio/motor/tipos';
import { paraLinhaPremissa } from './linhaPremissa';
import { supabase } from './supabase';

/** A premissa como o banco devolve: com a versão (`atualizado_em`), quando o banco já tem a coluna. */
export type PremissaLida = Premissa & { atualizado_em?: string };

export class ConflitoPremissa extends Error {
  constructor() { super('Esta premissa foi alterada por outra pessoa.'); }
}
/** A premissa não existe mais: outra pessoa excluiu enquanto esta tela estava aberta. */
export class PremissaInexistente extends Error {
  constructor() { super('Esta premissa foi excluída por outra pessoa.'); }
}
/** No lugar da versão: grava por cima do que outra pessoa salvou (escolha explícita de quem está editando). */
export const SOBRESCREVER = Symbol('sobrescrever');
/**
 * No lugar da versão quando o banco ainda não tem a coluna `atualizado_em` (o app é publicado antes da migração
 * 20261221000022): grava só pelo id, como o app fazia antes. Só `versaoDaPremissa` devolve este valor.
 */
export const BANCO_SEM_VERSAO = Symbol('banco sem versão');
export type VersaoPremissa = string | typeof SOBRESCREVER | typeof BANCO_SEM_VERSAO;

/**
 * A versão de uma premissa LIDA DO SERVIDOR. Sem a coluna no banco (a linha veio sem o campo), devolve
 * `BANCO_SEM_VERSAO`; com a coluna, a versão lida. Uma premissa que não veio do servidor não deve passar por aqui.
 */
export function versaoDaPremissa(p: PremissaLida): string | typeof BANCO_SEM_VERSAO {
  return typeof p.atualizado_em === 'string' && p.atualizado_em ? p.atualizado_em : BANCO_SEM_VERSAO;
}

export async function listarPremissas(): Promise<PremissaLida[]> {
  const { data, error } = await supabase.from('premissas').select('*').order('ordem');
  if (error) throw error;
  return data as PremissaLida[];
}

function exigirVersao(versao: VersaoPremissa, quem: string): void {
  if (versao === SOBRESCREVER || versao === BANCO_SEM_VERSAO) return;
  if (typeof versao !== 'string' || !versao) throw new Error(`${quem}: sem a versão da premissa não grava.`);
}

/** Nenhuma linha mudou: outra pessoa salvou antes (a versão é outra) ou excluiu a premissa. */
async function recusa(id: string, cliente: SupabaseClient): Promise<Error> {
  const { data, error } = await cliente.from('premissas').select('id').eq('id', id).maybeSingle();
  if (error) return error as unknown as Error;
  return data ? new ConflitoPremissa() : new PremissaInexistente();
}

/**
 * Altera a premissa só se ela ainda está na versão que a tela leu (`atualizado_em`), como `atualizarRegistro`.
 * Sem versão não grava. Lança `ConflitoPremissa` se outra pessoa salvou antes e `PremissaInexistente` se excluiu.
 */
async function alterar(
  id: string, linha: Record<string, unknown>, versao: VersaoPremissa, quem: string, cliente: SupabaseClient,
): Promise<void> {
  exigirVersao(versao, quem);
  let q = cliente.from('premissas').update(linha).eq('id', id);
  if (typeof versao === 'string') q = q.eq('atualizado_em', versao);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (data.length > 0) return;
  throw typeof versao === 'string' ? await recusa(id, cliente) : new PremissaInexistente();
}

export async function definirAtiva(id: string, ativa: boolean, versao: VersaoPremissa, cliente: SupabaseClient = supabase): Promise<void> {
  await alterar(id, { ativa }, versao, 'definirAtiva', cliente);
}

export async function criarPremissa(r: RascunhoPremissa, ordem: number): Promise<PremissaLida> {
  const { data, error } = await supabase.from('premissas').insert(paraLinhaPremissa(r, ordem)).select('*').single();
  if (error) throw error;
  return data as PremissaLida;
}

export async function atualizarPremissa(
  id: string, r: RascunhoPremissa, ordem: number, versao: VersaoPremissa, cliente: SupabaseClient = supabase,
): Promise<void> {
  await alterar(id, paraLinhaPremissa(r, ordem), versao, 'atualizarPremissa', cliente);
}

/** Exclui só a versão que a tela leu. Já excluída por outra pessoa: nada a fazer, não é erro. */
export async function excluirPremissa(id: string, versao: VersaoPremissa, cliente: SupabaseClient = supabase): Promise<void> {
  exigirVersao(versao, 'excluirPremissa');
  let q = cliente.from('premissas').delete().eq('id', id);
  if (typeof versao === 'string') q = q.eq('atualizado_em', versao);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (data.length > 0 || typeof versao !== 'string') return;
  const motivo = await recusa(id, cliente);
  if (!(motivo instanceof PremissaInexistente)) throw motivo;
}

/**
 * Premissas que dependem do tipo (como tipo-alvo ou dentro dos parâmetros). Usar antes de excluir um tipo:
 * apagar o tipo apagaria as premissas dele em silêncio e deixaria as outras apontando para nada.
 */
export async function premissasQueUsamTipo(tipoId: string): Promise<Premissa[]> {
  return (await listarPremissas()).filter((p) => premissaUsaTipo(p, tipoId));
}
