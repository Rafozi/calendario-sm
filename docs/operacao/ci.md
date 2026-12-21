# Publicação automática (CI)

## O que roda a cada push em `main` (`.github/workflows/deploy.yml`)
Três etapas em fila. Se uma falha, as seguintes não rodam e nada é publicado.

### 1. `testes`: banco e telas, contra o projeto de testes
Usa o projeto `calendario-mr-dev`, nunca o de produção.
1. Monta o `.env.test` com os segredos `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY` e
   `TEST_SUPABASE_SERVICE_ROLE_KEY`. Os valores não aparecem no log. Se faltar algum, ou se a URL de teste
   for igual à de produção, a etapa para ali.
2. `npm run test:integracao`: regras de acesso por nível, convites, premissas, geração e backup no banco.
3. `npx playwright install --with-deps chromium` e `npm run test:e2e -- --workers=1 --retries=1`: os testes
   de tela, um de cada vez (em paralelo os cadastros batem no limite por hora do Supabase). Um teste que
   falha é tentado mais uma vez.
4. Se algum teste de tela falhar, o relatório e os rastros ficam 14 dias em Actions → a execução →
   Artifacts → `playwright-<número>`. Baixe, descompacte e rode `npx playwright show-report playwright-report`.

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
As migrações em `supabase/migrations/` são aplicadas à mão com `supabase db push` (ver `supabase.md`). O CI
não aplica migração nenhuma. A ordem é esta, e é a mesma de `versao.md`:

1. Aplicar a migração no projeto de **testes** (`calendario-mr-dev`). Sem isso a etapa `testes` falha, porque
   o código novo roda contra o banco antigo.
2. Enviar o código para `main`. O CI testa e **publica o app**.
3. Só depois aplicar a migração em **produção**.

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

Os valores de teste são os do `.env.test` local. Não colar em chat nem em issue.

## Quando a etapa `testes` falha
- **Um teste de tela falhou nas duas tentativas:** abrir o relatório (item 4 acima). O rastro mostra a tela
  passo a passo.
- **Vários testes falharam no cadastro ("Criar acesso"):** é o limite de cadastros por hora do Supabase.
  Esperar e rodar de novo (Actions → a execução → Re-run failed jobs).
- **Falha na integração logo depois de uma migração nova:** a migração não foi aplicada no projeto de testes.
- **A execução foi cancelada no meio:** podem sobrar usuários `t<número>…@exemplo.test` e registros com o
  mesmo prefixo no projeto de testes. Não atrapalham as próximas execuções; apagar pelo painel quando quiser.

## Ainda manual
- Aplicar as migrações (testes e produção). Para automatizar um dia: um job depois do `deploy`, num
  *environment* `producao` com aprovação manual, que roda `supabase link` e `supabase db push` com
  `SUPABASE_ACCESS_TOKEN` e a senha do banco. Depois do `deploy`, nunca antes do `build`.
- Testar no iPhone com o app instalado (área segura, teclado, "Nova versão disponível").
