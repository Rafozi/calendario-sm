import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// Agenda fictícia, em 2052, com a rodada nos títulos: nada daqui se mistura com dados de verdade.
const SESSAO = '2052-03-07';
const ARQUIVO = `${RODADA}-agenda.csv`;
const CSV = [
  'data;titulo;jeito;hora;descricao',
  `07/03/2052;${RODADA} Encontro de exemplo;evento;09:00;Linha fictícia`,
  `20/04/2052;${RODADA} Aniversário do Núcleo Exemplo;informação;;`,
  `10/05/2052;${RODADA} JÁ GRAVADO  ANTES;evento;;`,
  `31/02/2052;${RODADA} Data impossível;evento;;`,
].join('\r\n');

test.use({ viewport: { width: 375, height: 740 } });

test.afterAll(async () => {
  // apagar o lote apaga os registros dele; o resto sai pelo título
  await admin.from('lotes_importacao').delete().like('arquivo_nome', `${RODADA}%`);
  await limpar();
});

test('importar a agenda regional por CSV: prévia com duplicado e alerta, gravar, ver no calendário e desfazer', async ({ page }) => {
  test.setTimeout(120_000);
  const { data: tipos } = await admin.from('tipos_registro').select('id, nome, codigo');
  const escala = tipos!.find((t) => t.nome === 'Sessão de Escala')!.id;
  const regional = tipos!.find((t) => t.codigo === 'regional')!.id;
  const { error } = await admin.from('registros').insert([
    { tipo_id: escala, data: SESSAO, titulo: `${RODADA} Sessão de Escala`, status: 'confirmado', origem: 'manual' },
    { tipo_id: regional, data: '2052-05-10', titulo: `${RODADA} Já gravado antes`, status: 'confirmado', origem: 'regional' },
  ]);
  expect(error).toBeNull();

  await cadastrarPelaTela(page, 1, 'importar');
  await page.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: 'Importar regional' }).click();
  await expect(page.getByRole('heading', { name: 'Importar regional' })).toBeVisible();

  await page.getByLabel('Arquivo da planilha').setInputFiles({ name: ARQUIVO, mimeType: 'text/csv', buffer: Buffer.from(`\uFEFF${CSV}`, 'utf8') });

  // prévia: 2 novas, 1 que já existe, 1 inválida
  await expect(page.getByText('2 linhas serão gravadas')).toBeVisible({ timeout: 20_000 });
  const previa = page.locator('.previa-importacao');
  await expect(previa.locator('.linha-previa')).toHaveCount(4);
  await expect(previa.locator('.linha-previa.ja_existe')).toContainText('Já existe, será pulado');
  await expect(previa.locator('.linha-previa.invalida')).toContainText('Não entra: data que não existe');
  // alerta: a sessão já lançada no dia do evento, com link para o dia
  const alertas = page.locator('.alertas-importacao');
  await expect(alertas).toContainText('1 sessão do núcleo fica com alerta', { timeout: 20_000 });
  await expect(alertas).toContainText(`Sessão de Escala em 07/03: mesmo dia do evento regional "${RODADA} Encontro de exemplo"`);
  await expect(alertas.getByRole('link', { name: /Ver o dia .*07\/03\/2052/ })).toHaveAttribute('href', `#/?dia=${SESSAO}`);

  // cabe no celular estreito, sem rolar para o lado
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 375, height: 740 });

  // gravar
  await page.getByRole('button', { name: 'Gravar 2 registros' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('Gravar 2 registros regionais?');
  await dialogo.getByRole('button', { name: 'Gravar', exact: true }).click();
  const saldo = page.locator('.resultado-importacao');
  await expect(saldo).toContainText('2 gravados', { timeout: 20_000 });
  await expect(saldo).toContainText('1 pulado');
  await expect(saldo).toContainText('1 linha ficou de fora');

  const { data: lotes } = await admin.from('lotes_importacao').select('id, quantidade').eq('arquivo_nome', ARQUIVO);
  expect(lotes).toHaveLength(1);
  expect(lotes![0].quantidade).toBe(2);
  const gravados = async () => (await admin.from('registros').select('titulo, origem, status').eq('lote_id', lotes![0].id).order('data')).data;
  expect(await gravados()).toEqual([
    { titulo: `${RODADA} Encontro de exemplo`, origem: 'regional', status: 'confirmado' },
    { titulo: `${RODADA} Aniversário do Núcleo Exemplo`, origem: 'regional', status: null },
  ]);

  // no calendário: o dia abre com o evento regional ao lado da sessão
  await saldo.getByRole('link', { name: 'Ver no calendário' }).click();
  await expect(page.getByRole('heading', { name: /Março\s*2052/ })).toBeVisible({ timeout: 20_000 });
  const dia = page.locator('.dia-aberto');
  await expect(dia).toContainText(`${RODADA} Encontro de exemplo`, { timeout: 20_000 });
  await expect(dia).toContainText(`${RODADA} Sessão de Escala`);

  // o registro regional abre na tela normal de registro, com Salvar e Excluir
  // `^`: a alça de mudar a ordem do dia ("Mudar a ordem de …") também tem o título no nome
  await dia.getByRole('button', { name: new RegExp(`^${RODADA} Encontro de exemplo`) }).click();
  await expect(page.getByRole('heading', { name: 'Editar registro' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Veio da agenda regional (importado).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Excluir' })).toBeVisible();
  await expect(page.locator('.alerta.obrigatoria').filter({ hasText: 'mesmo dia do evento regional' })).toBeVisible({ timeout: 20_000 });

  // reimportar a mesma planilha: nada novo
  await page.goto('#/mais/importar-regional');
  await page.getByLabel('Arquivo da planilha').setInputFiles({ name: ARQUIVO, mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') });
  await expect(page.getByText('0 linhas serão gravadas')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.linha-previa.ja_existe')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Gravar 0 registros' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // desfazer o lote
  const lote = page.locator('.lotes-importacao .linha', { hasText: ARQUIVO });
  await expect(lote).toContainText('2 registros');
  await lote.getByRole('button', { name: 'Desfazer lote' }).click();
  await expect(dialogo).toContainText('2 registros regionais saem do calendário');
  await dialogo.getByRole('button', { name: 'Excluir 2 registros' }).click();
  await expect(lote).toHaveCount(0, { timeout: 20_000 });
  expect(await gravados()).toEqual([]);
  expect((await admin.from('lotes_importacao').select('id').eq('arquivo_nome', ARQUIVO)).data).toEqual([]);
  // o que já estava no calendário antes da planilha continua
  expect((await admin.from('registros').select('titulo').like('titulo', `${RODADA}%`).order('data')).data!.map((r) => r.titulo))
    .toEqual([`${RODADA} Sessão de Escala`, `${RODADA} Já gravado antes`]);
});
