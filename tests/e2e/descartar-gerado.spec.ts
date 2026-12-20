import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('registro do Gerar: Descartar no lugar de Excluir, com diálogo e selo de pendentes', async ({ page }) => {
  test.setTimeout(90_000);
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  const { data: reg, error } = await admin.from('registros').insert({
    tipo_id: tipo!.id, data: '2047-03-02', titulo: `${RODADA} gerado`, status: 'pendente', origem: 'motor',
    chave_geracao: `${RODADA}:teste:2047`,
  }).select('id').single();
  expect(error).toBeNull();

  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Descartar');
  await page.getByLabel('E-mail').fill(`${RODADA}-desc@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();

  // selo da aba Registrar com a quantidade de pendentes
  const aba = page.getByRole('link', { name: /^Registrar, \d+ pendentes?$/ });
  await expect(aba).toBeVisible({ timeout: 20_000 });
  const antes = Number((await aba.getAttribute('aria-label'))!.match(/\d+/)![0]);

  await page.goto(`#/registrar/${reg!.id}`);
  await expect(page.getByLabel('Título')).toHaveValue(`${RODADA} gerado`, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Excluir', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Descartar', exact: true }).click();

  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialogo).toHaveCount(0);

  await page.getByRole('button', { name: 'Descartar', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(page.getByText('Registro descartado.')).toBeVisible({ timeout: 15_000 });
  const { data } = await admin.from('registros').select('status').eq('id', reg!.id).single();
  expect(data!.status).toBe('descartado');
  // O selo é recontado depois do descarte. Outros specs rodando em paralelo também criam e apagam
  // pendentes, então o número exato não é estável: basta ver que deixou de ser o de antes.
  await expect(page.getByRole('link', { name: /^Registrar/ })).not.toHaveAccessibleName(`Registrar, ${antes} pendente${antes === 1 ? '' : 's'}`, { timeout: 15_000 });
});
