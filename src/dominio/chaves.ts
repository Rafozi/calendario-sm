/**
 * Ano para o qual o "Gerar" criou o registro, lido da chave de geração (não da data atual do registro,
 * que pode ter sido movida para outro ano). Formatos:
 * - sessões do motor: `<tipo>:2027-01-02`, `<tipo>:2027-07`, `<tipo>:2027:1`, `<tipo>:2027:mes3:1`
 * - informações: `lua:2027-01-07`, `feriado:2027-02-09:Carnaval`, `comemorativa:...`, `aniversario:<id>:2027`
 * Devolve null se a chave não tiver ano.
 */
export function anoDaChave(chave: string): number | null {
  const partes = chave.split(':');
  const trecho = partes[0] === 'aniversario' ? partes[2] : partes[1];
  const m = /^(\d{4})(?:$|[-:])/.exec(trecho ?? '');
  return m ? Number(m[1]) : null;
}
