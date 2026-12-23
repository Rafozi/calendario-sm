import { expect, test } from '@playwright/test';
import { NOMES_MESES, deISO, formatarDataCurta, hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('busca pelo nome (sem acento) e abre o dia no calendário', async ({ page }) => {
  const data = somarDias(hojeBrasil(), 75);
  const { data: t } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  await admin.from('registros').insert({ tipo_id: t!.id, data, titulo: `${RODADA} Sessão Única` });
  await cadastrarPelaTela(page, 1, 'busca', 'Pessoa Busca');

  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByLabel('Buscar registro pelo nome').fill(`${RODADA} sessao unica`);
  const achado = page.getByRole('button', { name: new RegExp(`${RODADA} Sessão Única`) });
  await expect(achado).toBeVisible({ timeout: 20_000 });
  await achado.click();

  const { ano, mes } = deISO(data);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${NOMES_MESES[mes - 1]} ${ano}`);
  await expect(page.getByRole('heading', { name: formatarDataCurta(data) })).toBeVisible();
  await expect(page.locator(".dia-aberto").getByText(`${RODADA} Sessão Única`)).toBeVisible();
});

test('busca na Lista filtra pelo nome dentro do período escolhido', async ({ page }) => {
  const { data: t } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  await admin.from('registros').insert([
    { tipo_id: t!.id, data: somarDias(hojeBrasil(), 20), titulo: `${RODADA} Lista Alvo` },
    { tipo_id: t!.id, data: somarDias(hojeBrasil(), 21), titulo: `${RODADA} Lista Outro` },
  ]);
  await cadastrarPelaTela(page, 2, 'lista', 'Pessoa Lista');
  await page.getByRole('link', { name: 'Lista' }).click({ timeout: 20_000 });

  await expect(page.getByText(`${RODADA} Lista Outro`)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Buscar registro pelo nome').fill(`${RODADA} lista ALVO`);
  await expect(page.getByText(`${RODADA} Lista Alvo`)).toBeVisible();
  await expect(page.getByText(`${RODADA} Lista Outro`)).toHaveCount(0);

  await page.getByRole('button', { name: 'Anteriores', exact: true }).click();
  await expect(page.getByText(/Nada encontrado para .* nos anteriores/)).toBeVisible();
  await page.getByRole('button', { name: 'Procurar nos próximos' }).click();
  await expect(page.getByText(`${RODADA} Lista Alvo`)).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(page.getByText(`${RODADA} Lista Outro`)).toBeVisible();
});
