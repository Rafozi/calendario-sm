import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await limpar();
  await admin.from('premissas').delete().like('descricao', `${RODADA}%`);
});

test('premissa criada pela tela gera alerta no Registrar e pode ser excluída', async ({ page }) => {
  test.setTimeout(90_000);
  const descricao = `${RODADA} Casamento só no sábado`;
  await cadastrarPelaTela(page, 1, 'premissas', 'Pessoa E2E Premissas');

  // Criar a premissa pela tela
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Nova premissa' }).click({ timeout: 20_000 });
  await page.locator('button.modelo').filter({ hasText: 'Dia da semana' }).click();
  await page.getByLabel('Descrição').fill(descricao);
  const tipo = page.getByLabel('Tipo de registro');
  await expect(tipo.locator('option', { hasText: 'Casamento' })).toHaveCount(1, { timeout: 20_000 });
  await tipo.selectOption({ label: 'Casamento' });
  await page.getByLabel('Obrigatória').check();
  await page.getByRole('checkbox', { name: 'sábado', exact: true }).check();
  await expect(page.getByText(/Prévia em \d{4}/)).toBeVisible();
  await expect(page.getByText(/Esta premissa (não )?gerari/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('link', { name: `Editar ${descricao}` })).toBeVisible({ timeout: 20_000 });

  // O alerta aparece ao registrar um Casamento numa segunda-feira (sem salvar)
  await page.goto('#/registrar/novo?data=2031-06-02', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Tipo').selectOption({ label: 'Casamento' });
  await page.getByLabel('Data', { exact: true }).fill('2031-06-02');
  await page.getByLabel('Título').fill(`${RODADA} casamento teste`);
  await expect(page.getByText('Alertas das premissas')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Casamento em 02/06: deveria ser em sábado')).toBeVisible({ timeout: 20_000 });

  // Excluir pela tela
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: `Editar ${descricao}` }).click({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Excluir', exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir premissa' }).click();
  await expect(page.getByRole('button', { name: 'Nova premissa' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('link', { name: `Editar ${descricao}` })).toHaveCount(0);

  const { data: restantes, error } = await admin.from('premissas').select('id').eq('descricao', descricao);
  if (error) throw error;
  expect(restantes).toHaveLength(0);
});
