import { expect, type Page } from '@playwright/test';
import { NOME_DO_GRAU_DO_NIVEL, RODADA, criarConvite } from '../../integracao/ambiente';

export const SENHA = 'senha-de-teste-123';

/**
 * Cadastra uma pessoa pela tela de convite (como os outros testes de tela) e espera o Calendário.
 * Tudo o que cria leva a RODADA no e-mail, e o `limpar()` do afterAll apaga.
 *
 * O Supabase limita cadastros seguidos vindos do mesmo endereço (resposta 429, `over_request_rate_limit`): a fila
 * de testes faz dezenas em poucos minutos e, no GitHub, um deles era recusado quase toda vez. Por isso TODO teste de
 * tela se cadastra por aqui: se o cadastro for recusado, espera o limite folgar e tenta de novo, com outro convite.
 *
 * `nivelId` é o perfil pedido (1 a 4): 1 usa o link do Mestre Representante, em que o grau já vem preenchido e travado;
 * os outros usam o link geral e escolhem o grau que dá aquele perfil (`grau` troca a escolha, pelo nome que está na tela).
 */
export async function cadastrarPelaTela(
  page: Page, nivelId: number, apelido: string, nome = `Pessoa ${apelido}`, grau = NOME_DO_GRAU_DO_NIVEL[nivelId],
): Promise<string> {
  const email = `${RODADA}-${apelido}@exemplo.test`;
  const dentro = page.getByRole('link', { name: 'Calendário' });
  const recusado = page.locator('form p.erro');
  for (let tentativa = 1; ; tentativa++) {
    const convite = await criarConvite(nivelId);
    await page.goto(`#/convite/${convite.token}`, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Nome').fill(nome);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel(/Senha/).fill(SENHA);
    const campoGrau = page.getByLabel('Grau que está:');
    if (nivelId === 1) await expect(campoGrau).toBeDisabled();
    else await campoGrau.selectOption({ label: grau });
    await page.getByRole('button', { name: 'Criar acesso' }).click();
    // entra, ou a tela mostra a recusa: não espera os 20 s inteiros quando a recusa já apareceu
    await expect(dentro.or(recusado)).toBeVisible({ timeout: 20_000 });
    if (await dentro.isVisible()) return email;
    if (tentativa >= TENTATIVAS) throw new Error(`Cadastro recusado ${TENTATIVAS} vezes: ${await recusado.textContent()}`);
    await page.waitForTimeout(ESPERA_MS);
  }
}

const TENTATIVAS = 5;
const ESPERA_MS = 20_000;
