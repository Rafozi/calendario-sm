# Contrato de versão entre o app e o banco

O app instalado (PWA) pode ficar dias numa versão antiga. Se uma migração traz algo que essa versão não entende
(um modelo de premissa novo, por exemplo), o Gerar antigo erraria o ano.

- `src/app/versao.ts` → `VERSAO_APP`: a versão deste build.
- Tabela `app_config`, linha `versao_minima`: a menor versão que o banco aceita. Só migrações gravam nela.
- Se `versao_minima > VERSAO_APP`, o app mostra "Há uma versão nova do app. Atualize para continuar." com o botão
  Atualizar, e o Gerar fica bloqueado. O Gerar também fica bloqueado se houver premissa de modelo desconhecido.
- Sem internet ou sem resposta do banco, nada é bloqueado.

## Quando subir a versão
Numa mudança de banco que um app mais antigo não entende (um modelo de premissa novo, por exemplo):
1. Crie a migração com `insert into app_config (chave, valor) values ('versao_minima', '<N>') on conflict (chave) do update set valor = excluded.valor;`
   usando como `<N>` o número da própria migração (ex.: 22). Também vale `update app_config set valor = '<N>' where chave = 'versao_minima';`.
2. No mesmo commit, troque `VERSAO_APP` para `<N>` e ensine o modelo novo ao app (`MODELOS` e `MODELO_INFO`).
3. Aplique a migração no projeto de testes, para o CI passar (ver `ci.md`).
4. Publique o app primeiro e só depois aplique a migração em produção (assim quem atualiza já recebe a versão nova).

## O que os testes conferem sozinhos
`npm test` barra a publicação se o processo acima for esquecido:
- `tests/dados/processoDeVersao.test.ts`
  - todo modelo aceito pelo banco (o último `check (modelo in (...))` das migrações) é conhecido do app, e o app
    não oferece modelo que o banco recusa;
  - uma migração que acrescenta um modelo grava `versao_minima` nela mesma, com o próprio número;
  - a última `versao_minima` das migrações, escrita como `insert` ou como `update`, é igual a `VERSAO_APP`,
    e ela nunca desce.
- `tests/dados/versao.test.ts`: quando o app bloqueia e quando não bloqueia (sem resposta do banco, não bloqueia).
- `tests/app/rotas.test.tsx` e `tests/e2e/versao.spec.ts`: com `versao_minima` maior, a faixa aparece e o
  Gerar fica desabilitado; com premissa de modelo desconhecido, o Gerar também fica desabilitado.

O que os testes **não** enxergam: uma mudança de banco que não é modelo novo e mesmo assim quebra o app antigo
(uma coluna que o Gerar passa a exigir, um valor novo num campo). Nesses casos, subir a versão continua
dependendo de quem escreve a migração se perguntar: "um app de uma semana atrás entende isto?".
