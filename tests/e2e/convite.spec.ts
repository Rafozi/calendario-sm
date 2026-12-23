import { expect, test } from '@playwright/test';
import { hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, criarConvite, limpar } from '../integracao/ambiente';
import { cadastrarPelaTela } from './apoio/cadastro';

test.afterAll(limpar);

test('link geral → cadastro como Quadro de Sócios (perfil Irmandade) → lista respeita horizonte de 1 mês', async ({ page }) => {
  const hoje = hojeBrasil();
  const { data: t } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  await admin.from('registros').insert([
    { tipo_id: t!.id, data: somarDias(hoje, 10), titulo: `${RODADA} perto` },
    { tipo_id: t!.id, data: somarDias(hoje, 60), titulo: `${RODADA} longe` },
  ]);
  const convite = await criarConvite(4);

  await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
  // o link geral pede o grau, sem nada marcado e sem a opção Mestre Representante
  const grau = page.getByLabel('Grau que está:');
  await expect(grau).toBeVisible({ timeout: 20_000 });
  await expect(grau).toHaveValue('');
  await expect(grau.locator('option')).toHaveText(['Escolha…', 'Quadro de Mestre', 'Corpo do Conselho', 'Corpo Instrutivo', 'Quadro de Sócios']);
  // o cadastro em si vai pelo apoio (outro convite do mesmo tipo): ele tenta de novo se o Supabase limitar
  await cadastrarPelaTela(page, 4, 'e2e', 'Pessoa E2E');
  await expect(page.getByRole('link', { name: 'Registrar' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Lista' }).click();
  await expect(page.getByText(`${RODADA} perto`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`${RODADA} longe`)).toHaveCount(0);
});
