import { expect, test, type Locator, type Page } from '@playwright/test';
import { RODADA, admin, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

// um dia de ano distante, só deste teste (dados fictícios)
const DIA = '2088-09-14';
const A = `${RODADA} ordem A`;
const B = `${RODADA} ordem B`;

test.beforeAll(async () => {
  await admin.from('ordem_do_dia').delete().eq('data', DIA);
  const { data: tipos } = await admin.from('tipos_registro').select('id, nome');
  const casamento = tipos!.find((t) => t.nome === 'Casamento')!.id;
  const { error } = await admin.from('registros').insert([
    { tipo_id: casamento, data: DIA, titulo: A, status: 'confirmado' },
    { tipo_id: casamento, data: DIA, titulo: B, status: 'confirmado' },
  ]);
  if (error) throw error;
});

test.afterAll(async () => {
  await admin.from('ordem_do_dia').delete().eq('data', DIA);
  await admin.from('registros').delete().like('titulo', `${RODADA}%`);
  await limpar();
});

const titulosDoDia = (page: Page) => page.locator('.dia-aberto .registro .titulo');
const chipsDoDia = (page: Page) => page.locator('.grade .dia.aberto .chip');

/** Arrasta com o mouse a alça de `de` até logo abaixo de `ate`, em passos (como uma pessoa). */
async function arrastar(page: Page, de: Locator, ate: Locator) {
  await ate.scrollIntoViewIfNeeded();
  await de.scrollIntoViewIfNeeded();
  const a = (await de.boundingBox())!;
  const b = (await ate.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, b.y + b.height - 4, { steps: 12 });
  await page.mouse.up();
}

test('o editor arrasta para mudar a ordem do dia; a ordem fica gravada e vale também nos chips do mês', async ({ page }) => {
  test.setTimeout(120_000);
  await cadastrarPelaTela(page, 1, 'ordem');
  await page.goto(`#/?mes=2088-09&dia=${DIA}`, { waitUntil: 'domcontentloaded' });

  // ordem de sempre (sem hora: pelo título)
  await expect(titulosDoDia(page)).toHaveText([A, B], { timeout: 30_000 });
  await expect(chipsDoDia(page)).toHaveText([A, B]);
  const alcaA = page.getByRole('button', { name: `Mudar a ordem de ${A}, 1º de 2` });
  const alcaB = page.getByRole('button', { name: `Mudar a ordem de ${B}, 2º de 2` });
  await expect(alcaA).toBeVisible();

  await arrastar(page, alcaA, alcaB);
  await expect(titulosDoDia(page)).toHaveText([B, A]);
  await expect(chipsDoDia(page)).toHaveText([B, A]);
  await expect.poll(async () => {
    const { data } = await admin.from('ordem_do_dia').select('ids').eq('data', DIA).maybeSingle();
    return data?.ids?.length ?? 0;
  }, { timeout: 15_000 }).toBe(2);

  // recarregar: a ordem continua
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(titulosDoDia(page)).toHaveText([B, A], { timeout: 30_000 });
  await expect(chipsDoDia(page)).toHaveText([B, A]);

  // pelo teclado, com a alça em foco: seta para baixo põe B de volta em segundo
  await page.getByRole('button', { name: `Mudar a ordem de ${B}, 1º de 2` }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(titulosDoDia(page)).toHaveText([A, B]);
  await expect(page.getByRole('button', { name: `Mudar a ordem de ${B}, 2º de 2` })).toBeFocused();
  await expect(page.locator('.dia-aberto [aria-live="polite"]')).toHaveText(`${B}: agora é o 2º de 2.`);
});
