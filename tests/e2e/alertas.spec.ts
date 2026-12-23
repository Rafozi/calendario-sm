import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('registrar Sessão Instrutiva perto demais da anterior mostra alerta obrigatório', async ({ page }) => {
  const { data: t, error } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão Instrutiva').single();
  if (error) throw error;
  const { error: erroInsert } = await admin
    .from('registros')
    .insert({ tipo_id: t!.id, data: '2027-03-07', titulo: `${RODADA} instrutiva base` });
  if (erroInsert) throw erroInsert;
  await cadastrarPelaTela(page, 1, 'alertas', 'Pessoa E2E Alertas');

  await page.goto('#/registrar/novo?data=2027-04-25');
  await page.getByLabel('Tipo').selectOption({ label: 'Sessão Instrutiva' });
  await page.getByLabel('Título').fill(`${RODADA} instrutiva nova`);

  await expect(page.getByText('Alertas das premissas')).toBeVisible();
  await expect(page.getByText('estão a 49 dias (esperado 60–80)')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.alerta.obrigatoria').first()).toBeVisible();
});
