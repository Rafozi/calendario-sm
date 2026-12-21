import { expect, test, type Page } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

const COLUNAS = 'tipo_id, data, hora, titulo, descricao, status, atualizado_em';

/** Sem formulário: nada para preencher, nem Salvar, nem Excluir. */
async function semFormulario(page: Page) {
  await expect(page.locator('form')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Salvar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0);
  await expect(page.getByLabel('Título')).toHaveCount(0);
}

test('falha ao abrir um registro não mostra o formulário e não deixa gravar por cima dele', async ({ page }) => {
  test.setTimeout(180_000);
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  const { data: criado, error } = await admin.from('registros').insert({
    tipo_id: tipo!.id, data: '2079-03-03', titulo: `${RODADA} carga`, descricao: 'descrição original', status: 'confirmado',
  }).select(`id, ${COLUNAS}`).single();
  expect(error).toBeNull();
  const id = criado!.id as string;
  const noBanco = async () => (await admin.from('registros').select(COLUNAS).eq('id', id).single()).data;
  const antes = await noBanco();

  await cadastrarPelaTela(page, 1, 'carga');

  // 1) a busca deste registro falha (rede instável): só a mensagem, "Tentar de novo" e Voltar
  const soEsteRegistro = (url: URL) => url.pathname.endsWith('/rest/v1/registros') && url.search.includes(`id=eq.${id}`);
  await page.route(soEsteRegistro, (r) => r.abort('internetdisconnected'));
  await page.goto(`#/registrar/${id}`);
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível abrir o registro' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Registro não encontrado.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voltar' })).toBeVisible();
  await semFormulario(page);
  expect(await noBanco()).toEqual(antes);

  // "Tentar de novo" com a rede de volta abre o registro certo
  await page.unroute(soEsteRegistro);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByLabel('Título')).toHaveValue(`${RODADA} carga`, { timeout: 30_000 });
  await expect(page.getByLabel('Descrição')).toHaveValue('descrição original');
  await expect(page.getByRole('button', { name: 'Excluir' })).toBeVisible();

  // 2) a lista de tipos falha: também não há formulário (antes, esse erro liberava a tela vazia)
  const soTipos = (url: URL) => url.pathname.endsWith('/rest/v1/tipos_registro');
  await page.route(soTipos, (r) => r.abort('internetdisconnected'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível abrir o registro' })).toBeVisible({ timeout: 30_000 });
  await semFormulario(page);
  await page.unroute(soTipos);
  expect(await noBanco()).toEqual(antes);

  // 3) registro que não existe e id que não é id: "não encontrado", sem "Tentar de novo" e sem formulário
  for (const outro of ['00000000-0000-4000-8000-000000000000', 'abc']) {
    await page.goto(`#/registrar/${outro}`);
    await expect(page.getByRole('alert').filter({ hasText: 'Registro não encontrado.' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Voltar' })).toBeVisible();
    await semFormulario(page);
  }

  // 4) título só com espaços: a mensagem diz o que falta, e nada é gravado
  await page.goto(`#/registrar/${id}`);
  await expect(page.getByLabel('Título')).toHaveValue(`${RODADA} carga`, { timeout: 30_000 });
  await page.getByLabel('Título').fill('   ');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o título.' })).toBeVisible();
  expect(await noBanco()).toEqual(antes);
});
