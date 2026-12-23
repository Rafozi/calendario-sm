import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// Ano distante, só deste teste: uma lua de mentira faz dele "um ano com informações geradas".
const ANO = 2093;
const NOME = `${RODADA} M. Fictício`;
const doNome = () => admin.from('registros').select('data, origem').eq('titulo', `Aniversário ${NOME}`).gte('data', `${ANO}-01-01`).lte('data', `${ANO}-12-31`);

test.afterAll(async () => {
  await admin.from('aniversarios').delete().eq('nome', NOME);
  await admin.from('registros').delete().eq('titulo', `Aniversário ${NOME}`);
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('salvar um aniversário já o põe no calendário dos anos gerados; excluir tira', async ({ page }) => {
  test.setTimeout(120_000);
  const { data: tipos } = await admin.from('tipos_registro').select('id, codigo');
  const { error } = await admin.from('registros').insert({
    tipo_id: tipos!.find((t) => t.codigo === 'lua')!.id, data: `${ANO}-01-07`, titulo: `${RODADA} lua`,
    origem: 'calculado', chave_geracao: `${RODADA}lua:${ANO}-01-07`,
  });
  expect(error).toBeNull();

  await cadastrarPelaTela(page, 1, 'aniv', 'Pessoa Aniversário');
  await page.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: /Aniversários/ }).click();
  await page.getByLabel(/Nome/).fill(NOME);
  // o calendário do navegador pede uma data inteira; o ano escolhido não é guardado
  await expect(page.getByLabel(/Nome/)).toHaveAttribute('placeholder', 'M. Nome');
  await page.getByLabel('Data do aniversário').fill('1980-03-14');
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByText(/Calendário atualizado/)).toBeVisible({ timeout: 30_000 });

  const depois = await doNome();
  expect(depois.data).toEqual([{ data: `${ANO}-03-14`, origem: 'calculado' }]);

  const linha = page.locator('.lista-linhas .linha').filter({ hasText: NOME });
  await linha.getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await expect(linha).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => (await doNome()).data?.length, { timeout: 30_000 }).toBe(0);
});
