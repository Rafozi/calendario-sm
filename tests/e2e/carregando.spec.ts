import { expect, test } from '@playwright/test';
import { RODADA, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(limpar);

test('Lista e Convites mostram Carregando enquanto buscam, e erro quando falha', async ({ page }) => {
  test.setTimeout(90_000);
  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Carregando');
  await page.getByLabel('E-mail').fill(`${RODADA}-carr@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  // segura a resposta dos registros para ver o "Carregando…"
  let soltar!: () => void;
  const segurar = new Promise<void>((r) => { soltar = r; });
  await page.route('**/rest/v1/registros*', async (rota) => { await segurar; await rota.continue(); });
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(page.getByText('Carregando…')).toBeVisible();
  await expect(page.getByText(/Nenhum registro/)).toHaveCount(0);
  soltar();
  await expect(page.getByText('Carregando…')).toHaveCount(0, { timeout: 15_000 });
  await page.unroute('**/rest/v1/registros*');

  // Convites com falha na busca: mensagem de erro e "Tentar de novo"
  await page.route('**/rest/v1/convites*', (rota) => rota.abort());
  await page.goto('#/mais/convites');
  await expect(page.getByText('Não foi possível carregar os convites.', { exact: false })).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/rest/v1/convites*');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Não foi possível carregar os convites.', { exact: false })).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Gerar convite' }).click();
  await expect(page.getByText('Convite gerado.')).toBeVisible({ timeout: 15_000 });
});

const TELAS = [
  { rota: '#/mais/usuarios', tabela: 'usuarios', falha: 'Não foi possível carregar os usuários.', pronto: 'Pessoa Mais' },
  { rota: '#/mais/niveis', tabela: 'niveis', falha: 'Não foi possível carregar os níveis.', pronto: 'Ver eventos não confirmados' },
  { rota: '#/mais/tipos', tabela: 'tipos_registro', falha: 'Não foi possível carregar os tipos.', pronto: 'Sessão de Escala' },
  { rota: '#/mais/aniversarios', tabela: 'aniversarios', falha: 'Não foi possível carregar os aniversários.', pronto: null },
];

test('telas de Mais: erro com "Tentar de novo" e depois os dados', async ({ page }) => {
  test.setTimeout(120_000);
  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Mais');
  await page.getByLabel('E-mail').fill(`${RODADA}-mais@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  for (const t of TELAS) {
    const padrao = `**/rest/v1/${t.tabela}?*`;
    await page.route(padrao, (rota) => rota.abort());
    await page.goto(t.rota);
    await expect(page.getByText(t.falha), t.rota).toBeVisible({ timeout: 20_000 });
    await page.unroute(padrao);
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText(t.falha), t.rota).toHaveCount(0, { timeout: 15_000 });
    if (t.pronto) await expect(page.getByText(t.pronto).first(), t.rota).toBeVisible();
  }
});
