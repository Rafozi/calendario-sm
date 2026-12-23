import { expect, test, type Page } from '@playwright/test';
import { formatarDataCurta } from '../../src/dominio/datas';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// Mudar um registro de dia arrastando (pedido do dono, 23/12/2026). Ano distante, só deste teste (dados fictícios).
const MES = '2089-05';
const DIA_A = '2089-05-10';
const DESTINO_A = '2089-05-17';
const DIA_B = '2089-05-24';
const DESTINO_B = '2089-05-26';
const A = `${RODADA} mover A`;
const B1 = `${RODADA} mover B1`;
const B2 = `${RODADA} mover B2`;
const ids: Record<string, string> = {};

test.beforeAll(async () => {
  await admin.from('ordem_do_dia').delete().in('data', [DIA_A, DESTINO_A, DIA_B, DESTINO_B]);
  const { data: tipos } = await admin.from('tipos_registro').select('id, nome');
  const casamento = tipos!.find((t) => t.nome === 'Casamento')!.id;
  const { data, error } = await admin.from('registros').insert([
    // com a data dentro da descrição, como o Gerar grava: ela acompanha a mudança de dia
    { tipo_id: casamento, data: DIA_A, titulo: A, status: 'confirmado', descricao: `Casamento em ${formatarDataCurta(DIA_A)}: combinado.` },
    { tipo_id: casamento, data: DIA_B, titulo: B1, status: 'confirmado' },
    { tipo_id: casamento, data: DIA_B, titulo: B2, status: 'pendente' },
  ]).select('id, titulo');
  if (error) throw error;
  for (const r of data!) ids[r.titulo] = r.id;
});

