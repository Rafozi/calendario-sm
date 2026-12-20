import { expect, test, type Page } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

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

  // um registro na Lista, para conferir que o conteúdo (não só a aba) aparece sem internet
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão Extra (irmandade)').single();
  const amanha = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const titulo = `${RODADA} offline`;
  const { error } = await admin.from('registros').insert({ tipo_id: tipo!.id, data: amanha, titulo, status: 'confirmado' });
  expect(error).toBeNull();
  await page.goto('#/lista');
  await expect(page.getByText(titulo)).toBeVisible({ timeout: 20_000 }); // guarda a cópia da Lista

  await vencerToken(page);
  await cortarApi(page);
  const t0 = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 5_000 });
  console.log(`abertura offline com token vencido: ${Date.now() - t0} ms`);
  expect(page.url()).not.toContain('/entrar');
  // o conteúdo vem da cópia do aparelho na hora, sem esperar a rede falhar (antes: 7 a 32 s)
  await expect(page.getByText(titulo)).toBeVisible({ timeout: 5_000 });
  console.log(`conteúdo da Lista offline com token vencido: ${Date.now() - t0} ms`);

  // Sair sem internet sai de verdade, e continua fora depois de recarregar
  await page.goto('#/mais');
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/#\/entrar/, { timeout: 5_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/#\/entrar/, { timeout: 5_000 });
  const sessoes = await page.evaluate(() => Object.keys(localStorage).filter((k) => /^sb-.+-auth-token$|^calmr:sessao-offline$/.test(k)));
  expect(sessoes).toEqual([]);
});
