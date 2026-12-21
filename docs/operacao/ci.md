# Publicação automática (CI)

## O que roda a cada push em `main` (`.github/workflows/deploy.yml`)
Três etapas em fila publicam o app; se uma falha, as seguintes não rodam e nada é publicado. Depois vêm duas etapas do banco de produção.

### 1. `testes`: banco e telas, contra o projeto de testes
Usa o projeto `calendario-mr-dev`, nunca o de produção.
1. Monta o `.env.test` com os segredos `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY` e
   `TEST_SUPABASE_SERVICE_ROLE_KEY`. Os valores não aparecem no log. Se faltar algum, ou se a URL de teste
   for igual à de produção, a etapa para ali.
2. `npm run test:integracao`: regras de acesso por nível, convites, premissas, geração e backup no banco.
3. `npx playwright install --with-deps chromium` e `npm run test:e2e -- --workers=1 --retries=1`: os testes
   de tela, um de cada vez (em paralelo os cadastros batem no limite por hora do Supabase). Um teste que
   falha é tentado mais uma vez.
4. O relatório e os rastros dos testes de tela ficam sempre 14 dias em Actions → a execução →
   Artifacts → `playwright-<número>` (também quando tudo passa: é nele que aparece o teste que só passou
   na segunda tentativa). Baixe, descompacte e rode `npx playwright show-report playwright-report`.

Cuidados que já estão no workflow:
- **Uma execução por vez** no banco de testes (`concurrency: banco-de-testes`). Dois pushes seguidos: o
  segundo espera o primeiro terminar. A execução em andamento não é cancelada, para apagar o que criou.
- **Limite de 30 minutos.** Os testes levam de 5 a 10 minutos.
- **Sem pull request.** O workflow só dispara em push em `main` e à mão; código de fork nunca recebe a chave
  `service_role`, que ignora todas as regras de acesso do banco.
- O `.env.test` existe só nesta etapa. O build de produção roda em outra máquina, só com as chaves de produção.

### 2. `build`: código, testes sem banco e build
1. `npx oxlint src`: revisão automática do código. Avisos aparecem no log e não barram; erros barram.
2. `npx tsc --noEmit -p tsconfig.app.json`: checagem de tipos.
3. `npm test`: testes que não precisam de banco nem de navegador.
   - `tests/dominio` e `tests/dados`: motor, datas, cache offline, contrato de versão.
   - `tests/app` (jsdom): abre todas as telas com um Supabase de mentira, como editor e como visualização
     Parcial, e falha se alguma cair em "Algo deu errado". Também testa a tela de erro e a carga sem internet.
4. `npm run build` com os segredos de produção (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

### 3. `deploy`: publica no GitHub Pages

### 4. `migracoes-pendentes`: olha o banco de produção
Depois de o app novo estar no ar, compara `supabase/migrations/` com o banco de produção (`supabase db push
--dry-run`, que não grava nada). O resumo da execução lista as migrações por aplicar. Sem os segredos
`SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD` a etapa só avisa e a migração continua manual.

### 5. `migrar-producao`: aplica, com a sua aprovação
Só aparece quando há migração por aplicar. Fica parada em **Waiting** até o dono aprovar: Actions → a
execução → **Review deployments** → marcar `banco-de-producao` → **Approve and deploy**. Aí roda
`supabase db push` e confere que não sobrou nenhuma. Enquanto não for aprovada, o app mostra ao editor
"O banco ainda não recebeu a última atualização" e o Gerar fica bloqueado.

## Rodar antes de enviar
```bash
npm test
```
```bash
npm run test:integracao
```
```bash
npm run test:e2e -- --workers=1
```
Os dois últimos precisam do `.env.test` local (ver `supabase.md`). Só as telas com jsdom: `npm run test:telas`.

## Mudança de banco: a ordem
A ordem é esta, e é a mesma de `versao.md`:

1. Aplicar a migração no projeto de **testes** (`calendario-mr-dev`), à mão, com `supabase db push`. Sem
   isso a etapa `testes` falha, porque o código novo roda contra o banco antigo.
2. Enviar o código para `main`. O CI testa e **publica o app**.
3. Aprovar a etapa `migrar-producao` no GitHub (ou, sem os segredos, aplicar à mão como em `supabase.md`).

O app vai primeiro porque o app instalado no celular pode ficar dias na versão antiga: se o banco mudar antes,
a versão antiga encontra dados que não entende (foi a causa da tela branca de Premissas). Por isso o código
novo precisa funcionar com o banco antigo durante o intervalo entre os passos 2 e 3. Quando a mudança é algo
que um app antigo não entende, siga também `versao.md` (subir `versao_minima` na migração e `VERSAO_APP`
no mesmo commit); o teste `tests/dados/processoDeVersao.test.ts` barra a migração que esquece disso.

## Segredos do repositório (Settings → Secrets and variables → Actions)
| Segredo | Projeto | Usado em |
|---|---|---|
| `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY`, `TEST_SUPABASE_SERVICE_ROLE_KEY` | testes | etapa `testes` |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | produção | etapa `build` (e backup) |
| `SUPABASE_SERVICE_ROLE_KEY`, `BACKUP_SENHA` | produção | `backup.yml` |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | produção | etapas `migracoes-pendentes` e `migrar-producao` |

Os valores de teste são os do `.env.test` local. Não colar em chat nem em issue.

### Ligar a migração automática (uma vez, feito pelo dono)
```bash
gh secret set SUPABASE_ACCESS_TOKEN --repo Rafozi/calendario-sm
```
```bash
gh secret set SUPABASE_DB_PASSWORD --repo Rafozi/calendario-sm
```
Os dois comandos pedem o valor sem mostrá-lo na tela.
- `SUPABASE_ACCESS_TOKEN`: supabase.com → foto da conta → **Account preferences** → **Access Tokens** →
  **Generate new token**. Dá acesso à conta inteira do Supabase: só existe como segredo do GitHub.
- `SUPABASE_DB_PASSWORD`: a senha do banco de **produção** (painel do projeto `calendario-sm` → Project
  Settings → Database; se não lembrar, **Reset database password**).

A aprovação vem do ambiente `banco-de-producao` (Settings → Environments), que tem o dono como revisor
obrigatório. Sem aprovação nada é gravado na produção.

## Quando a etapa `testes` falha
- **Um teste de tela falhou nas duas tentativas:** abrir o relatório (item 4 acima). O rastro mostra a tela
  passo a passo.
- **Vários testes falharam no cadastro ("Criar acesso"):** é o limite de cadastros por hora do Supabase.
  Esperar e rodar de novo (Actions → a execução → Re-run failed jobs).
- **Falha na integração logo depois de uma migração nova:** a migração não foi aplicada no projeto de testes.
- **A execução foi cancelada no meio:** podem sobrar usuários `t<número>…@exemplo.test` e registros com o
  mesmo prefixo no projeto de testes. Não atrapalham as próximas execuções; apagar pelo painel quando quiser.

## Ainda manual
- Aplicar as migrações no projeto de testes, antes do push.
- Aprovar a migração da produção.
- Testar no iPhone com o app instalado (área segura, teclado, "Nova versão disponível").
