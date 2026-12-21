import { expect, test } from '@playwright/test';
import { limpar } from '../integracao/ambiente';
import { SENHA, cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('entrar com e-mail e senha: senha errada mostra erro, senha certa abre o Calendário', async ({ page }) => {
  test.setTimeout(120_000);
  const email = await cadastrarPelaTela(page, 4, 'login');

  // sair leva para a tela de Entrar
  await page.getByRole('link', { name: 'Conta' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  const entrar = page.getByRole('button', { name: 'Entrar', exact: true });
  await expect(entrar).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/#\/entrar$/);

  // sem sessão, uma rota protegida volta para Entrar
  await page.goto('#/lista', { waitUntil: 'domcontentloaded' });
  await expect(entrar).toBeVisible({ timeout: 20_000 });

  // senha errada
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-errada-999');
  await entrar.click();
  await expect(page.locator('p.erro')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('p.erro')).toContainText(/incorretos/i);
  await expect(page.getByRole('link', { name: 'Calendário' })).toHaveCount(0);

  // senha certa
  await page.getByLabel('Senha').fill(SENHA);
  await entrar.click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('p.erro')).toHaveCount(0);
  // quem só visualiza não ganha as abas de editor
  await expect(page.getByRole('link', { name: 'Registrar' })).toHaveCount(0);

  // a sessão continua depois de recarregar
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });
});
