#!/usr/bin/env bash
# Há migração por aplicar na produção? Sem nenhuma credencial do banco e sem gravar nada.
# Compara o maior número de migração do repositório com `app_config.versao_banco` (toda migração, da 23 em diante,
# grava ali o próprio número), lida pela API pública com a chave anon: a mesma que vai dentro do app publicado.
#
# Uso (deploy.yml, job migracoes-pendentes):  URL_BANCO=… CHAVE_ANON=… bash scripts/ci/versao-do-banco.sh
# Resultado em $GITHUB_OUTPUT:
#   pendentes=sim      o banco está atrás do repositório
#   pendentes=nao      o banco está em dia
#   pendentes=nao-sei  não deu para ler (rede, chave, resposta estranha): é um AVISO, nunca "em dia"
set -euo pipefail

saida="${GITHUB_OUTPUT:-/dev/stdout}"
resumo="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
dir="${DIR_MIGRACOES:-supabase/migrations}"

# 20261221000023_nome.sql → 23
ultima=0
for arquivo in "$dir"/*.sql; do
  [ -e "$arquivo" ] || continue
  nome="$(basename "$arquivo")"
  if [[ "$nome" =~ ^[0-9]{8}([0-9]{6})_ ]]; then
    numero=$((10#${BASH_REMATCH[1]}))
    if (( numero > ultima )); then ultima=$numero; fi
  fi
done
if (( ultima == 0 )); then
  echo "::error::Não achei nenhuma migração em $dir."
  exit 1
fi
echo "Última migração do repositório: $ultima"

nao_sei() {
  echo "::warning::Não consegui conferir o banco de produção: $1"
  echo "pendentes=nao-sei" >> "$saida"
  {
    echo "### Banco de produção: não consegui conferir"
    echo "$1"
    echo
    echo "Isto **não** quer dizer que o banco está em dia. A etapa \`migrar-producao\` fica esperando a sua aprovação;"
    echo "aprovada, ela confere com a ferramenta do Supabase e só aplica o que faltar (última migração do repositório: $ultima)."
  } >> "$resumo"
  exit 0
}

if [ -z "${URL_BANCO:-}" ] || [ -z "${CHAVE_ANON:-}" ]; then
  nao_sei "faltam os segredos VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY."
fi

erro_curl="$(mktemp)"
if ! resposta="$(curl -sS --fail --max-time 20 --retry 3 --retry-delay 3 \
    -H "apikey: $CHAVE_ANON" -H "Authorization: Bearer $CHAVE_ANON" \
    "${URL_BANCO%/}/rest/v1/app_config?select=valor&chave=eq.versao_banco" 2> "$erro_curl")"; then
  nao_sei "a leitura de app_config.versao_banco falhou ($(tr '\n' ' ' < "$erro_curl" | cut -c1-200))."
fi

# resposta esperada: [{"valor":"23"}]; [] quando a linha não existe (banco anterior à migração 23)
if ! valor="$(jq -r 'if type == "array" then (if length == 0 then "sem-linha" else (.[0].valor | tostring) end) else "invalida" end' <<< "$resposta" 2> /dev/null)"; then
  valor="invalida"
fi

if [ "$valor" = "sem-linha" ]; then
  echo "pendentes=sim" >> "$saida"
  { echo "### Há migração por aplicar na produção"; echo "O banco não tem \`versao_banco\` (é anterior à migração 23); o repositório está na $ultima."; } >> "$resumo"
  exit 0
fi
if ! [[ "$valor" =~ ^[0-9]+$ ]]; then
  nao_sei "a resposta de app_config.versao_banco não é um número."
fi

banco=$((10#$valor))
echo "versao_banco na produção: $banco"
if (( banco < ultima )); then
  echo "pendentes=sim" >> "$saida"
  {
    echo "### Há migração por aplicar na produção"
    echo "Banco na migração **$banco**; repositório na **$ultima**. A etapa \`migrar-producao\` espera a sua aprovação."
  } >> "$resumo"
elif (( banco == ultima )); then
  echo "pendentes=nao" >> "$saida"
  echo "Banco de produção em dia (migração $banco)." >> "$resumo"
else
  # execução antiga rodada de novo: o banco já recebeu migrações mais novas do que este commit
  echo "::warning::O banco de produção (migração $banco) está à frente deste commit (migração $ultima). Nada a aplicar."
  echo "pendentes=nao" >> "$saida"
  echo "Banco de produção na migração $banco, à frente deste commit ($ultima). Nada a aplicar." >> "$resumo"
fi
