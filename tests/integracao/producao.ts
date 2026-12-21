/**
 * Trava contra produção para os testes que mexem no banco (integração e e2e), também quando rodados à mão.
 * O CI já confere o endereço antes de rodar; aqui a conferência vale para qualquer forma de começar os testes:
 * um `.env.test` apontando para o projeto errado mexeria em níveis de acesso e registros de verdade.
 * Sem dependências: é importado pelas configurações do Vitest e do Playwright.
 */

/** Identificador do projeto de produção no Supabase (público; está em docs/operacao/supabase.md). */
export const REF_PRODUCAO = 'vmotwiiitpjczgnrtmve';

/** `https://<ref>.supabase.co` → `<ref>`. null se o endereço não for de um projeto do Supabase. */
export function refDoEndereco(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const m = /^([a-z0-9]+)\.supabase\.(co|in|net)$/i.exec(new URL(url).hostname);
    return m ? m[1].toLowerCase() : null;
  } catch { return null; }
}

/** As chaves antigas do Supabase são JWT com o projeto no campo `ref`. null se a chave não for desse formato. */
export function refDaChave(chave: string | undefined): string | null {
  const partes = (chave ?? '').split('.');
  if (partes.length !== 3) return null;
  try {
    const corpo = JSON.parse(Buffer.from(partes[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return typeof corpo?.ref === 'string' ? corpo.ref.toLowerCase() : null;
  } catch { return null; }
}

/** Motivo para não rodar, ou null se pode. O endereço e as chaves não aparecem na mensagem. */
export function motivoParaNaoRodar(ambiente: Record<string, string | undefined>, producao = REF_PRODUCAO): string | null {
  const url = ambiente.SUPABASE_URL;
  if (!url) return 'SUPABASE_URL não está definida (confira o arquivo .env.test).';
  if (url.toLowerCase().includes(producao) || refDoEndereco(url) === producao) {
    return 'SUPABASE_URL aponta para o projeto de PRODUÇÃO. Os testes criam e apagam contas, convites e registros: use o projeto de testes.';
  }
  for (const nome of ['SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    if (refDaChave(ambiente[nome]) === producao) {
      return `${nome} é uma chave do projeto de PRODUÇÃO. Use as chaves do projeto de testes.`;
    }
  }
  return null;
}

/** Interrompe os testes se o ambiente aponta para produção (ou não tem endereço). */
export function recusarProducao(ambiente: Record<string, string | undefined> = process.env): void {
  const motivo = motivoParaNaoRodar(ambiente);
  if (motivo) throw new Error(`Testes interrompidos: ${motivo}`);
}
