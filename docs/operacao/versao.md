# Contrato de versão entre o app e o banco

O app instalado (PWA) pode ficar dias numa versão antiga. Se uma migração traz algo que essa versão não entende
(um modelo de premissa novo, por exemplo), o Gerar antigo erraria o ano.

- `src/app/versao.ts` → `VERSAO_APP`: a versão deste build.
- Tabela `app_config`, linha `versao_minima`: a menor versão que o banco aceita. Só migrações gravam nela.
- Se `versao_minima > VERSAO_APP`, o app mostra "Há uma versão nova do app. Atualize para continuar." com o botão
  Atualizar, e o Gerar fica bloqueado. O Gerar também fica bloqueado se houver premissa de modelo desconhecido.
- Sem internet ou sem resposta do banco, nada é bloqueado.

## Quando subir a versão
Numa mudança de banco que um app mais antigo não entende:
1. Crie a migração com `insert into app_config (chave, valor) values ('versao_minima', '<N>') on conflict (chave) do update set valor = excluded.valor;`
   usando como `<N>` o número da própria migração (ex.: 21).
2. No mesmo commit, troque `VERSAO_APP` para `<N>`. O teste `tests/dados/versao.test.ts` confere que os dois batem.
3. Publique o app primeiro e só depois aplique a migração em produção (assim quem atualiza já recebe a versão nova).
