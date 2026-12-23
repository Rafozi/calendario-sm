import { expect, test } from '@playwright/test';
import { hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// Graus e perfis de acesso, de ponta a ponta, com dados fictícios. O tipo de registro do teste é criado aqui e apagado
// no fim; o perfil Irmandade (que é de todo o banco de testes) volta a não esconder esse tipo.
const NOME_TIPO = `${RODADA} tipo reservado`;
let tipoReservado = '';

test.afterAll(async () => {
  if (tipoReservado) {
    const { data } = await admin.from('niveis').select('tipos_ocultos').eq('id', 4).single();
    const sem = ((data?.tipos_ocultos ?? []) as string[]).filter((id) => id !== tipoReservado);
    await admin.from('niveis').update({ tipos_ocultos: sem }).eq('id', 4);
  }
  await limpar();
  if (tipoReservado) await admin.from('tipos_registro').delete().eq('id', tipoReservado);
});

test('grau no cadastro define o perfil; o administrador muda o grau, esconde um tipo do perfil e dá o acesso de administrador', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  const hoje = hojeBrasil();
  const { data: escala } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  const { data: novo, error } = await admin.from('tipos_registro')
    .insert({ nome: NOME_TIPO, categoria: 'evento', cor: '#445566' }).select('id').single();
  expect(error).toBeNull();
  tipoReservado = novo!.id;
  const comum = `${RODADA} graus comum`;
  const reservado = `${RODADA} graus reservado`;
  await admin.from('registros').insert([
    { tipo_id: escala!.id, data: somarDias(hoje, 7), titulo: comum },
    { tipo_id: tipoReservado, data: somarDias(hoje, 8), titulo: reservado },
  ]);
  const noBanco = async (email: string) => {
    const { data, error: erro } = await admin.from('usuarios').select('grau, nivel_id, admin').eq('email', email).single();
    if (erro) throw erro;
    return data;
  };

  // ---- a pessoa se cadastra pelo link geral escolhendo o grau: entra só vendo, sem a aba Registrar
  const outro = await browser.newContext({ baseURL });
  const paginaPessoa = await outro.newPage();
  const nomePessoa = `Irmã ${RODADA}`;
  const emailPessoa = await cadastrarPelaTela(paginaPessoa, 4, 'grau-p', nomePessoa, 'Corpo Instrutivo');
  await expect(paginaPessoa.getByRole('link', { name: 'Registrar' })).toHaveCount(0);
  await expect(paginaPessoa.getByRole('link', { name: 'Conta' })).toBeVisible();
  expect(await noBanco(emailPessoa)).toEqual({ grau: 'corpo_instrutivo', nivel_id: 4, admin: false });
  await paginaPessoa.getByRole('link', { name: 'Lista' }).click();
  await expect(paginaPessoa.getByText(comum)).toBeVisible({ timeout: 20_000 });
  await expect(paginaPessoa.getByText(reservado)).toBeVisible();

  // ---- o link do Mestre Representante: o grau vem preenchido e travado (o apoio confere), e ele administra
  const conviteMestre = await criarConvite(1);
  await page.goto(`#/convite/${conviteMestre.token}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('Grau que está:')).toHaveValue('mestre_representante', { timeout: 20_000 });
  await expect(page.getByLabel('Grau que está:')).toBeDisabled();
  const emailMestre = await cadastrarPelaTela(page, 1, 'grau-m', `Mestre ${RODADA}`);
  expect(await noBanco(emailMestre)).toEqual({ grau: 'mestre_representante', nivel_id: 1, admin: false });
  await expect(page.getByRole('link', { name: 'Registrar' })).toBeVisible();

  // ---- Perfis de acesso: o Mestre esconde o tipo do perfil Irmandade, e a pessoa deixa de ver o registro
  await page.goto('#/mais/niveis', { waitUntil: 'domcontentloaded' });
  const irmandade = page.locator('.cartao.perfil').filter({ has: page.getByRole('heading', { name: 'Irmandade' }) });
  const caixa = irmandade.locator('.tipos label').filter({ hasText: NOME_TIPO });
  await expect(caixa.getByRole('checkbox')).toBeChecked({ timeout: 20_000 });
  await caixa.click();
  await expect(page.getByText('Irmandade salvo.')).toBeVisible({ timeout: 20_000 });
  await expect(caixa.getByRole('checkbox')).not.toBeChecked();
  await paginaPessoa.reload({ waitUntil: 'domcontentloaded' });
  await expect(paginaPessoa.getByText(comum)).toBeVisible({ timeout: 20_000 });
  await expect(paginaPessoa.getByText(reservado)).toHaveCount(0);
  // e o filtro dela nem oferece o tipo
  await paginaPessoa.getByRole('button', { name: /Filtr/ }).first().click();
  await expect(paginaPessoa.locator('.filtros-painel .tipos label').filter({ hasText: 'Sessão de Escala' }).first()).toBeVisible();
  await expect(paginaPessoa.locator('.filtros-painel .tipos label').filter({ hasText: NOME_TIPO })).toHaveCount(0);

  // ---- Usuários: mudar o grau troca o perfil sozinho (o Corpo do Conselho vê o tipo)
  await page.goto('#/mais/usuarios', { waitUntil: 'domcontentloaded' });
  const cartao = page.locator('.cartao.usuario').filter({ hasText: emailPessoa });
  const grau = cartao.getByLabel(`Grau de ${nomePessoa}`);
  await expect(grau).toHaveValue('corpo_instrutivo', { timeout: 20_000 });
  await expect(cartao.locator('.usuario-perfil strong')).toHaveText('Irmandade');
  await grau.selectOption({ label: 'Corpo do Conselho' });
  await expect(page.getByText('Grau alterado.')).toBeVisible({ timeout: 20_000 });
  await expect(cartao.locator('.usuario-perfil strong')).toHaveText('Corpo do Conselho', { timeout: 20_000 });
  expect(await noBanco(emailPessoa)).toEqual({ grau: 'corpo_do_conselho', nivel_id: 3, admin: false });
  await paginaPessoa.reload({ waitUntil: 'domcontentloaded' });
  await expect(paginaPessoa.getByText(reservado)).toBeVisible({ timeout: 20_000 });
  await expect(paginaPessoa.getByRole('link', { name: 'Registrar' })).toHaveCount(0);

  // ---- Administrador: com confirmação; a pessoa passa a editar sem mudar de grau
  const adm = cartao.getByRole('checkbox', { name: /é administrador/ });
  await expect(adm).not.toBeChecked();
  await adm.click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText(`Dar acesso de administrador a ${nomePessoa}?`);
  await dialogo.getByRole('button', { name: 'Dar acesso de administrador' }).click();
  await expect(page.getByText('Acesso de administrador dado.')).toBeVisible({ timeout: 20_000 });
  await expect(adm).toBeChecked({ timeout: 20_000 });
  await expect(cartao.locator('.usuario-topo')).toContainText('Administrador');
  expect(await noBanco(emailPessoa)).toEqual({ grau: 'corpo_do_conselho', nivel_id: 3, admin: true });

  await paginaPessoa.reload({ waitUntil: 'domcontentloaded' });
  await expect(paginaPessoa.getByRole('link', { name: 'Registrar' })).toBeVisible({ timeout: 20_000 });
  await paginaPessoa.goto('#/mais/usuarios', { waitUntil: 'domcontentloaded' });
  await expect(paginaPessoa.getByRole('heading', { name: 'Usuários' })).toBeVisible({ timeout: 20_000 });
  await expect(paginaPessoa.locator('.cartao.usuario').filter({ hasText: emailMestre })).toBeVisible({ timeout: 20_000 });

  await outro.close();
});
