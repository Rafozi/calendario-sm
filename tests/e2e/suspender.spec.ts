import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('Escala a 2 dias da Escala Anual pode ser suspensa pelo formulário', async ({ page }) => {
  test.setTimeout(90_000);
  const { data: tipos } = await admin.from('tipos_registro').select('id, nome')
    .in('nome', ['Sessão de Escala', 'Sessão de Escala Anual']);
  const id = (nome: string) => tipos!.find((t) => t.nome === nome)!.id;
  const { error: e1 } = await admin.from('registros').insert({
    tipo_id: id('Sessão de Escala Anual'), data: '2049-01-06', titulo: `${RODADA} anual`, status: 'confirmado',
  });
  expect(e1).toBeNull();
  const { data: escala, error: e2 } = await admin.from('registros').insert({
    tipo_id: id('Sessão de Escala'), data: '2049-01-08', titulo: `${RODADA} escala`, status: 'confirmado',
  }).select('id').single();
  expect(e2).toBeNull();

  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Suspender');
  await page.getByLabel('E-mail').fill(`${RODADA}-susp@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });

  await page.goto(`#/registrar/${escala!.id}`);
  await expect(page.getByText(/pode ser suspensa/).first()).toBeVisible({ timeout: 20_000 });
  // um botão só (o do alerta), e o diálogo traz o motivo do próprio alerta
  await expect(page.getByRole('button', { name: 'Suspender', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Suspender', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Suspender/ }).click();
  await expect(page.getByText('Sessão suspensa.')).toBeVisible({ timeout: 15_000 });
  const { data } = await admin.from('registros').select('status').eq('id', escala!.id).single();
  expect(data!.status).toBe('descartado');
});
