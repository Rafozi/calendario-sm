import { expect, test } from '@playwright/test';
import { limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

// o app lê app_config inteira numa consulta (`select=chave,valor`): a resposta de mentira é a lista de linhas
const configDoBanco = (linhas: Record<string, string>) =>
  JSON.stringify(Object.entries(linhas).map(([chave, valor]) => ({ chave, valor })));
const BANCO_ATRASADO = 'O banco ainda não recebeu a última atualização. Avise o administrador.';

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
    body: configDoBanco({ versao_minima: '9999', versao_banco: '9999', ultimo_backup: new Date().toISOString() }),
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

test('banco atrás do app (falta a migração): o editor é avisado e o Gerar fica bloqueado; quem só visualiza não vê nada', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await cadastrarPelaTela(page, 1, 'banco-atras');
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  const gerar = page.getByRole('button', { name: /^Gerar \d{4}$/ });
  // o banco de testes está em dia com o app: sem aviso
  await expect(gerar).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText(BANCO_ATRASADO)).toHaveCount(0);

  // o banco responde uma versão menor do que a que este app espera
  const atrasado = configDoBanco({ versao_minima: '1', versao_banco: '1', ultimo_backup: new Date().toISOString() });
  await page.route('**/rest/v1/app_config*', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: atrasado }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText(BANCO_ATRASADO)).toBeVisible({ timeout: 20_000 });
  await expect(gerar).toBeDisabled({ timeout: 20_000 });
  // acompanha o editor nas outras telas
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(page.getByText(BANCO_ATRASADO)).toBeVisible();

  // banco anterior à migração 23 (sem a linha versao_banco): mesmo aviso
  await page.unroute('**/rest/v1/app_config*');
  await page.route('**/rest/v1/app_config*', (rota) => rota.fulfill({
    status: 200, contentType: 'application/json', body: configDoBanco({ versao_minima: '1' }),
  }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText(BANCO_ATRASADO)).toBeVisible({ timeout: 20_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // quem só visualiza: o mesmo banco atrasado não mostra aviso nenhum
  const contexto = await browser.newContext();
  const visitante = await contexto.newPage();
  await visitante.route('**/rest/v1/app_config*', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: atrasado }));
  await cadastrarPelaTela(visitante, 2, 'banco-atras-v');
  await visitante.getByRole('link', { name: 'Lista' }).click();
  await expect(visitante.getByRole('heading', { name: 'Lista' })).toBeVisible({ timeout: 20_000 });
  await expect(visitante.getByText(BANCO_ATRASADO)).toHaveCount(0);
  await visitante.unrouteAll({ behavior: 'ignoreErrors' });
  await contexto.close();
});
