import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await limpar();
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
});

test('confirmar e descartar pendentes na caixa do Registrar', async ({ page }) => {
  test.setTimeout(90_000);
  const { data: t, error } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  if (error) throw error;
  const tituloA = `${RODADA} pendente A`;
  const tituloB = `${RODADA} pendente B`;
  const { error: erroInsert } = await admin.from('registros').insert([
    { tipo_id: t!.id, data: '2031-02-01', titulo: tituloA, status: 'pendente', origem: 'motor' },
    { tipo_id: t!.id, data: '2031-02-15', titulo: tituloB, status: 'pendente', origem: 'motor' },
  ]);
  if (erroInsert) throw erroInsert;
  const convite = await criarConvite(1);

  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa E2E Pendentes');
  await page.getByLabel('E-mail').fill(`${RODADA}-pendentes@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  await page.getByRole('link', { name: 'Registrar' }).click();
  const linhaA = page.locator('.pendente-linha').filter({ hasText: tituloA });
  const linhaB = page.locator('.pendente-linha').filter({ hasText: tituloB });
  await expect(linhaA).toBeVisible({ timeout: 20_000 });

  await linhaA.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(linhaA).toHaveCount(0, { timeout: 20_000 });

  await linhaB.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Descartar selecionados (1)' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText(tituloB);
  await dialogo.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(linhaB).toHaveCount(0, { timeout: 20_000 });

  const { data: regs, error: erroSel } = await admin
    .from('registros').select('titulo, status').like('titulo', `${RODADA} pendente%`);
  if (erroSel) throw erroSel;
  const status = Object.fromEntries((regs ?? []).map((r) => [r.titulo, r.status]));
  expect(status[tituloA]).toBe('confirmado');
  expect(status[tituloB]).toBe('descartado');
});
