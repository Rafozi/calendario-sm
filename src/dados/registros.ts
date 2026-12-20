import type { DataISO, InformacaoCalculada, Registro, Status, TipoRegistro } from '../dominio/tipos';
import { aniversariosOrfaos, informacoesParaAtualizar, type InformacaoGravada } from '../dominio/calculadoras/atualizacoes';
import { anoDaChave } from '../dominio/chaves';
import { todasAsPaginas } from './paginas';
import { supabase } from './supabase';

export const COLUNAS = 'id, tipo_id, data, hora, titulo, descricao, status, origem, chave_geracao, atualizado_em';

export type DadosRegistro = {
  tipo_id: string; data: DataISO; hora: string | null;
  titulo: string; descricao: string | null; status: Status | null;
};
export class ConflitoEdicao extends Error {
  constructor() { super('Este registro foi alterado por outra pessoa.'); }
}

export const normalizar = (r: Registro): Registro => ({ ...r, hora: r.hora ? r.hora.slice(0, 5) : null });

export async function listarRegistros(de: DataISO, ate: DataISO): Promise<Registro[]> {
  // informações têm status nulo; `neq` sozinho as excluiria. Paginado: a API corta em 1000 linhas.
  const linhas = await todasAsPaginas<Registro>((i, f) => supabase.from('registros').select(COLUNAS)
    .gte('data', de).lte('data', ate).or('status.is.null,status.neq.descartado').order('data').order('id').range(i, f));
  return linhas.map(normalizar);
}

export async function buscarRegistro(id: string): Promise<Registro> {
  const { data, error } = await supabase.from('registros').select(COLUNAS).eq('id', id).single();
  if (error) throw error;
  return normalizar(data);
}

export async function criarRegistro(d: DadosRegistro): Promise<Registro> {
  const { data, error } = await supabase.from('registros').insert({ ...d, origem: 'manual' }).select(COLUNAS).single();
  if (error) throw error;
  return normalizar(data);
}

export async function atualizarRegistro(id: string, d: DadosRegistro, atualizadoEmAnterior: string | null): Promise<Registro> {
  let q = supabase.from('registros').update(d).eq('id', id);
  if (atualizadoEmAnterior) q = q.eq('atualizado_em', atualizadoEmAnterior);
  const { data, error } = await q.select(COLUNAS);
  if (error) throw error;
  if (data.length === 0) throw new ConflitoEdicao();
  return normalizar(data[0]);
}

export async function excluirRegistro(id: string): Promise<void> {
  const { error } = await supabase.from('registros').delete().eq('id', id);
  if (error) throw error;
}

export function paraLinhasInformacao(infos: InformacaoCalculada[], tipos: TipoRegistro[]) {
  return infos.map((i) => {
    const tipo = tipos.find((t) => t.codigo === i.codigoTipo);
    if (!tipo) throw new Error(`Tipo de informação não cadastrado: ${i.codigoTipo}`);
    return { tipo_id: tipo.id, data: i.data, titulo: i.titulo, origem: 'calculado' as const, chave_geracao: i.chave_geracao };
  });
}

/**
 * Grava as informações do ano (luas, feriados, comemorativas, aniversários). As novas são criadas; as que já
 * existem e mudaram no cadastro (aniversário com outra data, feriado com outro nome) têm data e título atualizados.
 * Aniversários de quem saiu do cadastro são apagados do ano gerado.
 * Só mexe em registros calculados; status e registros manuais não mudam. Devolve quantas foram criadas.
 */
export async function gravarInformacoes(infos: InformacaoCalculada[], tipos: TipoRegistro[]): Promise<number> {
  const linhas = paraLinhasInformacao(infos, tipos);
  const { data, error } = await supabase.from('registros')
    .upsert(linhas, { onConflict: 'chave_geracao', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;

  const chaves = linhas.map((l) => l.chave_geracao);
  const gravadas: InformacaoGravada[] = [];
  for (let i = 0; i < chaves.length; i += LOTE_CHAVES) {
    const { data: g, error: e } = await supabase.from('registros').select('id, chave_geracao, data, titulo')
      .eq('origem', 'calculado').in('chave_geracao', chaves.slice(i, i + LOTE_CHAVES));
    if (e) throw e;
    gravadas.push(...(g as InformacaoGravada[]));
  }
  for (const m of informacoesParaAtualizar(gravadas, linhas)) {
    const { error: e } = await supabase.from('registros').update({ data: m.data, titulo: m.titulo })
      .eq('id', m.id).eq('origem', 'calculado');
    if (e) throw e;
  }

  const ano = linhas.length ? anoDaChave(linhas[0].chave_geracao) : null;
  if (ano !== null) {
    const { data: anivs, error: e } = await supabase.from('registros').select('id, chave_geracao')
      .eq('origem', 'calculado').like('chave_geracao', `aniversario:%:${ano}`);
    if (e) throw e;
    const orfaos = aniversariosOrfaos(anivs as { id: string; chave_geracao: string }[], chaves, ano);
    for (let i = 0; i < orfaos.length; i += LOTE_CHAVES) {
      const { error: e2 } = await supabase.from('registros').delete()
        .eq('origem', 'calculado').in('id', orfaos.slice(i, i + LOTE_CHAVES));
      if (e2) throw e2;
    }
  }
  return data.length;
}

/** Chaves por consulta `in(...)`: mantém a URL curta. */
const LOTE_CHAVES = 150;
