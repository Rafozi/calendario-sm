import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { recusarProducao } from './producao';

// antes de criar qualquer cliente: estes testes (e os de tela, que importam este arquivo) nunca rodam em produção
recusarProducao();

const url = process.env.SUPABASE_URL!;
const anon = process.env.SUPABASE_ANON_KEY!;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;

// único por processo: os workers do Playwright começam no mesmo milissegundo
export const RODADA = `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
const convitesCriados: string[] = [];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin: SupabaseClient = createClient(url, service, opts);
export const novoCliente = (): SupabaseClient => createClient(url, anon, opts);

/**
 * O Supabase limita cadastros seguidos vindos do mesmo endereço (resposta 429). Aqui o cadastro espera o limite folgar e
 * tenta de novo, em vez de derrubar o teste. Também evita que um teste de "o banco recusa" passe por causa do limite: a
 * resposta que volta daqui nunca é a do 429 (a não ser depois de todas as tentativas).
 */
export async function signUpComPaciencia(cliente: SupabaseClient, dados: Parameters<SupabaseClient['auth']['signUp']>[0]) {
  for (let tentativa = 1; ; tentativa++) {
    const r = await cliente.auth.signUp(dados);
    if (r.error?.status !== 429 || tentativa >= 6) return r;
    await new Promise((ok) => setTimeout(ok, 20_000));
  }
}

/**
 * Os testes continuam pedindo o perfil pelo número (1 a 4), como antes da migração 30. Hoje o perfil vem do grau:
 * 1 = link do Mestre Representante (o grau já vem no link); 2, 3 e 4 = link geral, com o grau abaixo no cadastro.
 */
export const GRAU_DO_NIVEL: Record<number, string> = {
  1: 'mestre_representante', 2: 'quadro_de_mestre', 3: 'corpo_do_conselho', 4: 'quadro_de_socios',
};
/** O nome do grau na tela de cadastro, para os testes de tela escolherem no campo "Grau que está:". */
export const NOME_DO_GRAU_DO_NIVEL: Record<number, string> = {
  1: 'Mestre Representante', 2: 'Quadro de Mestre', 3: 'Corpo do Conselho', 4: 'Quadro de Sócios',
};

export async function criarConvite(nivel_id: number, extra: Record<string, unknown> = {}) {
  const { data, error } = await admin.from('convites')
    .insert({ grau_fixo: nivel_id === 1 ? GRAU_DO_NIVEL[1] : null, ...extra }).select().single();
  if (error) throw error;
  convitesCriados.push(data.id);
  return data as { id: string; token: string; max_usos: number | null; expira_em: string; grau_fixo: string | null };
}

/** Cadastra alguém no perfil pedido. Um parâmetro só: os testes chamam `[1, 2, 3, 4].map(cadastrar)`. */
export async function cadastrar(nivel_id: number) {
  const grau = GRAU_DO_NIVEL[nivel_id];
  const convite = await criarConvite(nivel_id);
  const email = `${RODADA}-n${nivel_id}-${Math.random().toString(36).slice(2, 7)}@exemplo.test`;
  const cliente = novoCliente();
  const { data, error } = await signUpComPaciencia(cliente, {
    email, password: 'senha-de-teste-123',
    options: { data: { convite_token: convite.token, nome: `Teste ${nivel_id}`, grau } },
  });
  if (error) throw error;
  return { cliente, id: data.user!.id, email };
}

export async function limpar() {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users.filter((x) => x.email?.startsWith(RODADA))) {
    await admin.auth.admin.deleteUser(u.id);
  }
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  if (convitesCriados.length) await admin.from('convites').delete().in('id', convitesCriados).eq('usos', 0);
}
