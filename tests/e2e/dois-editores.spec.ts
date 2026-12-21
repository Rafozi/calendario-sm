import { expect, test } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(async () => {
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

test('dois editores: a fila velha não ressuscita o descartado, e o registro excluído ou alterado pelo outro é avisado', async ({ browser }) => {
  test.setTimeout(300_000);
  const { data: tipos } = await admin.from('tipos_registro').select('id, nome').in('nome', ['Sessão de Escala', 'Casamento']);
  const tipo = (nome: string) => tipos!.find((t) => t.nome === nome)!.id;
  const X = `${RODADA} dois X`; const Y = `${RODADA} dois Y`;
  const { data: criados, error } = await admin.from('registros').insert([
    // mês distante e só desta rodada: "Confirmar o mês" não toca em registro de outro teste
    { tipo_id: tipo('Sessão de Escala'), data: '2087-08-02', titulo: X, status: 'pendente', origem: 'motor' },
    { tipo_id: tipo('Sessão de Escala'), data: '2087-08-16', titulo: Y, status: 'pendente', origem: 'motor' },
    { tipo_id: tipo('Casamento'), data: '2087-09-06', titulo: `${RODADA} dois excluir`, status: 'confirmado', origem: 'manual' },
    { tipo_id: tipo('Casamento'), data: '2087-09-13', titulo: `${RODADA} dois alterar`, status: 'confirmado', origem: 'manual' },
  ]).select('id, titulo');
  expect(error).toBeNull();
  const id = (titulo: string) => criados!.find((r) => r.titulo === titulo)!.id as string;
  const status = async (titulo: string) => (await admin.from('registros').select('status').eq('id', id(titulo)).single()).data!.status;

  const contextoA = await browser.newContext();
  const contextoB = await browser.newContext();
  const a = await contextoA.newPage();
  const b = await contextoB.newPage();
  await cadastrarPelaTela(a, 1, 'dois-a');
  await cadastrarPelaTela(b, 1, 'dois-b');

  // ---- Pendentes: A abre a fila; B descarta X; A, com a fila velha, confirma o mês
  await a.getByRole('link', { name: 'Registrar' }).click();
  const linhaXemA = a.locator('.pendente-linha').filter({ hasText: X });
  await expect(linhaXemA).toBeVisible({ timeout: 30_000 });

  await b.getByRole('link', { name: 'Registrar' }).click();
  const linhaXemB = b.locator('.pendente-linha').filter({ hasText: X });
  await expect(linhaXemB).toBeVisible({ timeout: 30_000 });
  await linhaXemB.getByRole('button', { name: 'Descartar', exact: true }).click();
  await b.getByRole('dialog').getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(linhaXemB).toHaveCount(0, { timeout: 30_000 });
  expect(await status(X)).toBe('descartado');

  const mes = a.locator('.grupo-mes').filter({ hasText: X });
  await mes.getByRole('button', { name: 'Confirmar o mês' }).click();
  await expect(a.getByText(/1 registro já tinha sido confirmado ou descartado por outra pessoa/)).toBeVisible({ timeout: 30_000 });
  // o aviso fica na barra de baixo, à vista de quem agiu no meio da fila (auditoria 7), e não no topo da tela
  await expect(a.locator('.barras-pendentes [role="status"]').filter({ hasText: 'outra pessoa' })).toBeInViewport();
  await expect(linhaXemA).toHaveCount(0);
  expect(await status(X)).toBe('descartado'); // não voltou como confirmado
  expect(await status(Y)).toBe('confirmado');
  // o Desfazer só fala do que esta ação mudou, e só desfaz isso
  await expect(a.locator('.barra-selecao.desfazer')).toContainText('1 confirmado');
  await a.getByRole('button', { name: 'Desfazer' }).click();
  await expect(a.locator('.pendente-linha').filter({ hasText: Y })).toBeVisible({ timeout: 30_000 });
  expect(await status(Y)).toBe('pendente');
  expect(await status(X)).toBe('descartado');

  // ---- Registro excluído pelo outro: A abre, B exclui, A salva
  const excluir = `${RODADA} dois excluir`;
  await a.goto(`#/registrar/${id(excluir)}`);
  await expect(a.getByLabel('Título')).toHaveValue(excluir, { timeout: 30_000 });
  await b.goto(`#/registrar/${id(excluir)}`);
  await expect(b.getByLabel('Título')).toHaveValue(excluir, { timeout: 30_000 });
  await b.getByRole('button', { name: 'Excluir' }).click();
  await b.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(b.getByText('Registro excluído.')).toBeVisible({ timeout: 30_000 });

  await a.getByLabel('Título').fill(`${excluir} editado`);
  await a.getByRole('button', { name: 'Salvar' }).click();
  await expect(a.getByText(/Este registro foi excluído por outra pessoa/)).toBeVisible({ timeout: 30_000 });
  await expect(a.getByRole('button', { name: 'Sobrescrever' })).toHaveCount(0);
  await expect(a.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  await expect(a.getByRole('button', { name: 'Excluir' })).toHaveCount(0);
  const { data: sumiu } = await admin.from('registros').select('id').eq('id', id(excluir));
  expect(sumiu).toEqual([]); // salvar não recriou o registro
  await a.getByRole('button', { name: 'Fechar' }).click();
  await expect(a.getByLabel('Título')).toHaveCount(0, { timeout: 30_000 });

  // ---- Registro alterado pelo outro: Recarregar é a ação principal, Sobrescrever a secundária
  const alterar = `${RODADA} dois alterar`;
  await a.goto(`#/registrar/${id(alterar)}`);
  await expect(a.getByLabel('Título')).toHaveValue(alterar, { timeout: 30_000 });
  await b.goto(`#/registrar/${id(alterar)}`);
  await expect(b.getByLabel('Título')).toHaveValue(alterar, { timeout: 30_000 });
  await b.getByLabel('Título').fill(`${alterar} por B`);
  await b.getByRole('button', { name: 'Salvar' }).click();
  await expect(b.getByText('Registro salvo.')).toBeVisible({ timeout: 30_000 });

  await a.getByLabel('Título').fill(`${alterar} por A`);
  await a.getByRole('button', { name: 'Salvar' }).click();
  await expect(a.getByText(/Este registro foi alterado por outra pessoa/)).toBeVisible({ timeout: 30_000 });
  const titulo = async () => (await admin.from('registros').select('titulo').eq('id', id(alterar)).single()).data!.titulo;
  expect(await titulo()).toBe(`${alterar} por B`);
  await expect(a.getByRole('button', { name: 'Recarregar' })).not.toHaveClass(/secundario/);
  await expect(a.getByRole('button', { name: 'Sobrescrever' })).toHaveClass(/secundario/);
  // Recarregar traz a versão do outro, sem gravar nada
  await a.getByRole('button', { name: 'Recarregar' }).click();
  await expect(a.getByLabel('Título')).toHaveValue(`${alterar} por B`, { timeout: 30_000 });
  await expect(a.getByText(/alterado por outra pessoa/)).toHaveCount(0);
  expect(await titulo()).toBe(`${alterar} por B`);

  // de novo, agora escolhendo Sobrescrever: grava a versão de A
  await b.goto(`#/registrar/${id(alterar)}`);
  await expect(b.getByLabel('Título')).toHaveValue(`${alterar} por B`, { timeout: 30_000 });
  await b.getByLabel('Título').fill(`${alterar} por B 2`);
  await b.getByRole('button', { name: 'Salvar' }).click();
  await expect(b.getByText('Registro salvo.')).toBeVisible({ timeout: 30_000 });
  await a.getByLabel('Título').fill(`${alterar} por A`);
  await a.getByRole('button', { name: 'Salvar' }).click();
  await a.getByRole('button', { name: 'Sobrescrever' }).click({ timeout: 30_000 });
  await expect(a.getByText('Registro salvo.')).toBeVisible({ timeout: 30_000 });
  expect(await titulo()).toBe(`${alterar} por A`);

  await contextoA.close();
  await contextoB.close();
});
