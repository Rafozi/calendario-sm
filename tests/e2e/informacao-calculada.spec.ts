import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('informação calculada abre só para leitura e não se cria à mão', async ({ page }) => {
  test.setTimeout(90_000);
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('codigo', 'feriado').single();
  const { data: reg, error } = await admin.from('registros').insert({
    tipo_id: tipo!.id, data: '2047-04-21', titulo: `${RODADA} feriado`, origem: 'calculado',
    chave_geracao: `${RODADA}:feriado:2047`,
  }).select('id').single();
  expect(error).toBeNull();

  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Leitura');
  await page.getByLabel('E-mail').fill(`${RODADA}-leit@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: /^Registrar/ })).toBeVisible({ timeout: 20_000 });

  await page.goto(`#/registrar/${reg!.id}`);
  await expect(page.getByRole('heading', { name: `${RODADA} feriado` })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Calculado automaticamente/)).toBeVisible();
  await expect(page.getByLabel('Título')).toHaveCount(0);
  for (const nome of ['Salvar', 'Descartar', 'Excluir']) {
    await expect(page.getByRole('button', { name: nome, exact: true })).toHaveCount(0);
  }
  // um Voltar só, no topo
  await expect(page.getByRole('button', { name: 'Voltar' })).toHaveCount(1);

  // Novo registro: tipos calculados não aparecem; descartar só pelo botão próprio
  await page.goto('#/registrar/novo');
  const tipoSel = page.getByLabel('Tipo');
  await expect(tipoSel.locator('option', { hasText: 'Sessão de Escala' }).first()).toBeAttached({ timeout: 15_000 });
  for (const nome of ['Feriado', 'Fase da Lua', 'Data Comemorativa', 'Aniversário de Mestre']) {
    await expect(tipoSel.locator('option', { hasText: new RegExp(`^${nome}$`) })).toHaveCount(0);
  }
  await expect(page.getByLabel('Status').locator('option', { hasText: 'Descartado' })).toHaveCount(0);
});
