import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('o Calendário volta do formulário no mesmo mês e com o mesmo dia aberto; a Lista guarda a busca', async ({ page }) => {
  test.setTimeout(110_000);
  await cadastrarPelaTela(page, 1, 'volta');

  // dois meses à frente, dia 15
  const titulo = page.locator('header.cabecalho h1');
  const mesDeHoje = await titulo.innerText();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(titulo).not.toHaveText(mesDeHoje);
  const mesSeguinte = await titulo.innerText();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(titulo).not.toHaveText(mesSeguinte);
  const mes = await titulo.innerText();
  await page.locator('.grade .dia:not(.fora)').nth(14).click();
  const dia = page.locator('.dia-aberto h2');
  await expect(dia).toContainText(', 15/');
  const diaAberto = await dia.innerText();
  await expect(page).toHaveURL(/[?&]mes=\d{4}-\d{2}/);
  await expect(page).toHaveURL(/[?&]dia=\d{4}-\d{2}-15/);

  // Cancelar volta para o mesmo mês e o mesmo dia
  await page.getByRole('button', { name: 'Novo registro neste dia' }).click();
  await expect(page.getByRole('heading', { name: 'Novo registro' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(titulo).toHaveText(mes, { timeout: 30_000 });
  await expect(dia).toHaveText(diaAberto);

  // Salvar também, e o registro novo aparece no dia que ficou aberto
  const nome = `${RODADA} volta`;
  await page.getByRole('button', { name: 'Novo registro neste dia' }).click();
  await page.getByLabel('Tipo').selectOption({ label: 'Casamento' });
  await page.getByLabel('Título').fill(nome);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Registro criado.')).toBeVisible({ timeout: 30_000 });
  await expect(titulo).toHaveText(mes);
  await expect(dia).toHaveText(diaAberto);
  await expect(page.locator('.dia-aberto').getByText(nome)).toBeVisible({ timeout: 30_000 });

  // abrir o registro do dia e voltar pelo Voltar da tela: idem
  await page.locator('.dia-aberto').getByText(nome).click();
  await expect(page.getByLabel('Título')).toHaveValue(nome, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(titulo).toHaveText(mes, { timeout: 30_000 });
  await expect(dia).toHaveText(diaAberto);

  // recarregar a página mantém; a aba Calendário leva ao mês de hoje
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(titulo).toHaveText(mes, { timeout: 30_000 });
  await expect(dia).toHaveText(diaAberto);
  await page.getByRole('link', { name: 'Calendário' }).click();
  await expect(titulo).toHaveText(mesDeHoje);
  await expect(page.locator('.dia-aberto')).toHaveCount(0);

  // busca com o tipo do registro escondido nos filtros: o filtro é ajustado e o registro aparece no dia
  await page.getByRole('button', { name: /Filtros/ }).click();
  // a caixa fica escondida atrás do rótulo (etiqueta colorida): o toque é no rótulo
  await page.getByRole('group', { name: 'Tipos de registro' }).locator('label').filter({ hasText: /^\s*Casamento\s*$/ }).click();
  await expect(page.getByRole('group', { name: 'Tipos de registro' }).getByLabel('Casamento', { exact: true })).not.toBeChecked();
  await expect(page.locator('.dia-aberto').getByText(nome)).toHaveCount(0);
  // abrir a busca fecha os filtros (no computador eles não têm o botão Pronto)
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByLabel('Buscar registro pelo nome').fill(nome);
  await page.getByRole('button', { name: new RegExp(nome) }).click({ timeout: 30_000 });
  await expect(titulo).toHaveText(mes);
  await expect(page.locator('.dia-aberto').getByText(nome)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Nada marcado neste dia.')).toHaveCount(0);

  // Lista: a busca digitada continua lá ao abrir um registro e voltar
  await page.getByRole('link', { name: 'Lista' }).click();
  const busca = page.getByRole('searchbox', { name: 'Buscar registro pelo nome' });
  await busca.fill(nome);
  await expect(page.locator('.lista-linhas').getByText(nome)).toBeVisible({ timeout: 30_000 });
  await page.locator('.lista-linhas').getByText(nome).click();
  await expect(page.getByLabel('Título')).toHaveValue(nome, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(busca).toHaveValue(nome, { timeout: 30_000 });
  await expect(page.locator('.lista-linhas').getByText(nome)).toBeVisible({ timeout: 30_000 });
  // chegar pela aba começa do zero
  await page.getByRole('link', { name: 'Calendário' }).click();
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(busca).toHaveValue('');
});
