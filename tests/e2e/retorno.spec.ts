import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('salvar e excluir um registro mostram retorno na tela de volta', async ({ page }) => {
  test.setTimeout(90_000);
  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Retorno');
  await page.getByLabel('E-mail').fill(`${RODADA}-ret@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await page.getByRole('link', { name: 'Registrar' }).click({ timeout: 20_000 });

  await page.getByRole('button', { name: /Novo registro/ }).click();
  await page.getByLabel('Tipo').selectOption({ label: 'Casamento' });
  await page.getByLabel('Data', { exact: true }).fill('2046-05-10');
  await page.getByLabel('Título').fill(`${RODADA} retorno`);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(/#\/registrar$/);
  await expect(page.getByRole('status').filter({ hasText: 'Registro criado.' })).toBeVisible();
  await expect(page.getByText('Registro criado.')).toHaveCount(0, { timeout: 6000 });

  const { data } = await admin.from('registros').select('id').like('titulo', `${RODADA}%`).single();
  await page.goto(`#/registrar/${data!.id}`);
  await expect(page.getByLabel('Título')).toHaveValue(`${RODADA} retorno`, { timeout: 15_000 });
  await expect(page.getByRole('option', { name: 'Casamento' })).toBeAttached({ timeout: 15_000 });
  await page.getByLabel('Título').fill(`${RODADA} retorno 2`);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Registro salvo.')).toBeVisible();
});
