/**
 * Versão do contrato entre este app e o banco. Sobe junto com `app_config.versao_minima` quando uma migração
 * traz algo que um app mais antigo não entende (um modelo de premissa novo, uma coluna que o Gerar precisa).
 * Usa o número da migração que exigiu a mudança. Ver docs/operacao/versao.md.
 */
export const VERSAO_APP = 20;

/** O banco exige uma versão mais nova do que a deste app? Sem resposta do banco, não bloqueia. */
export function appDesatualizado(versaoMinima: number | null, versaoApp = VERSAO_APP): boolean {
  return versaoMinima !== null && Number.isFinite(versaoMinima) && versaoMinima > versaoApp;
}
