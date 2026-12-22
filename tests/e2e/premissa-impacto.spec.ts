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

test('regra mudada com dois anos gerados: painel por ano que não some, interruptor no lugar, Refazer com prévia e saldo', async ({ page }) => {
  test.setTimeout(420_000);
  // tamanho de celular: os botões do painel têm de caber na primeira tela
  await page.setViewportSize({ width: 375, height: 812 });
  const descricao = `${RODADA} Casamento só no sábado (impacto)`;
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  const { data: premissa, error: erroPremissa } = await admin.from('premissas').insert({
    modelo: 'dia_semana', tipo_alvo_id: tipo!.id, parametros: { dias: [6] }, forca: 'obrigatoria', ativa: true,
    descricao, ordem: 9000 + Math.floor(Math.random() * 900),
  }).select('id').single();
  if (erroPremissa) throw erroPremissa;

  // o ano "já gerado": uma sugestão pendente e uma sessão confirmada do Gerar, mais um registro lançado à mão,
  // todos em sábados (sem alerta com a regra como está). E o ano anterior também gerado, com uma sugestão pendente.
  const primeiroSabadoDeMarco = (ano: number) => {
    let d = `${ano}-03-01`;
    while (diaDaSemana(d) !== 6) d = somarDias(d, 1);
    return d;
  };
  const sabado = primeiroSabadoDeMarco(ANO);
  const linha = (nome: string, data: string, extra: Record<string, unknown>) => ({
    tipo_id: tipo!.id, data, titulo: `${RODADA} casamento ${nome}`, ...extra,
  });
  const { data: criados, error: erroRegistros } = await admin.from('registros').insert([
    linha('pendente', sabado, { status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}imp:${ANO}:1` }),
    linha('confirmado', somarDias(sabado, 7), { status: 'confirmado', origem: 'motor', chave_geracao: `${RODADA}imp:${ANO}:2` }),
    linha('manual', somarDias(sabado, 14), { status: 'confirmado', origem: 'manual' }),
    linha('vizinho', primeiroSabadoDeMarco(ANO - 1), { status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}imp:${ANO - 1}:1` }),
  ]).select('id, titulo');
  if (erroRegistros) throw erroRegistros;
  const idDe = (nome: string) => criados.find((r) => r.titulo === `${RODADA} casamento ${nome}`)!.id as string;
  const noBanco = async () => {
    const r = await admin.from('registros').select('titulo, status, data').like('titulo', `${RODADA} casamento %`).order('titulo');
    if (r.error) throw r.error;
    return r.data;
  };
  const antes = await noBanco();
  expect(antes).toHaveLength(4);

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

  // Cancelar com alterações pergunta antes de jogar fora
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const descartar = page.getByRole('dialog', { name: 'Descartar as alterações?' });
  await expect(descartar).toBeVisible();
  await descartar.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page.getByRole('checkbox', { name: 'domingo', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  // a lista abre no mesmo ano, com o painel: um bloco para cada ano gerado que a regra afeta
  const painel = page.getByRole('region', { name: 'Impacto da mudança' });
  const anoNaTela = page.locator('.cabecalho .ano-nav strong');
  const blocoDoAno = painel.getByRole('region', { name: `Impacto em ${ANO}` });
  const blocoVizinho = painel.getByRole('region', { name: `Impacto em ${ANO - 1}` });
  await expect(painel).toBeVisible({ timeout: 30_000 });
  await expect(anoNaTela).toHaveText(String(ANO));
  await expect(painel).toContainText(`Ela cria alertas em ${ANO - 1} e ${ANO}. Decida um ano de cada vez.`);
  await expect(painel).toContainText('Regra mudada só vale para o que ainda não foi gerado.');
  await expect(blocoVizinho).toContainText(`1 registro de ${ANO - 1} passa a ter alerta com ela.`);
  await expect(blocoVizinho.locator(`a[href="#/registrar/${idDe('vizinho')}"]`)).toContainText('Casamento');
  await expect(blocoDoAno).toContainText(`3 registros de ${ANO} passam a ter alerta com ela.`);
  await expect(blocoDoAno.getByRole('heading', { name: 'Sugestões pendentes (1)' })).toBeVisible();
  await expect(blocoDoAno.getByRole('heading', { name: 'Confirmados: ajuste à mão se quiser (2)' })).toBeVisible();
  for (const nome of ['pendente', 'confirmado', 'manual']) {
    await expect(blocoDoAno.locator(`a[href="#/registrar/${idDe(nome)}"]`)).toContainText('Casamento');
  }
  await expect(blocoDoAno.getByText(/deveria ser em domingo/).first()).toBeVisible();
  // em 375 px a primeira decisão (os botões do primeiro bloco) cabe na primeira tela, sem rolar
  const manterVizinho = painel.getByRole('button', { name: `Manter ${ANO - 1} como está` });
  const caixa = (await manterVizinho.boundingBox())!;
  expect(caixa.y + caixa.height).toBeLessThan(812);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // tocar num registro da lista do painel e voltar: o painel, o ano e a escolha continuam lá
  await blocoDoAno.locator(`a[href="#/registrar/${idDe('confirmado')}"]`).click();
  await expect(page.getByRole('heading', { name: 'Editar registro' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(painel).toBeVisible({ timeout: 30_000 });
  await expect(anoNaTela).toHaveText(String(ANO));
  await expect(blocoVizinho).toBeVisible();
  await expect(blocoDoAno).toContainText(`3 registros de ${ANO} passam a ter alerta com ela.`);
  // recarregar a página também não perde a decisão pendente
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(painel).toBeVisible({ timeout: 30_000 });
  await expect(anoNaTela).toHaveText(String(ANO));

  // manter um ano de cada vez: o outro bloco continua; no fim o painel fecha, nada muda no banco
  await manterVizinho.click();
  await expect(blocoVizinho).toHaveCount(0);
  await expect(blocoDoAno).toBeVisible();
  await painel.getByRole('button', { name: 'Manter como está' }).click();
  await expect(painel).toHaveCount(0);
  expect(await noBanco()).toEqual(antes);
  await expect(page.getByRole('heading', { name: new RegExp(`^Alertas de ${ANO}`) })).toBeVisible();

  // desligar a regra pelo interruptor: a lista não vira "Carregando…", a linha não sai do lugar e o aviso
  // aparece junto dela (a mudança não cria alerta em nenhum dos dois anos)
  const interruptor = page.getByRole('switch', { name: descricao });
  const linhaDaRegra = page.locator(`[data-premissa="${premissa.id}"]`);
  await interruptor.scrollIntoViewIfNeeded();
  const topo = async () => (await linhaDaRegra.boundingBox())!.y;
  let antesDoToque = await topo();
  await page.evaluate(() => {
    const w = window as unknown as { viuCarregando: boolean };
    w.viuCarregando = false;
    new MutationObserver(() => { if (document.querySelector('p.carregando')) w.viuCarregando = true; })
      .observe(document.body, { childList: true, subtree: true });
  });
  await interruptor.click();
  await expect(interruptor).not.toBeChecked();
  await expect(linhaDaRegra.getByText(`Regra salva. Nenhum registro de ${ANO - 1} e ${ANO} entra em conflito com ela.`)).toBeVisible({ timeout: 30_000 });
  expect(Math.abs((await topo()) - antesDoToque)).toBeLessThanOrEqual(3);
  await expect(painel).toHaveCount(0);
  const { data: regra } = await admin.from('premissas').select('ativa, parametros').eq('id', premissa.id).single();
  expect(regra).toEqual({ ativa: false, parametros: { dias: [0] } });

  // ligar de novo: o painel volta lá em cima, e a linha tocada continua onde estava, com o caminho até ele
  antesDoToque = await topo();
  await interruptor.click();
  await expect(interruptor).toBeChecked();
  await expect(linhaDaRegra.getByText(`Regra salva. Ela cria alertas em ${ANO - 1} e ${ANO}.`)).toBeVisible({ timeout: 30_000 });
  await expect(painel).toHaveCount(1);
  expect(Math.abs((await topo()) - antesDoToque)).toBeLessThanOrEqual(3);
  await expect(linhaDaRegra).toBeInViewport();
  expect(await page.evaluate(() => (window as unknown as { viuCarregando: boolean }).viuCarregando)).toBe(false);
  await linhaDaRegra.getByRole('button', { name: 'Ver o impacto' }).click();
  await expect(painel.getByRole('heading', { name: 'Impacto da mudança' })).toBeInViewport();

  // refazer o ano da tela: sem regra que gere Casamento, a prévia avisa que o resultado é pior antes de aplicar
  await painel.getByRole('button', { name: `Refazer as sugestões pendentes de ${ANO}` }).click();
  const dialogo = page.getByRole('dialog', { name: `O resultado previsto para ${ANO} é pior. Refazer mesmo assim?` });
  await expect(dialogo).toBeVisible({ timeout: 120_000 });
  await expect(dialogo).toContainText('Nada que está confirmado, lançado à mão ou descartado é alterado.');
  await expect(dialogo).toContainText('Em 1 sugestão não dá para saber se a data foi escolhida à mão');
  await expect(dialogo).toContainText('Resultado previsto:');
  await expect(dialogo).toContainText('Casamento: 3 antes, 2 depois.');
  await expect(dialogo).toContainText(`Atenção: pelo previsto, ${ANO} fica pior do que está`);
  await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  // desistir não mexe em nada
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(blocoDoAno).toBeVisible();
  expect(await noBanco()).toEqual(antes);

  // agora de verdade
  await painel.getByRole('button', { name: `Refazer as sugestões pendentes de ${ANO}` }).click();
  await expect(dialogo).toBeVisible({ timeout: 120_000 });
  await dialogo.getByRole('button', { name: 'Refazer mesmo assim', exact: true }).click();
  const saldo = page.locator('.retorno-refazer');
  await expect(saldo).toContainText(`Refazer de ${ANO} concluído: 1 sugestão saiu e o Gerar criou`, { timeout: 180_000 });
  await expect(saldo).toContainText('Casamento: 3 antes, 2 depois.');
  await expect(saldo).toContainText(new RegExp(`Alertas obrigatórios em ${ANO}: (\\d+ antes, \\d+ depois|\\d+, antes e depois)\\.`));
  await expect(saldo).not.toContainText('só vale para o que ainda não foi gerado');
  await expect(page.getByText(/refeitas? com a regra nova/)).toHaveCount(0);
  // o Gerar do ano rodou depois da remoção
  await expect(page.getByText(/sessões criadas \(\d+ já confirmadas/)).toBeVisible();
  // o ano refeito sai do painel; o vizinho continua esperando a decisão
  await expect(blocoDoAno).toHaveCount(0);
  await expect(blocoVizinho).toBeVisible();

  // só a sugestão pendente do ano refeito saiu, de verdade (não ficou descartada); confirmado, manual e a do vizinho intactos
  expect(await noBanco()).toEqual(antes.filter((r) => r.titulo !== `${RODADA} casamento pendente`));
  const { data: resto } = await admin.from('registros').select('id').eq('chave_geracao', `${RODADA}imp:${ANO}:1`);
  expect(resto).toEqual([]);

  await painel.getByRole('button', { name: 'Manter como está' }).click();
  await expect(painel).toHaveCount(0);
});
