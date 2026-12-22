import { expect, test } from '@playwright/test';
import { limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('subpáginas têm Voltar no topo', async ({ page }) => {
  test.setTimeout(120_000);
  // Pelo apoio, como os outros testes: ele espera o app abrir e, se o Supabase recusar o cadastro pelo limite de
  // cadastros seguidos (este é dos últimos testes da fila), espera e tenta de novo. O cadastro feito aqui à mão não
  // tentava de novo, e por isso o teste só passava na segunda tentativa do CI (auditoria 8, M5).
  await cadastrarPelaTela(page, 1, 'voltar', 'Pessoa Voltar');

  await page.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: /Convites/ }).click();
  await expect(page.getByRole('heading', { name: 'Convites' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByRole('heading', { name: 'Mais' })).toBeVisible();

  await page.getByRole('link', { name: 'Premissas' }).click();
  await page.getByRole('button', { name: /Nova premissa/ }).click();
  await page.getByRole('button', { name: 'Voltar' }).click();
  // exact: depois de carregar, a tela também tem o título "Premissas cadastradas"
  await expect(page.getByRole('heading', { name: 'Premissas', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Registrar' }).click();
  await page.getByRole('button', { name: /Novo registro/ }).click();
  await expect(page.getByRole('heading', { name: 'Novo registro' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page).toHaveURL(/#\/registrar$/);
});
