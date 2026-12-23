import type { Aniversario, DataISO, InformacaoCalculada, Registro, Status, TipoRegistro } from '../dominio/tipos';
import { aniversariosDoAno } from '../dominio/calculadoras/aniversarios';
import { aniversariosOrfaos, informacoesParaAtualizar, type InformacaoGravada } from '../dominio/calculadoras/atualizacoes';
import { anoDaChave } from '../dominio/chaves';
import { descricaoComData } from '../dominio/descricaoComData';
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
/** O registro não existe: o id é inválido, ou ele foi excluído (por outra pessoa, se a tela já o tinha aberto). */
export class RegistroInexistente extends Error {
  constructor() { super('Registro não encontrado.'); }
}
/** Passado no lugar da versão em `atualizarRegistro`: grava por cima do que outra pessoa salvou (escolha explícita). */
export const SOBRESCREVER = Symbol('sobrescrever');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const normalizar = (r: Registro): Registro => ({ ...r, hora: r.hora ? r.hora.slice(0, 5) : null });

export async function listarRegistros(de: DataISO, ate: DataISO): Promise<Registro[]> {
  // informações têm status nulo; `neq` sozinho as excluiria. Paginado: a API corta em 1000 linhas.
  const linhas = await todasAsPaginas<Registro>((i, f) => supabase.from('registros').select(COLUNAS)
    .gte('data', de).lte('data', ate).or('status.is.null,status.neq.descartado').order('data').order('id').range(i, f));
  return linhas.map(normalizar);
}

