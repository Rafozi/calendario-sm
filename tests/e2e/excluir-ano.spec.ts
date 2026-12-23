import { expect, test } from '@playwright/test';
import { anoDePlanejamento } from '../../src/dominio/datas';
import { admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

const ANO = 2045;
test.afterAll(async () => {
  await admin.from('registros').delete().gte('data', `${ANO}-01-01`).lte('data', `${ANO}-12-31`).not('chave_geracao', 'is', null);
  await limpar();
});

test('gera um ano com Escalas confirmadas e depois exclui o ano', async ({ page }) => {
  test.setTimeout(120_000);
  await cadastrarPelaTela(page, 1, 'ano', 'Pessoa Ano');

  await page.getByRole('link', { name: 'Premissas' }).click();
  for (let a = anoDePlanejamento(); a < ANO; a++) await page.getByRole('button', { name: 'Próximo ano' }).click();
  await page.getByRole('button', { name: `Gerar ${ANO}`, exact: true }).click();
  await expect(page.getByText(/sessões criadas \(\d+ já confirmadas/)).toBeVisible({ timeout: 60_000 });

  const { data: escalas } = await admin.from('registros').select('status, tipos_registro!inner(nome)')
    .gte('data', `${ANO}-01-01`).lte('data', `${ANO}-12-31`).in('tipos_registro.nome', ['Sessão de Escala', 'Sessão de Escala Anual']);
  expect(escalas!.length).toBeGreaterThan(20);
  expect(new Set(escalas!.map((r) => r.status))).toEqual(new Set(['confirmado']));

  await page.getByRole('button', { name: `Excluir ${ANO}` }).click();
  // diálogo do app: foco começa em Cancelar; o botão vermelho diz quantos registros saem
  const dialogo = page.getByRole('dialog', { name: new RegExp(`Excluir o que o Gerar criou em ${ANO}`) });
  await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialogo.getByRole('button', { name: /^Excluir \d+ registros$/ }).click();
  await expect(page.getByText(new RegExp(`registros de ${ANO} excluídos`))).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: `Excluir ${ANO}` })).toHaveCount(0);
  const { count } = await admin.from('registros').select('id', { count: 'exact', head: true })
    .gte('data', `${ANO}-01-01`).lte('data', `${ANO}-12-31`).not('chave_geracao', 'is', null);
  expect(count).toBe(0);
});
