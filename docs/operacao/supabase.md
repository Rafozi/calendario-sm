# Operação do Supabase

## Projetos
- `calendario-mr-dev`: testes de integração e e2e.
- `calendario-sm` (ref `vmotwiiitpjczgnrtmve`, São Paulo): produção.
- Nos dois: Authentication → Providers → Email → **Confirm email desligado**.
- Authentication → URL Configuration:
  - Site URL: `https://<usuario>.github.io/calendario-sm/`
  - Redirect URLs: `https://<usuario>.github.io/calendario-sm/**` e `http://localhost:5173/calendario-sm/**` (o `**` permite o `?recuperar=1`)

## Antes da primeira aplicação
As migrações em `supabase/migrations/` foram escritas à mão, sem a CLI. Na primeira vez:
1. Instalar a CLI: `brew install supabase/tap/supabase`.
2. Rodar `supabase init` na raiz do repositório. Ele só cria `supabase/config.toml`; as migrações existentes ficam como estão (não apagar nem recriar).
3. Fazer o `link` e o `push` descritos em "Aplicar migrações" abaixo.
4. Preencher `.env.test` (não versionado) com `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` do projeto dev e rodar `npm run test:integracao`.

## Aplicar migrações
```bash
supabase login
```
```bash
supabase link --project-ref <ref-do-projeto>
```
```bash
supabase db push --remote --dry-run
```
```bash
supabase db push --remote
```
- **O `--remote` é obrigatório.** Sem ele, a CLI 3.7.0 mira o banco **local** (o da sua máquina) e o projeto do
  Supabase não recebe nada, mesmo depois do `link`.
- O `--dry-run` só mostra o que seria aplicado ("Would push these migrations" e a lista, ou "Remote database is up
  to date."). Rode antes, sempre.
- Repetir o `link` e o `push` para cada projeto. No de **testes** (`calendario-mr-dev`) é à mão, antes de enviar o
  código. No de **produção** o caminho normal é a etapa `migrar-producao` do GitHub, com a sua aprovação (`ci.md`);
  à mão só se ela não puder ser usada.

## Primeiro editor (bootstrap)
No SQL Editor do projeto:
```sql
insert into convites (nivel_id, expira_em, max_usos)
values (1, now() + interval '24 hours', 1) returning token;
```
Abrir `https://<usuario>.github.io/calendario-sm/#/convite/<token>` e se cadastrar.

## Deploy
O workflow `.github/workflows/deploy.yml` roda os testes de banco e de tela no projeto de testes, lint, checagem de tipos, testes sem banco e build, publica no GitHub Pages e por fim oferece a migração da produção para aprovação (detalhes em `ci.md`) a cada push em `main` (ou manualmente via `workflow_dispatch`). O build usa os segredos `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` do projeto de **produção**.

### Criar repositório, segredos e Pages (uma vez; publica o código, repositório público)
```bash
gh repo create calendario-sm --public --source . --push
gh secret set VITE_SUPABASE_URL --body "https://<ref-prod>.supabase.co"
gh secret set VITE_SUPABASE_ANON_KEY --body "<anon-prod>"
gh api -X POST repos/{owner}/calendario-sm/pages -f build_type=workflow
```

### Produção do Supabase (checklist)
- [ ] `supabase link --project-ref <ref-prod>` e depois `supabase db push --remote` (com `--dry-run` antes, para ver o que vai);
- [ ] URL Configuration conforme "Projetos" acima;
- [ ] Confirm email desligado e senha mínima 8;
- [ ] bootstrap do primeiro editor (SQL em "Primeiro editor (bootstrap)").

### Verificar
- `gh run watch` → os jobs `testes`, `build` e `deploy` passam;
- abrir `https://<usuario>.github.io/calendario-sm/` → tela Entrar;
- fazer o bootstrap do editor e entrar.
