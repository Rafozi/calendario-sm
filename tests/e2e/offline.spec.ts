import { expect, test, type Page } from '@playwright/test';
import { RODADA, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(limpar);

/** Sem internet para o Supabase: o app continua vindo do servidor de desenvolvimento, mas a API falha. */
async function cortarApi(page: Page) {
  await page.route(/\/(auth|rest)\/v1\//, (r) => r.abort('internetdisconnected'));
}

/** Simula abrir o app no dia seguinte: o token guardado já venceu e precisa ser renovado. */
async function vencerToken(page: Page) {
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      if (!/^sb-.+-auth-token$/.test(k)) continue;
      const v = JSON.parse(localStorage.getItem(k)!);
      v.expires_at = Math.floor(Date.now() / 1000) - 3600;
      localStorage.setItem(k, JSON.stringify(v));
    }
  });
}

test('sem internet e com o token vencido, o app abre na hora com a cópia e Sair funciona', async ({ page }) => {
  test.setTimeout(90_000);
  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Offline');
  await page.getByLabel('E-mail').fill(`${RODADA}-off@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  await vencerToken(page);
  await cortarApi(page);
  const t0 = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 5_000 });
  console.log(`abertura offline com token vencido: ${Date.now() - t0} ms`);
  expect(page.url()).not.toContain('/entrar');

  // Sair sem internet sai de verdade, e continua fora depois de recarregar
  await page.goto('#/mais');
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/#\/entrar/, { timeout: 5_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/#\/entrar/, { timeout: 5_000 });
  const sessoes = await page.evaluate(() => Object.keys(localStorage).filter((k) => /^sb-.+-auth-token$|^calmr:sessao-offline$/.test(k)));
  expect(sessoes).toEqual([]);
});
