import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

// Auditoria 7, M1 e B4: o erro de salvar e o aviso "já decidido por outra pessoa" apareciam no topo da tela, fora da
// vista de quem agia numa linha lá embaixo; e os cartões da Casal tomavam a primeira tela.
test('Pendentes no celular: cartões da Casal recolhidos; erro e aviso aparecem na barra de baixo, à vista', async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 375, height: 812 });

  const { data: escala } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  const { data: reserva } = await admin.from('premissas').select('tipo_alvo_id')
    .eq('modelo', 'recorrencia_mensal').contains('parametros', { apenasReservar: true }).limit(1).single();
  const casal = reserva!.tipo_alvo_id as string;
  // fila longa num ano distante (fica no fim da tela) e duas escolhas de Casal (um cartão por semestre)
  const fila = Array.from({ length: 24 }, (_, i) => ({
    tipo_id: escala!.id, data: `2093-${String(Math.floor(i / 2) + 1).padStart(2, '0')}-${i % 2 === 0 ? '05' : '19'}`,
    titulo: `${RODADA} fila ${String(i + 1).padStart(2, '0')}`, status: 'pendente', origem: 'motor',
  }));
  const reservas = ['2093-03-29', '2093-05-31', '2093-08-30', '2093-11-29'].map((data, i) => ({
    tipo_id: casal, data, titulo: `${RODADA} casal ${i + 1}`, status: 'pendente', origem: 'motor', chave_geracao: `${RODADA}:casal:2093:${i + 1}`,
  }));
  const { data: criados, error } = await admin.from('registros').insert([...fila, ...reservas]).select('id, titulo');
  expect(error).toBeNull();
  const idDe = (titulo: string) => criados!.find((r) => r.titulo === titulo)!.id as string;

  await cadastrarPelaTela(page, 1, 'pend-avisos');
  await page.getByRole('link', { name: /^Registrar/ }).click();
  const ultima = page.locator('.pendente-linha').filter({ hasText: `${RODADA} fila 24` });
  await expect(ultima).toHaveCount(1, { timeout: 30_000 });

  // ---- cartões da Casal: recolhidos, baixos, com a pergunta à vista; a fila aparece na primeira tela
  const cartoes = page.locator('.escolha-casal');
  const meus = cartoes.filter({ hasText: 'semestre de 2093' });
  await expect(meus).toHaveCount(2, { timeout: 30_000 });
  await expect(meus.first()).toContainText('Escolha o mês: março ou maio');
  await expect(meus.first().getByRole('button', { name: /^Março/ })).toHaveCount(0);
  for (const largura of [375, 320]) {
    await page.setViewportSize({ width: largura, height: 812 });
    for (const caixa of await meus.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(caixa, `altura do cartão recolhido em ${largura} px`).toBeLessThan(110);
    }
    // o banco de testes é compartilhado: sobras de outras rodadas podem pôr mais cartões; com até 4, a primeira
    // linha da fila tem de caber na primeira tela
    if (await cartoes.count() <= 4) {
      await page.evaluate(() => window.scrollTo(0, 0));
      const topo = await page.locator('.pendente-linha').first().evaluate((e) => e.getBoundingClientRect().top);
      expect(topo, `topo da primeira linha da fila em ${largura} px`).toBeLessThan(812 - 68);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `sem rolagem lateral em ${largura} px`).toBe(true);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  // o toque abre os meses, e a escolha continua funcionando
  await meus.first().getByRole('button', { name: /1º semestre de 2093/ }).click();
  await expect(meus.first().getByRole('button', { name: /^Março/ })).toBeVisible();
  await expect(meus.first().getByRole('button', { name: /^Maio/ })).toBeVisible();

  // ---- falha de rede numa linha lá embaixo: o erro aparece na barra de baixo, dentro da tela
  await ultima.scrollIntoViewIfNeeded();
  await context.setOffline(true);
  await ultima.getByRole('button', { name: 'Confirmar', exact: true }).click();
  const erro = page.locator('.barras-pendentes [role="alert"]');
  await expect(erro).toContainText('Sem conexão. Tente de novo quando a internet voltar.', { timeout: 10_000 });
  await expect(erro).toBeInViewport();
  await expect(ultima).toHaveCount(1); // a fila não some por causa da falha
  await context.setOffline(false);
  await erro.getByRole('button', { name: 'Fechar o aviso' }).click();
  await expect(erro).toHaveCount(0);

  // ---- outra pessoa decide a linha enquanto a fila está aberta: o aviso aparece na barra de baixo, dentro da tela
  const { error: erroOutro } = await admin.from('registros').update({ status: 'descartado' }).eq('id', idDe(`${RODADA} fila 24`));
  expect(erroOutro).toBeNull();
  await ultima.scrollIntoViewIfNeeded();
  await ultima.getByRole('button', { name: 'Confirmar', exact: true }).click();
  const aviso = page.locator('.barras-pendentes [role="status"]').filter({ hasText: 'outra pessoa' });
  await expect(aviso).toContainText('1 registro já tinha sido confirmado ou descartado por outra pessoa', { timeout: 30_000 });
  await expect(aviso).toBeInViewport();
  await expect(ultima).toHaveCount(0, { timeout: 30_000 });
  const { data: depois } = await admin.from('registros').select('status').eq('id', idDe(`${RODADA} fila 24`)).single();
  expect(depois!.status).toBe('descartado');

  // ---- no computador também: o aviso de uma ação no fim da fila fica à vista
  await aviso.getByRole('button', { name: 'Fechar o aviso' }).click();
  await expect(aviso).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  const penultima = page.locator('.pendente-linha').filter({ hasText: `${RODADA} fila 23` });
  await admin.from('registros').update({ status: 'confirmado' }).eq('id', idDe(`${RODADA} fila 23`));
  await penultima.scrollIntoViewIfNeeded();
  await penultima.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(aviso).toContainText('1 registro já tinha sido confirmado', { timeout: 30_000 });
  await expect(aviso).toBeInViewport();
});
