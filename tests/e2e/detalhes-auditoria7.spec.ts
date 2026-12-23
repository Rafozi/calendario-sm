import { expect, test } from '@playwright/test';
import { hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

// Detalhes de tela da auditoria 7 (item 12 da tabela de correções), no tamanho do iPhone.
test('editor no celular: ?dia= de outro mês, palavra longa, Cancelar com alterações, título em branco, convites e erros', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
  const palavra = `${RODADA}${'Wm'.repeat(70)}`; // 140 letras sem espaço
  // daqui a 40 dias: dentro do período que a Lista mostra
  const dia = somarDias(hojeBrasil(), 40);
  const { error } = await admin.from('registros').insert({
    tipo_id: tipo!.id, data: dia, titulo: palavra, descricao: `https://exemplo.test/${'a'.repeat(120)}`, status: 'confirmado', origem: 'manual',
  });
  expect(error).toBeNull();
  // um convite vencido, para a tela de Convites ter o que esconder
  await criarConvite(4, { expira_em: new Date(Date.now() - 3 * 86_400_000).toISOString() });

  await cadastrarPelaTela(page, 1, 'detalhes');
  const titulo = page.locator('header.cabecalho h1');
  const painel = page.locator('.dia-aberto');

  // ---- ?dia= de outro mês: o painel do dia não abre embaixo da grade errada
  await page.goto('#/?mes=2027-03&dia=2027-02-10', { waitUntil: 'domcontentloaded' });
  await expect(titulo).toHaveText(/Março\s+2027/, { timeout: 30_000 });
  await expect(painel).toHaveCount(0);
  // só o dia: a tela segue o mês dele
  await page.goto('#/?dia=2027-02-10', { waitUntil: 'domcontentloaded' });
  await expect(titulo).toHaveText(/Fevereiro\s+2027/, { timeout: 30_000 });
  await expect(painel.locator('h2')).toContainText('10/02');

  // ---- palavra de 140 letras sem espaço: quebra dentro da tela, no dia e na Lista
  const dentroDaTela = async (onde: string) => {
    const linha = page.locator('.registro').filter({ hasText: palavra.slice(0, 30) }).first();
    await expect(linha).toBeVisible({ timeout: 30_000 });
    const caixas = await linha.evaluate((el) => [el, ...el.querySelectorAll('.titulo, .descricao, .data')].map((e) => {
      const c = e.getBoundingClientRect();
      return { esquerda: c.left, direita: c.right };
    }));
    for (const c of caixas) {
      expect(c.esquerda, `${onde}: nada começa fora da tela`).toBeGreaterThanOrEqual(0);
      expect(c.direita, `${onde}: nada passa da borda direita`).toBeLessThanOrEqual(375 + 0.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${onde}: sem rolagem lateral`).toBe(true);
  };
  await page.goto(`#/?mes=${dia.slice(0, 7)}&dia=${dia}`, { waitUntil: 'domcontentloaded' });
  await expect(painel.locator('h2')).toContainText(`${dia.slice(8, 10)}/${dia.slice(5, 7)}`, { timeout: 30_000 });
  await dentroDaTela('painel do dia');
  await page.getByRole('link', { name: 'Lista' }).click();
  await page.getByRole('searchbox', { name: 'Buscar registro pelo nome' }).fill(RODADA);
  await dentroDaTela('Lista');

  // ---- Registrar: "Informe o título." leva o cursor ao campo
  await page.getByRole('link', { name: /^Registrar/ }).click();
  await page.getByRole('button', { name: /Novo registro/ }).click();
  const campoTitulo = page.getByLabel('Título');
  await expect(campoTitulo).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Tipo').selectOption({ label: 'Casamento' });
  await campoTitulo.fill('   ');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Informe o título.')).toBeVisible();
  await expect(campoTitulo).toBeFocused();

  // ---- Cancelar com alterações pergunta antes de sair
  await campoTitulo.fill(`${RODADA} rascunho`);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('Descartar as alterações?');
  await dialogo.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(campoTitulo).toHaveValue(`${RODADA} rascunho`);
  // o Voltar do topo também pergunta
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(dialogo).toContainText('Descartar as alterações?');
  await dialogo.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(page).toHaveURL(/#\/registrar$/, { timeout: 30_000 });
  const { data: gravados } = await admin.from('registros').select('id').eq('titulo', `${RODADA} rascunho`);
  expect(gravados).toEqual([]);

  // ---- Convites: usados e expirados só aparecem a pedido
  await page.goto('#/mais/convites', { waitUntil: 'domcontentloaded' });
  const mostrar = page.getByRole('button', { name: /^Mostrar usados e expirados \(\d+\)$/ });
  await expect(mostrar).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.etiqueta.st-expirado')).toHaveCount(0);
  await mostrar.click();
  await expect(page.locator('.etiqueta.st-expirado').first()).toBeVisible();
  await page.getByRole('button', { name: 'Esconder usados e expirados' }).click();
  await expect(page.locator('.etiqueta.st-expirado')).toHaveCount(0);

  // ---- Mais tem "Erros do app", e a tela abre
  await page.goto('#/mais', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: /Erros do app/ }).click();
  await expect(page.getByRole('heading', { name: 'Erros do app' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Algo deu errado')).toHaveCount(0);
});

test('nível parcial: a Lista termina dizendo que há datas ainda não disponíveis', async ({ page }) => {
  test.setTimeout(120_000);
  await cadastrarPelaTela(page, 4, 'detalhes-p2');
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(page.getByText(/As datas depois de .+\/\d{4} ainda não estão disponíveis para o seu perfil\./)).toBeVisible({ timeout: 30_000 });
});

test('Entrar com o servidor respondendo erro 500 não diz "Sem conexão"', async ({ page }) => {
  test.setTimeout(60_000);
  // com o cabeçalho de CORS: sem ele o navegador barra a resposta e o app vê uma falha de rede de verdade
  await page.route('**/auth/v1/token*', (rota) => (rota.request().method() === 'OPTIONS' ? rota.fallback() : rota.fulfill({
    status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ code: 500, msg: 'erro interno' }),
  })));
  await page.goto('#/entrar', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill(`${RODADA}-ninguem@exemplo.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Não foi possível entrar agora. Tente de novo em instantes.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Sem conexão/)).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
