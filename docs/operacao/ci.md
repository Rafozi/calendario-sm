# Publicação automática (CI)

## O que roda hoje a cada push em `main` (`.github/workflows/deploy.yml`)
1. `npx oxlint src`: revisão automática do código. Avisos aparecem no log e não barram; erros barram.
2. `npx tsc --noEmit -p tsconfig.app.json`: checagem de tipos.
3. `npm test`: testes unitários (motor, datas, cache offline).
4. `npm run build` com os segredos de produção, e publicação no GitHub Pages.

Os testes de integração e de tela (e2e) e as migrações do banco **não** rodam no CI: precisam de chaves do
Supabase que só estão no computador do dono. Hoje são rodados à mão antes de publicar:

```bash
npm run test:integracao
```
```bash
npm run test:e2e
```

## Como ligar depois os testes de integração e de tela no CI
Usam o projeto de testes `calendario-mr-dev`, nunca o de produção.

1. No GitHub: Settings → Secrets and variables → Actions → New repository secret. Cadastrar (os valores
   estão no `.env.test` local; não colar em chat nem em issue):
   - `TEST_SUPABASE_URL`
   - `TEST_SUPABASE_ANON_KEY`
   - `TEST_SUPABASE_SERVICE_ROLE_KEY`
2. Num job novo antes do `build`, montar o `.env.test` a partir desses segredos e rodar
   `npm run test:integracao`, depois `npx playwright install --with-deps chromium` e `npm run test:e2e`.
3. Cuidado: a chave `service_role` ignora todas as regras de acesso do banco. Só faz sentido com o projeto de
   testes, e o job não pode rodar em pull requests de forks.

## Como ligar depois as migrações no CI
Hoje cada migração em `supabase/migrations/` é aplicada à mão com `supabase db push` (ver `supabase.md`),
primeiro no projeto de testes e depois no de produção.

1. Criar um token em https://supabase.com/dashboard/account/tokens e cadastrar como `SUPABASE_ACCESS_TOKEN`.
2. Cadastrar `SUPABASE_DB_PASSWORD_PROD` (senha do banco de produção) e o ref do projeto como variável.
3. Criar um *environment* `producao` no GitHub com aprovação manual obrigatória.
4. Job `migracoes` que usa esse environment, roda `supabase link --project-ref <ref>` e `supabase db push`,
   e só depois libera o `build`. Assim o código nunca é publicado antes da migração de que ele precisa.
