import { expect, test } from '@playwright/test';
import { RODADA, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(limpar);

test('subpáginas têm Voltar no topo', async ({ page }) => {
  test.setTimeout(90_000);
  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Voltar');
  await page.getByLabel('E-mail').fill(`${RODADA}-voltar@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();

  await page.getByRole('link', { name: 'Mais' }).click({ timeout: 20_000 });
  await page.getByRole('link', { name: /Convites/ }).click();
  await expect(page.getByRole('heading', { name: 'Convites' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByRole('heading', { name: 'Mais' })).toBeVisible();

  await page.getByRole('link', { name: 'Premissas' }).click();
  await page.getByRole('button', { name: /Nova premissa/ }).click();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByRole('heading', { name: 'Premissas' })).toBeVisible();

  await page.getByRole('link', { name: 'Registrar' }).click();
  await page.getByRole('button', { name: /Novo registro/ }).click();
  await expect(page.getByRole('heading', { name: 'Novo registro' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page).toHaveURL(/#\/registrar$/);
});
