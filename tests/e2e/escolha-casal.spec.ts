import { expect, test } from '@playwright/test';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('semestre com dois 5º sábados: escolher o mês da Sessão de Casal confirma um, descarta o outro e dá para desfazer', async ({ page }) => {
  test.setTimeout(90_000);
  // a tela acha a Casal pela premissa que só reserva datas (não pelo nome do tipo): o teste usa o mesmo caminho
  const { data: reserva } = await admin.from('premissas').select('tipo_alvo_id')
    .eq('modelo', 'recorrencia_mensal').contains('parametros', { apenasReservar: true }).limit(1).single();
  const tipo = { id: reserva!.tipo_alvo_id as string };
  // 2047: março e junho têm 5 sábados (30/03 e 29/06), os dois no 1º semestre
  const { data: regs, error } = await admin.from('registros').insert([
    { tipo_id: tipo!.id, data: '2047-03-30', titulo: `${RODADA} casal março`, status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}:casal:2047:1` },
    { tipo_id: tipo!.id, data: '2047-06-29', titulo: `${RODADA} casal junho`, status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}:casal:2047:2` },
  ]).select('id, data');
  expect(error).toBeNull();
  const marco = regs!.find((r) => r.data === '2047-03-30')!.id;
  const junho = regs!.find((r) => r.data === '2047-06-29')!.id;

  const convite = await criarConvite(1);
  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Nome').fill('Pessoa Casal');
  await page.getByLabel('E-mail').fill(`${RODADA}-casal@exemplo.test`);
  await page.getByLabel(/Senha/).fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('link', { name: /^Registrar/ })).toBeVisible({ timeout: 20_000 });

  await page.goto('#/registrar');
  const cartao = page.locator('.escolha-casal', { hasText: '1º semestre de 2047' });
  await expect(cartao).toBeVisible({ timeout: 15_000 });
  // as reservas que estão no cartão não aparecem na fila comum (nem entram em "Confirmar o mês")
  await expect(page.locator('.pendente-linha', { hasText: `${RODADA} casal` })).toHaveCount(0);
  // o cartão abre recolhido (uma linha por semestre): o toque mostra os meses
  await expect(cartao.getByRole('button', { name: /^Março/ })).toHaveCount(0);
  await expect(cartao).toContainText('Escolha o mês: março ou junho');
  await cartao.getByRole('button', { name: /1º semestre de 2047/ }).click();
  await cartao.getByRole('button', { name: /^Março/ }).click();

  await expect(page.getByText('Casal em sáb, 30/03')).toBeVisible({ timeout: 15_000 });
  const status = async (id: string) => (await admin.from('registros').select('status').eq('id', id).single()).data!.status;
  expect(await status(marco)).toBe('confirmado');
  expect(await status(junho)).toBe('descartado');
  await expect(cartao).toHaveCount(0);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect.poll(() => status(marco), { timeout: 15_000 }).toBe('pendente');
  // o Desfazer volta as duas partes uma depois da outra
  await expect.poll(() => status(junho), { timeout: 15_000 }).toBe('pendente');
  await expect(cartao).toBeVisible({ timeout: 15_000 });
});
