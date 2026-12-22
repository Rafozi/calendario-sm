#!/usr/bin/env bash
# Simulação da migração (`supabase db push --remote --dry-run`): mostra o que seria aplicado e NÃO grava nada.
# Precisa do projeto já ligado (`supabase link`) e das credenciais no ambiente; por isso só roda dentro do
# environment `banco-de-producao`, depois da aprovação do dono (deploy.yml: jobs migrar-producao e ensaio-migracao).
#
# Resultado em $GITHUB_OUTPUT: pendentes=sim | nao.
# Qualquer outra coisa (a ferramenta falhou, ou respondeu algo que não reconheço) derruba a etapa em vermelho:
# uma simulação que falhou nunca é lida como "banco em dia" (auditoria 8).
set -euo pipefail

saida="${GITHUB_OUTPUT:-/dev/stdout}"
resumo="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
titulo="${1:-Simulação da migração}"
plano="$(mktemp)"

# pipefail: o que vale é o resultado da ferramenta, não o do `tee`
if ! supabase db push --remote --dry-run 2>&1 | tee "$plano"; then
  echo "::error::A simulação da migração falhou (veja a saída acima). Nada foi aplicado e NÃO se sabe se o banco está em dia."
  { echo "### $titulo: falhou"; echo "A ferramenta do Supabase não conseguiu simular. Nada foi aplicado. Ver docs/operacao/ci.md."; } >> "$resumo"
  exit 1
fi

# textos da CLI 3.7.0 (a versão é fixa no workflow; ao trocá-la, confira estes dois textos)
if grep -q 'Would push these migrations' "$plano"; then
  echo "pendentes=sim" >> "$saida"
  { echo "### $titulo: há migração por aplicar"; grep -E '[0-9]{14}_[A-Za-z0-9_]+\.sql' "$plano" || true; } >> "$resumo"
elif grep -q 'is up to date' "$plano"; then
  echo "pendentes=nao" >> "$saida"
  echo "### $titulo: banco de produção em dia, nada a aplicar" >> "$resumo"
else
  echo "::error::Não reconheci a resposta da simulação. Nada foi aplicado e NÃO se sabe se o banco está em dia."
  { echo "### $titulo: resposta não reconhecida"; echo "Nada foi aplicado. Ver docs/operacao/ci.md."; } >> "$resumo"
  exit 1
fi
