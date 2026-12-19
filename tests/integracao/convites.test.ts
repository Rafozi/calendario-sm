import { afterAll, expect, test } from 'vitest';
import { RODADA, admin, criarConvite, limpar, novoCliente } from './ambiente';

afterAll(limpar);

const tentar = (token: string, nome = 'Pessoa') => novoCliente().auth.signUp({
  email: `${RODADA}-c-${Math.random().toString(36).slice(2, 8)}@exemplo.test`,
  password: 'senha-de-teste-123',
  options: { data: { convite_token: token, nome } },
});

test('sem convite não cadastra', async () => {
  const { error } = await novoCliente().auth.signUp({
    email: `${RODADA}-semconvite@exemplo.test`, password: 'senha-de-teste-123',
  });
  expect(error).not.toBeNull();
});

test('convite válido cria usuário no nível e conta o uso', async () => {
  const c = await criarConvite(3);
  const { data, error } = await tentar(c.token);
  expect(error).toBeNull();
  const { data: u } = await admin.from('usuarios').select('nivel_id, convite_id').eq('id', data.user!.id).single();
  expect(u).toEqual({ nivel_id: 3, convite_id: c.id });
  const { data: c2 } = await admin.from('convites').select('usos').eq('id', c.id).single();
  expect(c2!.usos).toBe(1);
});

test('expirado, revogado e esgotado são recusados', async () => {
  const exp = await criarConvite(4, { expira_em: new Date(Date.now() - 1000).toISOString() });
  const rev = await criarConvite(4, { revogado: true });
  const esg = await criarConvite(4, { max_usos: 1 });
  expect((await tentar(esg.token)).error).toBeNull();
  for (const c of [exp, rev, esg]) expect((await tentar(c.token)).error).not.toBeNull();
});

test('verificar_convite informa o motivo (anon)', async () => {
  const rev = await criarConvite(4, { revogado: true });
  const ok = await criarConvite(2);
  const anon = novoCliente();
  expect((await anon.rpc('verificar_convite', { p_token: ok.token })).data)
    .toEqual([{ valido: true, motivo: 'ok', nivel_nome: 'Visualização Total' }]);
  expect((await anon.rpc('verificar_convite', { p_token: rev.token })).data![0].motivo).toBe('revogado');
  expect((await anon.rpc('verificar_convite', { p_token: 'naoexiste' })).data![0].motivo).toBe('inexistente');
});

test('convite de Edição vira uso único e expira em até 24h', async () => {
  const c = await criarConvite(1, { max_usos: 50, expira_em: new Date(Date.now() + 30 * 864e5).toISOString() });
  expect(c.max_usos).toBe(1);
  expect(new Date(c.expira_em).getTime() - Date.now()).toBeLessThanOrEqual(24 * 3600e3 + 5000);
});
