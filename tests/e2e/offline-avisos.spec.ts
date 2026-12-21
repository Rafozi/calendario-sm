import { expect, test } from '@playwright/test';
import { limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('sem internet: Premissas avisa que é cópia, Pendentes oferece "Tentar de novo" e as ações falham na hora', async ({ page, context }) => {
  test.setTimeout(180_000);
  await cadastrarPelaTela(page, 1, 'aviso-off');

  // o servidor de desenvolvimento também fica fora do ar no modo offline do teste: abre antes as telas que serão
  // usadas, para o código delas já estar baixado (no app instalado, o service worker faz esse papel)
  await page.getByRole('link', { name: 'Registrar' }).click();
  await page.getByRole('button', { name: /Novo registro/ }).click();
  await expect(page.getByLabel('Título')).toBeVisible({ timeout: 30_000 });

  // com internet: Premissas carrega e guarda a cópia; sem aviso
  await page.getByRole('link', { name: 'Premissas' }).click();
  await expect(page.getByRole('heading', { name: 'Premissas cadastradas' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Sem conexão\. Mostrando a última versão/)).toHaveCount(0);
  const interruptor = page.getByRole('switch').first();
  const ligadoAntes = await interruptor.isChecked();

  await context.setOffline(true);
  // Premissas: a cópia aparece com o aviso e a data; o interruptor e o Gerar falham na hora, com "Sem conexão"
  await page.getByRole('link', { name: 'Calendário' }).click();
  await page.getByRole('link', { name: 'Premissas' }).click();
  await expect(page.getByText(/Sem conexão\. Mostrando a última versão \(atualizado em /)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Premissas cadastradas' })).toBeVisible();
  await interruptor.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sem conexão. Tente de novo quando a internet voltar.' })).toBeVisible({ timeout: 5_000 });
  expect(await interruptor.isChecked()).toBe(ligadoAntes);
  await page.getByRole('button', { name: /^Gerar \d{4}$/ }).click();
  await expect(page.locator('.cartao p.erro')).toHaveText('Sem conexão. Tente de novo quando a internet voltar.', { timeout: 5_000 });

  // Pendentes: erro com "Tentar de novo", e o título não diz "Pendentes 0"
  await page.getByRole('link', { name: /^Registrar/ }).click();
  const erro = page.getByRole('alert').filter({ hasText: 'Não foi possível carregar os pendentes' });
  await expect(erro).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.pendentes-titulo')).toHaveText('Pendentes');
  await expect(page.getByText(/Nenhum registro pendente/)).toHaveCount(0);

  // Novo registro sem internet: não abre formulário pela metade
  await page.getByRole('button', { name: /Novo registro/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sem conexão. Não foi possível abrir o formulário.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('form')).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar' }).click();

  // a internet volta: "Tentar de novo" carrega a fila
  await context.setOffline(false);
  await erro.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(erro).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.pendentes-titulo')).toHaveText(/Pendentes\s*\d+/);
});
