import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await limpar();
  await admin.from('premissas').delete().like('descricao', `${RODADA}%`);
});

test('editar uma premissa existente e desligar/ligar pelo interruptor da lista persistem depois de recarregar', async ({ page }) => {
  test.setTimeout(150_000);
  const descricao = `${RODADA} Casamento no sábado`;
  const editada = `${RODADA} Casamento no sábado ou domingo`;
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  const { data: criada, error } = await admin.from('premissas').insert({
    modelo: 'dia_semana', tipo_alvo_id: tipo!.id, parametros: { dias: [6] }, forca: 'preferencia', ativa: true,
    descricao, ordem: 9000 + Math.floor(Math.random() * 900),
  }).select('id').single();
  if (error) throw error;
  const noBanco = async () => {
    const r = await admin.from('premissas').select('descricao, ativa, forca, parametros, modelo, tipo_alvo_id').eq('id', criada.id).single();
    if (r.error) throw r.error;
    return r.data;
  };

  await cadastrarPelaTela(page, 1, 'editar');

  // editar: descrição, força e um dia da semana a mais
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: `Editar ${descricao}` }).click({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Editar premissa' })).toBeVisible({ timeout: 20_000 });
  const campo = page.getByLabel('Descrição');
  await expect(campo).toHaveValue(descricao, { timeout: 20_000 });
  await campo.fill(editada);
  await page.getByRole('radio', { name: 'Obrigatória' }).check();
  await page.getByRole('checkbox', { name: 'domingo', exact: true }).check();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('link', { name: `Editar ${editada}` })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('link', { name: `Editar ${descricao}`, exact: true })).toHaveCount(0);

  const depois = await noBanco();
  expect(depois.descricao).toBe(editada);
  expect(depois.forca).toBe('obrigatoria');
  expect([...(depois.parametros as { dias: number[] }).dias].sort()).toEqual([0, 6]);
  // o que não foi mexido continua igual
  expect(depois.modelo).toBe('dia_semana');
  expect(depois.tipo_alvo_id).toBe(tipo!.id);
  expect(depois.ativa).toBe(true);

  // depois de recarregar, o formulário abre com o que foi salvo
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: `Editar ${editada}` }).click({ timeout: 20_000 });
  await expect(page.getByLabel('Descrição')).toHaveValue(editada, { timeout: 20_000 });
  await expect(page.getByRole('radio', { name: 'Obrigatória' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'domingo', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // interruptor da lista: desligar
  const interruptor = page.getByRole('switch', { name: editada });
  await expect(interruptor).toBeChecked({ timeout: 20_000 });
  // o interruptor só muda depois que o banco confirma, por isso click() e não uncheck()
  await interruptor.click();
  await expect.poll(async () => (await noBanco()).ativa, { timeout: 20_000 }).toBe(false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(interruptor).not.toBeChecked({ timeout: 20_000 });

  // e ligar de novo
  await interruptor.click();
  await expect.poll(async () => (await noBanco()).ativa, { timeout: 20_000 }).toBe(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(interruptor).toBeChecked({ timeout: 20_000 });
  // desligar e ligar não mexe no resto da premissa
  expect((await noBanco()).descricao).toBe(editada);
});
