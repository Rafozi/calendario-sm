import { decodificarTexto, lerCsv, type Celula } from '../dominio/importacao';

/** O arquivo não é uma planilha que a tela lê. A mensagem já é para a pessoa. */
export class ArquivoNaoAceito extends Error {}

/** Planilhas maiores do que isto não são um calendário regional (e travariam o celular). */
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Lê a planilha escolhida, no próprio aparelho (nada é enviado): `.xlsx` ou `.csv`. Devolve as linhas com as células
 * como estão no arquivo; no .xlsx a primeira aba. O leitor de .xlsx só é baixado quando alguém escolhe um.
 */
export async function lerPlanilha(arquivo: File): Promise<Celula[][]> {
  const nome = arquivo.name.toLowerCase();
  if (arquivo.size > MAX_BYTES) throw new ArquivoNaoAceito('Arquivo grande demais (mais de 5 MB). Deixe na planilha só o calendário.');
  if (nome.endsWith('.xls')) throw new ArquivoNaoAceito('Arquivo .xls (Excel antigo) não é aceito. Abra no Excel e salve como .xlsx ou .csv.');
  if (nome.endsWith('.xlsx')) {
    // sem o Web Worker do próprio pacote: uma planilha destas é pequena, e assim não depende de onde o app está hospedado
    const { readSheet } = await import('read-excel-file/web-worker');
    try {
      return await readSheet(arquivo);
    } catch {
      throw new ArquivoNaoAceito('Não foi possível ler este .xlsx. Abra no Excel, salve de novo e tente outra vez.');
    }
  }
  if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
    return lerCsv(decodificarTexto(new Uint8Array(await arquivo.arrayBuffer())));
  }
  throw new ArquivoNaoAceito('Escolha uma planilha .xlsx ou .csv.');
}
