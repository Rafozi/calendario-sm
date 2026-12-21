import { expect, test } from '@playwright/test';
import { anoDePlanejamento, diaDaSemana, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// ano só deste teste: o "Refazer" roda o Gerar do ano inteiro, e a limpeza apaga tudo o que o Gerar criou nele
const ANO = 2053;

test.afterAll(async () => {
  await admin.from('registros').delete().gte('data', `${ANO}-01-01`).lte('data', `${ANO}-12-31`).not('chave_geracao', 'is', null);
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await admin.from('premissas').delete().like('descricao', `${RODADA}%`);
  await limpar();
});

test('regra mudada em ano já gerado: painel de impacto, manter como está e refazer as sugestões pendentes', async ({ page }) => {
  test.setTimeout(300_000);
  const descricao = `${RODADA} Casamento só no sábado (impacto)`;
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  const { data: premissa, error: erroPremissa } = await admin.from('premissas').insert({
    modelo: 'dia_semana', tipo_alvo_id: tipo!.id, parametros: { dias: [6] }, forca: 'obrigatoria', ativa: true,
    descricao, ordem: 9000 + Math.floor(Math.random() * 900),
  }).select('id').single();
  if (erroPremissa) throw erroPremissa;

  // o ano "já gerado": uma sugestão pendente e uma sessão confirmada do Gerar, mais um registro lançado à mão,
  // todos em sábados (sem alerta com a regra como está)
  let sabado = `${ANO}-03-01`;
  while (diaDaSemana(sabado) !== 6) sabado = somarDias(sabado, 1);
  const linha = (nome: string, semanas: number, extra: Record<string, unknown>) => ({
    tipo_id: tipo!.id, data: somarDias(sabado, 7 * semanas), titulo: `${RODADA} casamento ${nome}`, ...extra,
  });
  const { data: criados, error: erroRegistros } = await admin.from('registros').insert([
    linha('pendente', 0, { status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}imp:${ANO}:1` }),
    linha('confirmado', 1, { status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}imp:${ANO}:2` }),
    linha('manual', 2, { status: 'confirmado', origem: 'manual' }),
  ]).select('id, titulo');
  if (erroRegistros) throw erroRegistros;
  const idDe = (nome: string) => criados.find((r) => r.titulo === `${RODADA} casamento ${nome}`)!.id as string;
  const noBanco = async () => {
    const r = await admin.from('registros').select('titulo, status, data').like('titulo', `${RODADA} casamento %`).order('titulo');
    if (r.error) throw r.error;
    return r.data;
  };
  const antes = await noBanco();
  expect(antes).toHaveLength(3);

  await cadastrarPelaTela(page, 1, 'impacto');

  // editar a regra olhando o ano gerado: de sábado para domingo
  await page.goto('#/premissas', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: `Editar ${descricao}` }).click({ timeout: 20_000 });
  await expect(page.getByLabel('Descrição')).toHaveValue(descricao, { timeout: 20_000 });
  for (let a = anoDePlanejamento(); a < ANO; a++) await page.getByRole('button', { name: 'Próximo ano' }).click();
  await expect(page.getByRole('heading', { name: `Prévia em ${ANO}` })).toBeVisible();
  await expect(page.getByText(`Esta premissa não geraria alertas em ${ANO}.`)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('checkbox', { name: 'sábado', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'domingo', exact: true }).check();
  await expect(page.getByText(`Esta premissa geraria 3 alertas em ${ANO}.`)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  // a lista abre no mesmo ano, com o painel
  const painel = page.getByRole('region', { name: 'Impacto da mudança' });
  await expect(painel).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.cabecalho .ano-nav strong')).toHaveText(String(ANO));
  await expect(painel).toContainText(`3 registros de ${ANO} passam a ter alerta com ela.`);
  await expect(painel).toContainText('Regra mudada só vale para o que ainda não foi gerado.');
  await expect(painel.getByRole('heading', { name: 'Sugestões pendentes (1)' })).toBeVisible();
  await expect(painel.getByRole('heading', { name: 'Confirmados: ajuste à mão se quiser (2)' })).toBeVisible();
  for (const nome of ['pendente', 'confirmado', 'manual']) {
    await expect(painel.locator(`a[href="#/registrar/${idDe(nome)}"]`)).toContainText('Casamento');
  }
  await expect(painel.getByText(/deveria ser em domingo/).first()).toBeVisible();

  // manter: o painel fecha, nada muda no banco e os alertas ficam na lista de alertas do ano
  await painel.getByRole('button', { name: 'Manter como está' }).click();
  await expect(painel).toHaveCount(0);
  expect(await noBanco()).toEqual(antes);
  await expect(page.getByRole('heading', { name: new RegExp(`^Alertas de ${ANO}`) })).toBeVisible();

  // desligar a regra não cria alerta: só o aviso curto
  const interruptor = page.getByRole('switch', { name: descricao });
  await interruptor.click();
  await expect(page.getByText(`Regra salva. Nenhum registro de ${ANO} entra em conflito com ela.`)).toBeVisible({ timeout: 30_000 });
  await expect(painel).toHaveCount(0);
  const { data: regra } = await admin.from('premissas').select('ativa, parametros').eq('id', premissa.id).single();
  expect(regra).toEqual({ ativa: false, parametros: { dias: [0] } });

  // ligar de novo: o painel volta; agora refazer
  await interruptor.click();
  await expect(painel).toBeVisible({ timeout: 30_000 });
  await expect(painel).toContainText(`3 registros de ${ANO} passam a ter alerta com ela.`);
  await painel.getByRole('button', { name: 'Refazer as sugestões pendentes' }).click();
  const dialogo = page.getByRole('dialog', { name: `Refazer 1 sugestão pendente de ${ANO}?` });
  await expect(dialogo).toContainText('2 registros confirmados ou lançados à mão ficam como estão.');
  await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialogo.getByRole('button', { name: 'Refazer 1 sugestão', exact: true }).click();
  await expect(page.getByText('1 sugestão refeita com a regra nova.')).toBeVisible({ timeout: 120_000 });
  await expect(painel).toHaveCount(0);
  // o Gerar do ano rodou depois da remoção
  await expect(page.getByText(/sessões criadas \(\d+ já confirmadas/)).toBeVisible();

  // só a sugestão pendente saiu, de verdade (não ficou descartada); confirmado e manual intactos
  expect(await noBanco()).toEqual(antes.filter((r) => r.titulo !== `${RODADA} casamento pendente`));
  const { data: resto } = await admin.from('registros').select('id').eq('chave_geracao', `${RODADA}imp:${ANO}:1`);
  expect(resto).toEqual([]);
});
