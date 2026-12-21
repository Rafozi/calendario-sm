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

  // registro ainda não salvo: o alerta aparece, mas não há o que suspender
  await page.goto('#/registrar/novo?data=2049-01-07');
  await page.getByLabel('Tipo').selectOption({ label: 'Sessão de Escala' });
  await expect(page.getByText(/pode ser suspensa/).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Suspender', exact: true })).toHaveCount(0);

  await page.goto(`#/registrar/${escala!.id}`);
  await expect(page.getByText(/pode ser suspensa/).first()).toBeVisible({ timeout: 20_000 });
  // com a data mudada e não salva, suspender gravaria a versão antiga: pede para salvar antes
  await page.getByLabel('Data', { exact: true }).fill('2049-01-07');
  await expect(page.getByText('Salve antes de suspender.').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Suspender', exact: true })).toHaveCount(0);
  await page.getByLabel('Data', { exact: true }).fill('2049-01-08');
  // digitar e apagar a Descrição não é alteração: vazio e nulo são o mesmo, e o Suspender volta
  await page.getByLabel('Descrição').fill('rascunho');
  await expect(page.getByText('Salve antes de suspender.').first()).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Descrição').fill('');
  await expect(page.getByText('Salve antes de suspender.')).toHaveCount(0);
  // um botão só (o do alerta), e o diálogo nomeia a sessão e diz o porquê numa frase
  await expect(page.getByRole('button', { name: 'Suspender', exact: true })).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Suspender', exact: true }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByRole('heading', { name: `Suspender ${RODADA} escala de sex, 08/01?` })).toBeVisible();
  await expect(dialogo.getByText(/^Para privilegiar a Sessão de Escala Anual de 06\/01\.$/)).toBeVisible();
  await dialogo.getByRole('button', { name: /Suspender/ }).click();
  await expect(page.getByText('Sessão suspensa.')).toBeVisible({ timeout: 15_000 });
  const { data } = await admin.from('registros').select('status').eq('id', escala!.id).single();
  expect(data!.status).toBe('descartado');
});
