import type { DataISO, InformacaoCalculada, Registro, Status, TipoRegistro } from '../dominio/tipos';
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
  // informações têm status nulo; `neq` sozinho as excluiria
  const { data, error } = await supabase.from('registros').select(COLUNAS)
    .gte('data', de).lte('data', ate).or('status.is.null,status.neq.descartado').order('data');
  if (error) throw error;
  return data.map(normalizar);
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

export async function gravarInformacoes(infos: InformacaoCalculada[], tipos: TipoRegistro[]): Promise<number> {
  const { data, error } = await supabase.from('registros')
    .upsert(paraLinhasInformacao(infos, tipos), { onConflict: 'chave_geracao', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;
  return data.length;
}
