/**
 * Versão do contrato entre este app e o banco. Sobe junto com `app_config.versao_minima` quando uma migração
 * traz algo que um app mais antigo não entende (um modelo de premissa novo, uma coluna que o Gerar precisa).
 * Usa o número da migração que exigiu a mudança. Ver docs/operacao/versao.md.
 *
 * Fica em `src/dados` (e não em `src/app`) porque a camada de dados também usa: o registro de erros grava a versão.
 * `src/app` pode importar de `src/dados`; o contrário não (auditoria 8, B3).
 */
export const VERSAO_APP = 27;

/**
 * O contrário: a última migração de que ESTE app precisa (`app_config.versao_banco`, gravada por toda migração
 * a partir da 23). Se o banco responde um número menor, ou não tem a linha, a migração ainda não foi aplicada:
 * o editor é avisado e o Gerar fica bloqueado. Sobe a cada migração nova, no mesmo commit.
 */
export const VERSAO_BANCO_ESPERADA = 31;

/** O banco exige uma versão mais nova do que a deste app? Sem resposta do banco, não bloqueia. */
export function appDesatualizado(versaoMinima: number | null, versaoApp = VERSAO_APP): boolean {
  return versaoMinima !== null && Number.isFinite(versaoMinima) && versaoMinima > versaoApp;
}

/**
 * O banco está atrás do app? `versaoBanco` é o que o banco respondeu: null quando a linha não existe (banco anterior
 * à migração 23) e `undefined` quando não houve resposta (sem internet, falha), caso em que nada é bloqueado.
 */
export function bancoAtrasado(versaoBanco: number | null | undefined, esperada = VERSAO_BANCO_ESPERADA): boolean {
  if (versaoBanco === undefined) return false;
  return versaoBanco === null || !Number.isFinite(versaoBanco) || versaoBanco < esperada;
}
