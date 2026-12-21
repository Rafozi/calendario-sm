import { expect, type Page } from '@playwright/test';
import { RODADA, criarConvite } from '../../integracao/ambiente';

export const SENHA = 'senha-de-teste-123';

/**
 * Cadastra uma pessoa pela tela de convite (como os outros testes de tela) e espera o Calendário.
 * Tudo o que cria leva a RODADA no e-mail, e o `limpar()` do afterAll apaga.
 * O cadastro do Supabase tem limite por hora: se a primeira tentativa não entrar, espera e tenta mais uma vez.
 */
export async function cadastrarPelaTela(page: Page, nivelId: number, apelido: string, nome = `Pessoa ${apelido}`): Promise<string> {
  const email = `${RODADA}-${apelido}@exemplo.test`;
  for (let tentativa = 1; ; tentativa++) {
    const convite = await criarConvite(nivelId);
    await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Nome').fill(nome);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel(/Senha/).fill(SENHA);
    await page.getByRole('button', { name: 'Criar acesso' }).click();
    try {
      await expect(page.getByRole('link', { name: 'Calendário' })).toBeVisible({ timeout: 20_000 });
      return email;
    } catch (e) {
      if (tentativa >= 2) throw e;
      await page.waitForTimeout(15_000);
    }
  }
}
