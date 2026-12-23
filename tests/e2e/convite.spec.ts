import { expect, test } from '@playwright/test';
import { hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('convite Parcial 2 → cadastro → lista respeita horizonte de 1 mês', async ({ page }) => {
  const hoje = hojeBrasil();
  const { data: t } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  await admin.from('registros').insert([
    { tipo_id: t!.id, data: somarDias(hoje, 10), titulo: `${RODADA} perto` },
    { tipo_id: t!.id, data: somarDias(hoje, 60), titulo: `${RODADA} longe` },
  ]);
  const convite = await criarConvite(4);

  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Visualização Parcial 2')).toBeVisible({ timeout: 20_000 });
  // o cadastro em si vai pelo apoio (outro convite do mesmo nível): ele tenta de novo se o Supabase limitar
  await cadastrarPelaTela(page, 4, 'e2e', 'Pessoa E2E');
  await expect(page.getByRole('link', { name: 'Registrar' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(page.getByText(`${RODADA} perto`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`${RODADA} longe`)).toHaveCount(0);
});
