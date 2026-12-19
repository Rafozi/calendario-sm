import { expect, test } from '@playwright/test';
import { RODADA, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(limpar);

// Requer passkeys ligadas no projeto Supabase de desenvolvimento
// (RP ID `localhost`, origem `http://localhost:5173`). Enquanto estiverem
// desligadas, o teste é pulado com aviso em vez de falhar.
test.beforeAll(async () => {
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/passkeys/authentication/options`, {
    method: 'POST', body: '{}',
    headers: { apikey: process.env.SUPABASE_ANON_KEY!, 'Content-Type': 'application/json' },
  });
  const corpo = await r.json().catch(() => ({}));
  test.skip(corpo.error_code === 'passkey_disabled',
    'Passkeys desligadas no Supabase de desenvolvimento (Authentication → Passkeys).');
});

test('ativa a biometria pela oferta e entra com ela', async ({ page }) => {
  test.setTimeout(90_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true } });

  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa E2E Biometria');
  await page.getByLabel('E-mail').fill(`${RODADA}-biometria@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  // Oferta no topo do Calendário
  await expect(page.getByText('Entrar mais rápido? Ative o Face ID ou a digital neste aparelho.')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Ativar', exact: true }).click();
  await expect(page.getByText('Entrar mais rápido?')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.oferta-biometria .erro')).toHaveCount(0);

  // Minha conta mostra o aparelho
  await page.goto('#/conta', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.aparelhos li')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText(/ativada em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();

  // Sai e entra com a biometria
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/#\/entrar/, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Entrar com biometria' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });
});
