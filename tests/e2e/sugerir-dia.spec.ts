import { expect, test, type Page } from '@playwright/test';
import { anoDePlanejamento, diaDaSemana, formatarDataCurta, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// ano só deste teste, longe dos outros: nada gerado nele
const ANO = 2061;

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await admin.from('premissas').delete().like('descricao', `${RODADA}%`);
  await limpar();
});

/** Regra "Casamento só no sábado" e um Casamento numa sexta: o alerta que o teste resolve. */
async function prepararAlerta(): Promise<{ descricao: string; id: string; sexta: string }> {
  const descricao = `${RODADA} Casamento só no sábado (sugerir)`;
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  const { error: e1 } = await admin.from('premissas').insert({
    modelo: 'dia_semana', tipo_alvo_id: tipo!.id, parametros: { dias: [6] }, forca: 'obrigatoria', ativa: true,
    descricao, ordem: 9000 + Math.floor(Math.random() * 900),
  });
  if (e1) throw e1;
  let sexta = `${ANO}-03-01`;
  while (diaDaSemana(sexta) !== 5) sexta = somarDias(sexta, 1);
  const { data: reg, error: e2 } = await admin.from('registros').insert({
    tipo_id: tipo!.id, data: sexta, titulo: `${RODADA} casamento`, status: 'confirmado',
  }).select('id').single();
  if (e2) throw e2;
  return { descricao, id: reg!.id, sexta };
}

async function abrirAlertasDoAno(page: Page, descricao: string) {
  await page.goto('#/premissas');
  await expect(page.getByRole('heading', { name: 'Premissas cadastradas' })).toBeVisible({ timeout: 20_000 });
  for (let a = anoDePlanejamento(); a < ANO; a++) await page.getByRole('button', { name: 'Próximo ano' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^Alertas de ${ANO}`) })).toBeVisible({ timeout: 20_000 });
  const grupo = page.locator('.grupo-tipo', { has: page.getByRole('heading', { name: descricao }) });
  await expect(grupo).toBeVisible({ timeout: 20_000 });
  return grupo;
}

test('alerta em Premissas: Sugerir outro dia, mover e o alerta some', async ({ page }) => {
  test.setTimeout(180_000);
  const { descricao, id, sexta } = await prepararAlerta();
  await cadastrarPelaTela(page, 1, 'sugerir');
  const grupo = await abrirAlertasDoAno(page, descricao);
  const alerta = grupo.locator('li.alerta');
  await expect(alerta).toHaveCount(1);

  await alerta.getByRole('button', { name: 'Sugerir outro dia' }).click();
  const opcoes = alerta.getByRole('button', { name: /^Mover para / });
  await expect(opcoes).toHaveCount(3);
  // o sábado seguinte e o anterior, os mais perto, sem alerta novo
  const sabado = somarDias(sexta, 1);
  await expect(opcoes.first()).toHaveText(`Mover para ${formatarDataCurta(sabado)}`);
  await expect(alerta.getByText(`${formatarDataCurta(sabado)} — resolve; sem alerta novo`)).toBeVisible();
  await expect(alerta.getByRole('link', { name: 'Escolher outra data' })).toHaveAttribute('href', `#/registrar/${id}`);

  await opcoes.first().click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByRole('heading', {
    name: `Mover "${RODADA} casamento" de ${formatarDataCurta(sexta)} para ${formatarDataCurta(sabado)}?`,
  })).toBeVisible();
  await dialogo.getByRole('button', { name: 'Mover' }).click();
  await expect(page.getByText(`"${RODADA} casamento" foi para ${formatarDataCurta(sabado)}.`)).toBeVisible({ timeout: 20_000 });
  await expect(grupo).toHaveCount(0);

  const { data } = await admin.from('registros').select('data, status, origem').eq('id', id).single();
  expect(data).toEqual({ data: sabado, status: 'confirmado', origem: 'manual' });
});