test.afterAll(async () => {
  await admin.from('ordem_do_dia').delete().in('data', [DIA_A, DESTINO_A, DIA_B, DESTINO_B]);
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

const celula = (page: Page, data: string) => page.locator(`.grade [data-dia="${data}"]`);
const titulosDoDia = (page: Page) => page.locator('.dia-aberto .registro .titulo');
const dataNoBanco = async (titulo: string) =>
  (await admin.from('registros').select('data, status, titulo').eq('id', ids[titulo]).single()).data;

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('arrastar o chip para outro dia, confirmar, e a data fica gravada', async ({ page }) => {
    test.setTimeout(120_000);
    await cadastrarPelaTela(page, 1, 'mover-desk');
    await page.goto(`#/?mes=${MES}&dia=${DIA_A}`, { waitUntil: 'domcontentloaded' });
    const chip = celula(page, DIA_A).locator('.chip', { hasText: A });
    // as premissas do ano chegam depois da grade: aí o chip passa a arrastar
    await expect(chip).toHaveClass(/arrastavel/, { timeout: 30_000 });

    const a = (await chip.boundingBox())!;
    const b = (await celula(page, DESTINO_A).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
    await expect(celula(page, DESTINO_A)).toHaveClass(/sob-ponteiro/);
    await expect(page.locator('.fantasma-arrasto')).toContainText(A);
    // dia limpo: rótulo neutro, sem marca na célula
    await expect(page.locator('.fantasma-arrasto')).toContainText('sem alerta novo');
    await expect(celula(page, DESTINO_A)).not.toHaveClass(/alvo-(obrigatorio|preferencia|bloqueado)/);
    await page.mouse.up();

    const dialogo = page.getByRole('dialog');
    await expect(dialogo.getByRole('heading', {
      name: `Mover "${A}" de ${formatarDataCurta(DIA_A)} para ${formatarDataCurta(DESTINO_A)}?`,
    })).toBeVisible();
    await dialogo.getByRole('button', { name: /^Mover/ }).click();
    await expect(page.getByText(`"${A}" foi para ${formatarDataCurta(DESTINO_A)}.`)).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(new RegExp(`dia=${DESTINO_A}`));
    await expect(titulosDoDia(page)).toHaveText([A], { timeout: 20_000 });
    expect(await dataNoBanco(A)).toEqual({ data: DESTINO_A, status: 'confirmado', titulo: A });
    // a descrição passou a dizer a data nova, sem "movido de … para …"
    const { data: movido } = await admin.from('registros').select('descricao').eq('id', ids[A]).single();
    expect(movido!.descricao).toBe(`Casamento em ${formatarDataCurta(DESTINO_A)}: combinado.`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(celula(page, DESTINO_A).locator('.chip', { hasText: A })).toBeVisible({ timeout: 30_000 });
    await expect(celula(page, DIA_A).locator('.chip', { hasText: A })).toHaveCount(0);
  });
});

test.describe('celular (375 px, toque)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  /** Um dedo de verdade (eventos de toque do Chromium): encosta, desliza em passos e solta. */
  async function arrastarComDedo(page: Page, de: { x: number; y: number }, ate: { x: number; y: number }, soltar = true) {
    const cdp = await page.context().newCDPSession(page);
    const ponto = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: ponto(de.x, de.y) });
    for (let i = 1; i <= 15; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: ponto(de.x + ((ate.x - de.x) * i) / 15, de.y + ((ate.y - de.y) * i) / 15),
      });
    }
    if (soltar) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return cdp;
  }
  const centro = async (l: ReturnType<Page['locator']>) => {
    const c = (await l.boundingBox())!;
    return { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  };

  test('reordenar na lista continua; arrastar a alça até uma célula muda de dia', async ({ page }) => {
    test.setTimeout(150_000);
    await cadastrarPelaTela(page, 1, 'mover-cel');
    await page.goto(`#/?mes=${MES}&dia=${DIA_B}`, { waitUntil: 'domcontentloaded' });
    await expect(titulosDoDia(page)).toHaveText([B1, B2], { timeout: 30_000 });
    await expect(page.locator('.dia-aberto button.mudar-dia')).toHaveCount(2, { timeout: 30_000 });
    // sem rolagem lateral
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    // 1) dentro da lista a alça continua reordenando
    const alcaB1 = page.getByRole('button', { name: `Mudar a ordem de ${B1}, 1º de 2` });
    const alcaB2 = page.getByRole('button', { name: `Mudar a ordem de ${B2}, 2º de 2` });
    const fim = await alcaB2.boundingBox();
    await arrastarComDedo(page, await centro(alcaB1), { x: fim!.x + fim!.width / 2, y: fim!.y + fim!.height - 4 });
    await expect(titulosDoDia(page)).toHaveText([B2, B1]);
    await expect.poll(async () => {
      const { data } = await admin.from('ordem_do_dia').select('ids').eq('data', DIA_B).maybeSingle();
      return data?.ids?.[0] ?? null;
    }, { timeout: 15_000 }).toBe(ids[B2]);

    // 2) para fora da lista, sobre a grade: muda de dia
    const alca = page.getByRole('button', { name: `Mudar a ordem de ${B1}, 2º de 2` });
    // a barra de navegação do celular cobre o pé da tela: rola um pouco, para a alça e a célula ficarem à vista
    await page.evaluate(() => window.scrollBy(0, 220));
    await arrastarComDedo(page, await centro(alca), await centro(celula(page, DESTINO_B)));
    const dialogo = page.getByRole('dialog');
    await expect(dialogo.getByRole('heading', {
      name: `Mover "${B1}" de ${formatarDataCurta(DIA_B)} para ${formatarDataCurta(DESTINO_B)}?`,
    })).toBeVisible({ timeout: 10_000 });
    await dialogo.getByRole('button', { name: /^Mover/ }).click();
    await expect(page).toHaveURL(new RegExp(`dia=${DESTINO_B}`), { timeout: 20_000 });
    await expect(titulosDoDia(page)).toHaveText([B1], { timeout: 20_000 });
    expect(await dataNoBanco(B1)).toEqual({ data: DESTINO_B, status: 'confirmado', titulo: B1 });

    // recarregar: a nova data continua; o dia de origem ficou só com o outro
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(titulosDoDia(page)).toHaveText([B1], { timeout: 30_000 });
    await celula(page, DIA_B).click();
    await expect(titulosDoDia(page)).toHaveText([B2], { timeout: 20_000 });
  });
});
