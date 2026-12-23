import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('administrador desativa um usuário em Mais › Usuários e ele passa a ver "acesso desativado"', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const nomeAlvo = `Alvo ${RODADA}`;

  // a pessoa que vai perder o acesso, em outro navegador
  const outro = await browser.newContext({ baseURL });
  const paginaAlvo = await outro.newPage();
  const emailAlvo = await cadastrarPelaTela(paginaAlvo, 4, 'alvo', nomeAlvo);

  await cadastrarPelaTela(page, 1, 'adm', `Adm ${RODADA}`);
  await page.goto('#/mais/usuarios', { waitUntil: 'domcontentloaded' });
  const cartao = page.locator('.cartao').filter({ hasText: emailAlvo });
  const ativo = cartao.getByRole('checkbox', { name: /está ativo/ });
  await expect(ativo).toBeChecked({ timeout: 20_000 });

  // o próprio administrador não pode se desativar
  const eu = page.locator('.cartao').filter({ hasText: `${RODADA}-adm@exemplo.test` });
  await expect(eu.getByRole('checkbox', { name: /está ativo/ })).toBeDisabled();
  await expect(eu.getByRole('checkbox', { name: /é administrador/ })).toBeDisabled();

  // o quadradinho só muda depois que o banco confirma, por isso click() e não uncheck()
  await ativo.click();
  await expect(page.getByText('Acesso desativado.')).toBeVisible({ timeout: 20_000 });
  await expect(ativo).not.toBeChecked({ timeout: 20_000 });

  const noBanco = async () => {
    const { data, error } = await admin.from('usuarios').select('ativo').eq('email', emailAlvo).single();
    if (error) throw error;
    return data.ativo as boolean;
  };
  expect(await noBanco()).toBe(false);

  // a pessoa desativada abre o app de novo: só o aviso, sem navegação nem dados
  await paginaAlvo.reload({ waitUntil: 'domcontentloaded' });
  await expect(paginaAlvo.getByText(/acesso foi desativado/i)).toBeVisible({ timeout: 20_000 });
  await expect(paginaAlvo.getByRole('link', { name: 'Calendário' })).toHaveCount(0);
  await paginaAlvo.goto('#/lista', { waitUntil: 'domcontentloaded' });
  await expect(paginaAlvo.getByText(/acesso foi desativado/i)).toBeVisible({ timeout: 20_000 });
  await expect(paginaAlvo.getByRole('link', { name: 'Lista' })).toHaveCount(0);

  // continua desativado depois de recarregar a tela do administrador; reativar devolve o acesso
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(ativo).not.toBeChecked({ timeout: 20_000 });
  await ativo.click();
  await expect(page.getByText('Acesso ativado.')).toBeVisible({ timeout: 20_000 });
  expect(await noBanco()).toBe(true);
  await paginaAlvo.reload({ waitUntil: 'domcontentloaded' });
  await expect(paginaAlvo.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  await outro.close();
});
