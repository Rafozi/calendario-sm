import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(limpar);

test('registrar Sessão Instrutiva perto demais da anterior mostra alerta obrigatório', async ({ page }) => {
  const { data: t, error } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão Instrutiva').single();
  if (error) throw error;
  const { error: erroInsert } = await admin
    .from('registros')
    .insert({ tipo_id: t!.id, data: '2027-03-07', titulo: `${RODADA} instrutiva base` });
  if (erroInsert) throw erroInsert;
  const convite = await criarConvite(1);

  await page.goto(`#/convite/${convite.token}`);
  await page.getByLabel('Nome').fill('Pessoa E2E Alertas');
  await page.getByLabel('E-mail').fill(`${RODADA}-alertas@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  await page.goto('#/registrar/novo?data=2027-04-25');
  await page.getByLabel('Tipo').selectOption({ label: 'Sessão Instrutiva' });
  await page.getByLabel('Título').fill(`${RODADA} instrutiva nova`);

  await expect(page.getByText('Alertas das premissas')).toBeVisible();
  await expect(page.getByText('estão a 49 dias (esperado 60–80)')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.alerta.obrigatoria').first()).toBeVisible();
});
