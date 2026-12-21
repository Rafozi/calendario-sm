import { expect, test } from '@playwright/test';
import { limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

// o supabase-js pede uma linha só de duas formas, conforme a versão: lista de 1 item ou objeto
const comoPediu = (aceita: string | undefined, linha: unknown) =>
  JSON.stringify(aceita?.includes('vnd.pgrst.object') ? linha : [linha]);

test('banco exige versão maior: aparece o aviso e o Gerar fica bloqueado; sem a exigência, volta ao normal', async ({ page }) => {
  test.setTimeout(120_000);
  await cadastrarPelaTela(page, 1, 'versao');

  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  const gerar = page.getByRole('button', { name: /^Gerar \d{4}$/ });
  await expect(gerar).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText('Há uma versão nova do app')).toHaveCount(0);

  // o banco passa a exigir uma versão que este app não tem
  await page.route('**/rest/v1/app_config*', (rota) => rota.fulfill({
    status: 200, contentType: 'application/json',
    body: comoPediu(rota.request().headers().accept, { valor: '9999' }),
  }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Há uma versão nova do app').first()).toBeVisible({ timeout: 20_000 });
  await expect(gerar).toBeDisabled({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Atualizar', exact: true }).first()).toBeVisible();

  // o aviso acompanha a pessoa nas outras telas (não é só de Premissas)
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(page.getByText('Há uma versão nova do app').first()).toBeVisible();

  // banco fora do ar ao conferir a versão: não bloqueia ninguém
  await page.unroute('**/rest/v1/app_config*');
  await page.route('**/rest/v1/app_config*', (rota) => rota.abort());
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(gerar).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText('Há uma versão nova do app')).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('premissa de um modelo que este app não conhece bloqueia o Gerar', async ({ page }) => {
  test.setTimeout(120_000);
  await cadastrarPelaTela(page, 1, 'modelo');

  // a lista de premissas chega com uma regra de um app mais novo
  await page.route('**/rest/v1/premissas*', async (rota) => {
    if (rota.request().method() !== 'GET') return rota.continue();
    const resposta = await rota.fetch();
    const linhas = await resposta.json();
    if (!Array.isArray(linhas)) return rota.fulfill({ response: resposta });
    linhas.push({ id: '00000000-0000-4000-8000-00000000f001', modelo: 'modelo_do_futuro', tipo_alvo_id: null,
      parametros: {}, forca: 'obrigatoria', ativa: true, descricao: 'Regra de um app mais novo', ordem: 9999 });
    await rota.fulfill({ response: resposta, json: linhas });
  });
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Regra de um app mais novo')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /^Gerar \d{4}$/ })).toBeDisabled();
  await expect(page.getByText(/versão nova do app/).first()).toBeVisible();
  // a tela continua de pé: nada de "Algo deu errado"
  await expect(page.getByText('Algo deu errado')).toHaveCount(0);
  // a tela pode estar buscando as premissas de novo quando o teste acaba
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
