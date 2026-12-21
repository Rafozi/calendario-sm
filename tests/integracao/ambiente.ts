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

export async function criarConvite(nivel_id: number, extra: Record<string, unknown> = {}) {
  const { data, error } = await admin.from('convites').insert({ nivel_id, ...extra }).select().single();
  if (error) throw error;
  convitesCriados.push(data.id);
  return data as { id: string; token: string; max_usos: number | null; expira_em: string };
}

export async function cadastrar(nivel_id: number) {
  const convite = await criarConvite(nivel_id);
  const email = `${RODADA}-n${nivel_id}-${Math.random().toString(36).slice(2, 7)}@exemplo.test`;
  const cliente = novoCliente();
  const { data, error } = await cliente.auth.signUp({
    email, password: 'senha-de-teste-123',
    options: { data: { convite_token: convite.token, nome: `Teste ${nivel_id}` } },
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
