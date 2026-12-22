import { VERSAO_APP } from './versao';
import { supabase } from './supabase';

/** Uma linha de `erros_app`: o erro que derrubou uma tela, para investigar depois. Só o nível Edição lê. */
export interface ErroDoApp {
  id: string;
  criado_em: string;
  usuario: string | null;
  /** Nome de quem estava logado, quando o cadastro ainda existe (preenchido por `listarErros`). */
  quem: string | null;
  tela: string | null;
  mensagem: string;
  pilha: string | null;
  versao_app: number | null;
  agente: string | null;
}

/** Limites da tabela (migração 23). */
const MAX_TELA = 200;
const MAX_MENSAGEM = 2000;
const MAX_PILHA = 8000;
const MAX_AGENTE = 400;
/** No máximo estes por sessão do app: um erro em laço não vira uma enxurrada de gravações. */
export const MAX_POR_SESSAO = 5;

const jaRegistrados = new Set<string>();
let enviados = 0;

/** Só para testes: zera o limite por sessão. */
export function reiniciarRegistroDeErros(): void { jaRegistrados.clear(); enviados = 0; }

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * A tela onde o erro aconteceu, a partir do endereço (`#/registrar/<id>?data=…`): só o caminho, sem a consulta,
 * com ids trocados por `:id` e o token de convite por `:token` (o token dá acesso; não vai para o registro).
 */
export function telaDoEndereco(hash: string): string {
  const caminho = (hash.replace(/^#/, '').split('?')[0] || '/')
    .replace(UUID, ':id')
    .replace(/^\/convite\/.+$/, '/convite/:token');
  return caminho.slice(0, MAX_TELA);
}

/** Mensagem e pilha de qualquer coisa lançada (Error, texto, objeto de erro do Supabase). */
export function descreverErro(e: unknown, pilhaDosComponentes?: string | null): { mensagem: string; pilha: string | null } {
  let mensagem: string;
  let pilha: string | null = null;
  if (e instanceof Error) {
    mensagem = `${e.name}: ${e.message}`;
    pilha = e.stack ?? null;
  } else if (typeof e === 'object' && e !== null && 'message' in e) {
    mensagem = String((e as { message: unknown }).message);
  } else {
    mensagem = String(e);
  }
  if (pilhaDosComponentes) pilha = `${pilha ?? ''}\nComponentes:${pilhaDosComponentes}`.trim();
  return {
    mensagem: (mensagem.trim() || 'Erro sem mensagem').slice(0, MAX_MENSAGEM),
    pilha: pilha ? pilha.slice(0, MAX_PILHA) : null,
  };
}

/** Falha de rede ou de download de uma parte do app: é esperado (sem sinal, versão nova) e não vale registrar. */
const RUIDO = /failed to fetch|load failed|networkerror|network request failed|fetch failed|ChunkLoadError|dynamically imported module|Importing a module script failed|Unable to preload CSS|ResizeObserver loop|^Script error\.?$/i;

/**
 * Grava em `erros_app` o erro que derrubou uma tela: mensagem, tela, versão do app e quem estava logado (o banco
 * preenche o usuário). Dispara e esquece: nunca lança nem espera resposta para a tela seguir. Não grava sem
 * internet, sem login, erro repetido (mesma mensagem) nem mais de 5 por sessão.
 */
export async function registrarErro(e: unknown, extra: { pilhaDosComponentes?: string | null } = {}): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const { mensagem, pilha } = descreverErro(e, extra.pilhaDosComponentes);
    if (RUIDO.test(mensagem)) return;
    if (jaRegistrados.has(mensagem) || enviados >= MAX_POR_SESSAO) return;
    // só quem está logado grava (a RLS recusaria): sem sessão nem tenta, e não gasta a cota de 5 por sessão
    const { data } = await supabase.auth.getSession();
    if (!data?.session) return;
    // de novo depois da espera: o mesmo erro pode ter chegado duas vezes ao mesmo tempo
    if (jaRegistrados.has(mensagem) || enviados >= MAX_POR_SESSAO) return;
    jaRegistrados.add(mensagem);
    enviados++;
    const { error } = await supabase.from('erros_app').insert({
      tela: typeof location === 'undefined' ? null : telaDoEndereco(location.hash),
      mensagem,
      pilha,
      versao_app: VERSAO_APP,
      agente: typeof navigator === 'undefined' ? null : navigator.userAgent.slice(0, MAX_AGENTE),
    });
    if (error) console.warn('Não foi possível registrar o erro.', error.message);
  } catch { /* registrar um erro nunca pode causar outro */ }
}

/**
 * Escuta os erros que não passam pela fronteira de erro do React (promessa rejeitada sem tratamento, erro num
 * manipulador de evento). Devolve a função que desliga.
 */
export function ouvirErrosGlobais(alvo: Window = window): () => void {
  const aoErro = (ev: ErrorEvent) => { void registrarErro(ev.error ?? ev.message); };
  const aoRejeitar = (ev: PromiseRejectionEvent) => { void registrarErro(ev.reason); };
  alvo.addEventListener('error', aoErro);
  alvo.addEventListener('unhandledrejection', aoRejeitar);
  return () => {
    alvo.removeEventListener('error', aoErro);
    alvo.removeEventListener('unhandledrejection', aoRejeitar);
  };
}

/**
 * Os erros registrados, do mais novo para o mais antigo (no máximo 200). Só o nível Edição recebe linhas.
 * `quem` é o nome de quem estava logado. A tabela guarda só o id da conta, então os nomes vêm numa segunda consulta;
 * se ela falhar, ou a pessoa não existir mais, a lista aparece do mesmo jeito, sem o nome.
 */
export async function listarErros(): Promise<ErroDoApp[]> {
  const { data, error } = await supabase.from('erros_app')
    .select('id, criado_em, usuario, tela, mensagem, pilha, versao_app, agente')
    .order('criado_em', { ascending: false }).limit(200);
  if (error) throw error;
  const erros = (data ?? []) as Omit<ErroDoApp, 'quem'>[];
  const nomes = await nomesDosUsuarios([...new Set(erros.map((e) => e.usuario).filter((u): u is string => !!u))]);
  return erros.map((e) => ({ ...e, quem: (e.usuario && nomes.get(e.usuario)) || null }));
}

async function nomesDosUsuarios(ids: string[]): Promise<Map<string, string>> {
  const nomes = new Map<string, string>();
  if (ids.length === 0) return nomes;
  try {
    const { data, error } = await supabase.from('usuarios').select('id, nome').in('id', ids);
    if (error || !Array.isArray(data)) return nomes;
    for (const u of data as { id: string; nome: string | null }[]) if (u.nome) nomes.set(u.id, u.nome);
  } catch { /* sem os nomes a lista continua útil */ }
  return nomes;
}

/** Apaga os erros registrados até `ate` (o mais novo da lista na tela): o que chegar depois fica. */
export async function limparErros(ate: string): Promise<void> {
  const { error } = await supabase.from('erros_app').delete().lte('criado_em', ate);
  if (error) throw error;
}
