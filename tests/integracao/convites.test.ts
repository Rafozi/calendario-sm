import { afterAll, expect, test } from 'vitest';
import { RODADA, admin, criarConvite, limpar, novoCliente, signUpComPaciencia } from './ambiente';

afterAll(limpar);

/** Cadastro por um convite; `grau` é o que a pessoa escolheu na tela (null = não mandou nenhum). */
const tentar = (token: string, grau: string | null = 'corpo_do_conselho', nome = 'Pessoa') => signUpComPaciencia(novoCliente(), {
  email: `${RODADA}-c-${Math.random().toString(36).slice(2, 8)}@exemplo.test`,
  password: 'senha-de-teste-123',
  options: { data: { convite_token: token, nome, ...(grau ? { grau } : {}) } },
});
const usuario = async (id: string) => {
  const { data, error } = await admin.from('usuarios').select('grau, nivel_id, admin, convite_id').eq('id', id).single();
  if (error) throw error;
  return data;
};

test('sem convite não cadastra', async () => {
  const { error } = await signUpComPaciencia(novoCliente(), {
    email: `${RODADA}-semconvite@exemplo.test`, password: 'senha-de-teste-123',
  });
  expect(error).not.toBeNull();
});

test('link geral cria o usuário com o grau escolhido, no perfil do grau, e conta o uso', async () => {
  const c = await criarConvite(3);
  const { data, error } = await tentar(c.token);
  expect(error).toBeNull();
  expect(await usuario(data.user!.id)).toEqual({ grau: 'corpo_do_conselho', nivel_id: 3, admin: false, convite_id: c.id });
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
    .toEqual([{ valido: true, motivo: 'ok', nivel_nome: null, grau_fixo: null, geral: true }]);
  const doMestre = await criarConvite(1);
  expect((await anon.rpc('verificar_convite', { p_token: doMestre.token })).data)
    .toEqual([{ valido: true, motivo: 'ok', nivel_nome: 'Mestre Representante', grau_fixo: 'mestre_representante', geral: false }]);
  expect((await anon.rpc('verificar_convite', { p_token: rev.token })).data![0].motivo).toBe('revogado');
  expect((await anon.rpc('verificar_convite', { p_token: 'naoexiste' })).data![0].motivo).toBe('inexistente');
});

test('link do Mestre Representante vira uso único e expira em até 24h', async () => {
  const c = await criarConvite(1, { max_usos: 50, expira_em: new Date(Date.now() + 30 * 864e5).toISOString() });
  expect(c.max_usos).toBe(1);
  expect(new Date(c.expira_em).getTime() - Date.now()).toBeLessThanOrEqual(24 * 3600e3 + 5000);
});

test('o perfil vem do grau: cada grau do link geral cai no perfil certo', async () => {
  const c = await criarConvite(2);
  const esperado = { quadro_de_mestre: 2, corpo_do_conselho: 3, corpo_instrutivo: 4, quadro_de_socios: 4 };
  for (const [grau, nivel] of Object.entries(esperado)) {
    const { data, error } = await tentar(c.token, grau);
    expect(error, grau).toBeNull();
    expect(await usuario(data.user!.id), grau).toMatchObject({ grau, nivel_id: nivel, admin: false });
  }
});

test('link geral recusa o grau Mestre Representante, grau que não existe e cadastro sem grau', async () => {
  const c = await criarConvite(4);
  for (const grau of ['mestre_representante', 'administrador', null]) {
    const { data, error } = await tentar(c.token, grau);
    expect(error, String(grau)).not.toBeNull();
    expect(data.user, String(grau)).toBeNull();
  }
  // nenhuma das tentativas gastou o convite nem criou usuário
  const { data: c2 } = await admin.from('convites').select('usos').eq('id', c.id).single();
  expect(c2!.usos).toBe(0);
  const { count } = await admin.from('usuarios').select('id', { count: 'exact', head: true }).eq('convite_id', c.id);
  expect(count).toBe(0);
});

test('link do Mestre Representante: vale o grau do link, seja o que for que o cadastro mandou', async () => {
  for (const grau of ['quadro_de_socios', null]) {
    const c = await criarConvite(1);
    const { data, error } = await tentar(c.token, grau);
    expect(error, String(grau)).toBeNull();
    expect(await usuario(data.user!.id), String(grau)).toMatchObject({ grau: 'mestre_representante', nivel_id: 1 });
  }
});

test('o convite não escolhe mais o perfil: nivel_id mandado junto é ignorado, e grau_fixo só aceita Mestre Representante', async () => {
  // como o app anterior criava o convite de Edição: hoje vira link geral (uso livre, perfil pelo grau)
  const antigo = await criarConvite(4, { nivel_id: 1 });
  const { data: linha } = await admin.from('convites').select('nivel_id, grau_fixo, max_usos').eq('id', antigo.id).single();
  expect(linha).toEqual({ nivel_id: null, grau_fixo: null, max_usos: null });
  const { data, error } = await tentar(antigo.token, 'quadro_de_socios');
  expect(error).toBeNull();
  expect(await usuario(data.user!.id)).toMatchObject({ grau: 'quadro_de_socios', nivel_id: 4, admin: false });
  expect((await tentar(antigo.token, 'mestre_representante')).error).not.toBeNull();

  const { error: recusado } = await admin.from('convites').insert({ grau_fixo: 'quadro_de_mestre' });
  expect(recusado).not.toBeNull();
});