/** Lança `RegistroInexistente` quando não há registro com esse id; qualquer outro erro é falha de carga (rede, servidor). */
export async function buscarRegistro(id: string): Promise<Registro> {
  // id que não é UUID nem vai ao banco (que responderia erro de sintaxe, parecido com uma falha)
  if (!UUID.test(id)) throw new RegistroInexistente();
  const { data, error } = await supabase.from('registros').select(COLUNAS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new RegistroInexistente();
  return normalizar(data);
}

export async function criarRegistro(d: DadosRegistro): Promise<Registro> {
  const { data, error } = await supabase.from('registros').insert({ ...d, origem: 'manual' }).select(COLUNAS).single();
  if (error) throw error;
  return normalizar(data);
}

/**
 * Grava a edição só se o registro ainda está na versão que a tela abriu (`atualizado_em`). Sem versão não grava:
 * uma tela que não conseguiu carregar o registro gravaria por cima dele (auditoria 6, A1). Para gravar por cima de
 * propósito, passe `SOBRESCREVER`. Lança `ConflitoEdicao` se outra pessoa salvou antes e `RegistroInexistente` se
 * o registro foi excluído.
 */
export async function atualizarRegistro(id: string, d: DadosRegistro, versao: string | typeof SOBRESCREVER): Promise<Registro> {
  if (versao !== SOBRESCREVER && (typeof versao !== 'string' || !versao)) {
    throw new Error('atualizarRegistro: sem a versão do registro não grava.');
  }
  let q = supabase.from('registros').update(d).eq('id', id);
  if (versao !== SOBRESCREVER) q = q.eq('atualizado_em', versao);
  const { data, error } = await q.select(COLUNAS);
  if (error) throw error;
  if (data.length > 0) return normalizar(data[0]);
  if (versao === SOBRESCREVER) throw new RegistroInexistente();
  // nenhuma linha: outra pessoa salvou antes (a versão mudou) ou excluiu o registro
  const { data: existe, error: e } = await supabase.from('registros').select('id').eq('id', id).maybeSingle();
  if (e) throw e;
  throw existe ? new ConflitoEdicao() : new RegistroInexistente();
}

/**
 * Muda só o dia do registro (arrastar no calendário, "Mudar de dia", "Sugerir outro dia"). A descrição acompanha:
 * onde ela cita a data antiga do próprio registro passa a citar a nova (`descricaoComData`), sem dizer que mudou.
 * Grava com a versão lida, como `atualizarRegistro`. A data que o Gerar calculou (`data_gerada`) não é tocada.
 */
export function moverRegistro(r: Registro, para: DataISO): Promise<Registro> {
  return atualizarRegistro(r.id, {
    tipo_id: r.tipo_id, data: para, hora: r.hora, titulo: r.titulo,
    descricao: descricaoComData(r.descricao, r.data, para), status: r.status,
  }, r.atualizado_em);
}

/** O erro diz que a coluna `data_gerada` não existe (banco anterior à migração 29)? */
export function semColunaDataGerada(e: unknown): boolean {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  return (code === '42703' || code === 'PGRST204') && /data_gerada/.test(message ?? '');
}

/**
 * Os mesmos registros, com a data que o Gerar calculou para cada um (`data_gerada`). É pedida à parte, só por quem
 * precisa (o aviso de "sugestão mudada de dia" do Refazer), para as listas comuns não dependerem da coluna: num banco
 * que ainda não recebeu a migração 29 os registros voltam como vieram, e a tela usa o método antigo.
 */
export async function comDataGerada(registros: Registro[]): Promise<Registro[]> {
  const datas = new Map<string, DataISO | null>();
  try {
    for (let i = 0; i < registros.length; i += LOTE_CHAVES) {
      const { data, error } = await supabase.from('registros').select('id, data_gerada')
        .in('id', registros.slice(i, i + LOTE_CHAVES).map((r) => r.id));
      if (error) throw error;
      for (const l of data as { id: string; data_gerada: DataISO | null }[]) datas.set(l.id, l.data_gerada);
    }
  } catch (e) {
    if (semColunaDataGerada(e)) return registros;
    throw e;
  }
  return registros.map((r) => (datas.has(r.id) ? { ...r, data_gerada: datas.get(r.id) } : r));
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
export async function gravarInformacoes(infos: InformacaoCalculada[], tipos: TipoRegistro[], anoDosAniversarios?: number): Promise<number> {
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
  const mudancas = informacoesParaAtualizar(gravadas, linhas);
  if (mudancas.length > 0) {
    // pela função do banco (migração 23): a edição direta de data e título de um calculado é recusada pela API
    const { error: e } = await supabase.rpc('atualizar_informacoes_calculadas',
      { p_mudancas: mudancas.map((m) => ({ id: m.id, data: m.data, titulo: m.titulo })) });
    if (e) throw e;
  }

  // `anoDosAniversarios`: quando a lista pode vir vazia (o último aniversário foi excluído) e ainda assim há o que limpar
  const ano = anoDosAniversarios ?? (linhas.length ? anoDaChave(linhas[0].chave_geracao) : null);
  if (ano !== null) {
    const { data: anivs, error: e } = await supabase.from('registros').select('id, chave_geracao')
      .eq('origem', 'calculado').like('chave_geracao', `aniversario:%:${ano}`);
    if (e) throw e;
    const orfaos = aniversariosOrfaos(anivs as { id: string; chave_geracao: string }[], chaves, ano);
    for (let i = 0; i < orfaos.length; i += LOTE_CHAVES) {
      const lote = orfaos.slice(i, i + LOTE_CHAVES);
      const { error: e2 } = await supabase.rpc('excluir_aniversarios_calculados', { p_ids: lote });
      if (e2) throw e2;
    }
  }
  return data.length;
}

/** Chaves por consulta `in(...)`: mantém a URL curta. */
const LOTE_CHAVES = 150;

/**
 * Os anos que já têm informações geradas (luas, feriados…).
 * É neles que um aniversário salvo ou excluído precisa aparecer ou sumir na hora.
 */
export async function anosComInformacoes(): Promise<number[]> {
  const ponta = async (crescente: boolean) => {
    const { data, error } = await supabase.from('registros').select('data').eq('origem', 'calculado')
      .order('data', { ascending: crescente }).limit(1);
    if (error) throw error;
    return data.length ? Number((data[0] as { data: string }).data.slice(0, 4)) : null;
  };
  const [de, ate] = await Promise.all([ponta(true), ponta(false)]);
  if (de === null || ate === null) return [];
  // do primeiro ao último, mas só os anos que têm mesmo alguma informação (pode haver um ano pulado no meio)
  const candidatos = Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  const tem = await Promise.all(candidatos.map(async (ano) => {
    const { count, error } = await supabase.from('registros').select('id', { count: 'exact', head: true })
      .eq('origem', 'calculado').gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`);
    if (error) throw error;
    return (count ?? 0) > 0;
  }));
  return candidatos.filter((_, i) => tem[i]);
}

/**
 * Leva o cadastro de aniversários para o calendário dos anos já gerados: cria os novos, corrige data e nome dos
 * alterados e apaga os de quem saiu do cadastro. Só mexe nos registros de aniversário. Devolve os anos atualizados.
 */
export async function sincronizarAniversarios(aniversarios: Aniversario[], tipos: TipoRegistro[]): Promise<number[]> {
  const anos = await anosComInformacoes();
  for (const ano of anos) await gravarInformacoes(aniversariosDoAno(ano, aniversarios), tipos, ano);
  return anos;
}
