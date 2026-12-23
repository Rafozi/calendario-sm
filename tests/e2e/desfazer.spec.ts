import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

const DATAS = ['2046-03-02', '2046-03-09', '2046-03-16'];
test.afterAll(async () => {
  await admin.from('registros').delete().in('data', DATAS).like('titulo', `${RODADA}%`);
  await limpar();
});

test('Confirmar o mês pode ser desfeito', async ({ page }) => {
  test.setTimeout(90_000);
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('categoria', 'evento').limit(1).single();
  const { error } = await admin.from('registros').insert(DATAS.map((data, i) => ({
    tipo_id: tipo!.id, data, titulo: `${RODADA} desfazer ${i + 1}`, status: 'pendente', origem: 'manual',
  })));
  expect(error).toBeNull();

  await cadastrarPelaTela(page, 1, 'desf', 'Pessoa Desfazer');
  await page.getByRole('link', { name: 'Registrar' }).click({ timeout: 20_000 });

  const mes = page.locator('section', { has: page.getByRole('heading', { name: 'Março de 2046' }) }).last();
  await mes.getByRole('button', { name: 'Confirmar o mês' }).click();
  await expect(page.getByText('3 confirmados')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Março de 2046' })).toHaveCount(0);
  const status = async () => (await admin.from('registros').select('status').like('titulo', `${RODADA}%`)).data!.map((r) => r.status);
  expect(await status()).toEqual(['confirmado', 'confirmado', 'confirmado']);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('heading', { name: 'Março de 2046' })).toBeVisible({ timeout: 15_000 });
  expect(await status()).toEqual(['pendente', 'pendente', 'pendente']);
  await expect(page.getByText('3 confirmados')).toHaveCount(0);
});
