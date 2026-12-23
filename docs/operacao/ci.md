# Publicação automática (CI)

## O que roda a cada push em `main` (`.github/workflows/deploy.yml`)
Três etapas em fila publicam o app; se uma falha, as seguintes não rodam e nada é publicado. Depois vêm duas etapas do banco de produção.
Disparado à mão com **ensaio** marcado, nada disso roda: só o ensaio da migração (mais abaixo).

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
Roda ao mesmo tempo que `testes`, para a publicação sair uns 3 minutos mais cedo. A etapa `deploy` espera as
duas e só publica se ambas passarem.

1. `npx oxlint src`: revisão automática do código. Avisos aparecem no log e não barram; erros barram.
2. `npx tsc --noEmit -p tsconfig.app.json`: checagem de tipos.
3. `npm test`: testes que não precisam de banco nem de navegador.
   - `tests/dominio` e `tests/dados`: motor, datas, cache offline, contrato de versão.
   - `tests/app` (jsdom): abre todas as telas com um Supabase de mentira, como editor e como visualização
     Parcial, e falha se alguma cair em "Algo deu errado". Também testa a tela de erro e a carga sem internet.
4. `npm run build` com os segredos de produção (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

### 3. `deploy`: publica no GitHub Pages

### 4. `migracoes-pendentes`: olha se o banco de produção ficou para trás
Depois de o app novo estar no ar. **Não usa nenhuma credencial do banco e não grava nada.** Compara duas coisas:
- o maior número de migração em `supabase/migrations/` (ex.: `20261221000025_…` é a 25);
- a linha `versao_banco` da tabela `app_config` da produção, lida pela API pública com a chave anon (a mesma que
  já vai dentro do app publicado). Toda migração, da 23 em diante, grava ali o próprio número.

O resumo da execução diz uma de três coisas:
- **"Banco de produção em dia"**: os dois números são iguais. A etapa 5 não aparece.
- **"Há migração por aplicar"**: o banco está atrás. A etapa 5 fica esperando a sua aprovação.
- **"Não consegui conferir"** (aviso amarelo): a leitura falhou. Isso **não** é "em dia"; a etapa 5 também fica
  esperando, e é ela que confere de verdade.

O que esta etapa não vê: uma migração aplicada à mão pelo SQL Editor (o número sobe, mas o histórico da ferramenta
do Supabase não fica sabendo). Por isso a etapa 5 sempre simula antes de aplicar.

### 5. `migrar-producao`: aplica, com a sua aprovação
Só aparece quando a migração automática está **ligada** (variável `MIGRACAO_AUTOMATICA` igual a `sim`; ver "Ligar a
migração automática"), a etapa 4 disse "há migração" ou "não consegui conferir", só em `main`, e só se os testes, o
build e a publicação passaram. Fica parada em **Waiting** até o dono aprovar: Actions → a execução → **Review
deployments** → marcar `banco-de-producao` → **Approve and deploy**.

As credenciais do banco (`SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD`) são segredos **do environment**
`banco-de-producao`, não do repositório: nenhuma etapa as lê antes da aprovação. Aprovada, a etapa faz, nesta ordem:
1. confere que os dois segredos existem (se faltar, para em vermelho sem tocar no banco);
2. `supabase link` no projeto de produção;
3. **simula** (`supabase db push --remote --dry-run`). Se a simulação falhar, a etapa para em vermelho: uma
   simulação que falhou nunca é lida como "em dia". Se disser que o banco está em dia, termina em verde sem aplicar;
4. **aplica** (`supabase db push --remote --yes`);
5. simula de novo e exige "em dia". Se sobrar migração, vermelho.

A ferramenta é a CLI do Supabase, fixa na versão 3.7.0, sempre com `--remote` (sem ele ela mira um banco local).
Enquanto a etapa não for aprovada, o app mostra ao editor "O banco ainda não recebeu a última atualização" e o
Gerar fica bloqueado.

### Ensaio: testar os segredos sem aplicar nada
Para conferir que os dois segredos funcionam antes de precisar deles:
1. Actions → **Deploy** → **Run workflow** → branch `main` → marcar **ensaio** → **Run workflow**. Ou:
   ```bash
   gh workflow run deploy.yml --repo nucleo-samauma/calendario-sm --ref main -f ensaio=true
   ```
2. Só roda a etapa `ensaio-migracao` (nada de testes, build ou publicação). Ela pede a mesma aprovação:
   **Review deployments** → `banco-de-producao` → **Approve and deploy**.
3. Ela faz o `link` e a simulação (`--dry-run`) e para. **Não aplica nada.** O resumo mostra "banco de produção em
   dia" ou a lista do que seria aplicado.

Verde: os segredos estão certos e a migração de verdade vai conseguir conectar. Vermelho: leia a mensagem (segredo
faltando, senha do banco errada, token vencido) e corrija o segredo; nada foi alterado no banco.

### Se a migração falhar no meio
A etapa `migrar-producao` ficou vermelha no passo "Aplicar as migrações". O que saber:
- **A ferramenta aplica um arquivo por vez, cada um numa transação.** Se um arquivo dá erro, em regra ele é desfeito
  inteiro; os arquivos anteriores da mesma execução já ficaram aplicados e registrados. Isso nunca foi posto à prova
  neste projeto (nenhuma migração falhou na produção até hoje): não conte só com isso, confira pelo passo 2 abaixo.
- **As migrações deste projeto podem ser aplicadas de novo** (`create … if not exists`, `create or replace`,
  `drop … if exists` antes de criar, `on conflict`). É uma disciplina de quem escreve, não uma garantia automática:
  ao criar uma migração, escreva-a assim e diga isso no cabeçalho do arquivo.
- O app continua no ar. O editor vê "O banco ainda não recebeu a última atualização" e o Gerar fica bloqueado até
  a migração entrar; o resto funciona.

O que fazer:
1. Abrir o log do passo que falhou e achar o nome do arquivo (`Applying migration 2026…_nome.sql...`) e o erro do banco.
2. Conferir onde o banco parou, sem credencial: Supabase → projeto `calendario-sm` → Table Editor → `app_config` →
   linha `versao_banco`. Ou rodar o **ensaio** acima: a simulação lista o que ainda falta.
3. Se foi falha de conexão ou de senha (nada a ver com o SQL): Actions → a execução → **Re-run failed jobs** →
   aprovar de novo. A ferramenta só aplica o que falta; o que já entrou não é repetido.
4. Se foi erro no SQL: corrigir o arquivo da migração que falhou (ela não entrou, então pode ser editada), aplicar no
   banco de testes, enviar para `main`. A execução nova testa, publica e oferece a migração de novo.
5. Em último caso, à mão, como em `supabase.md` (`supabase db push --remote`, com `--dry-run` antes).

Dois casos que parecem erro e não são:
- **Duas execuções na fila, aprovadas fora de ordem.** A mais antiga não conhece a migração que a mais nova já
  aplicou e a ferramenta recusa (o banco tem uma migração que não está na pasta dela). Fica vermelha e não muda
  nada. Ignore; vale a mais nova.
- **Uma migração antiga foi aplicada de novo à mão.** Até a migração 24, isso regravava `versao_banco` com o número
  antigo (a 23 reaplicada voltava o número para 23) e o app passava a avisar "banco atrasado" sem motivo. A
  migração 25 pôs uma trava na tabela: `versao_banco` e `versao_minima` **nunca descem**; se o número novo for menor,
  fica o maior. Para baixar de propósito (desfazer uma migração à mão), apague a linha e insira de novo.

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

1. Aplicar a migração no projeto de **testes** (`calendario-mr-dev`), à mão, com `supabase db push --remote`
   (o `--remote` é obrigatório: sem ele a CLI mira um banco local; ver `supabase.md`). Sem isso a etapa `testes`
   falha, porque o código novo roda contra o banco antigo.
2. Enviar o código para `main`. O CI testa e **publica o app**.
3. Aprovar a etapa `migrar-producao` no GitHub (ou, sem os segredos do environment, aplicar à mão como em `supabase.md`).

O app vai primeiro porque o app instalado no celular pode ficar dias na versão antiga: se o banco mudar antes,
a versão antiga encontra dados que não entende (foi a causa da tela branca de Premissas). Por isso o código
novo precisa funcionar com o banco antigo durante o intervalo entre os passos 2 e 3. Quando a mudança é algo
que um app antigo não entende, siga também `versao.md` (subir `versao_minima` na migração e `VERSAO_APP`
no mesmo commit); o teste `tests/dados/processoDeVersao.test.ts` barra a migração que esquece disso.

## Segredos do repositório (Settings → Secrets and variables → Actions)
| Segredo | Projeto | Usado em |
|---|---|---|
| `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY`, `TEST_SUPABASE_SERVICE_ROLE_KEY` | testes | etapa `testes` |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | produção | etapas `build` e `migracoes-pendentes` (e backup). São públicos: vão dentro do app |
| `SUPABASE_SERVICE_ROLE_KEY`, `BACKUP_SENHA` | produção | `backup.yml` |

Os valores de teste são os do `.env.test` local. Não colar em chat nem em issue.

## Segredos do environment `banco-de-producao` (Settings → Environments → banco-de-producao)
| Segredo | Projeto | Usado em |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | produção | etapas `migrar-producao` e `ensaio-migracao`, só depois da aprovação |

Estes dois **não** podem ser segredos do repositório: segredo de repositório qualquer etapa lê, sem aprovação.
Como segredos do environment, só as etapas que passam pela aprovação do dono os recebem.

### Ligar a migração automática (uma vez, feito pelo dono, no terminal dele)
```bash
gh secret set SUPABASE_ACCESS_TOKEN --env banco-de-producao --repo nucleo-samauma/calendario-sm
```
```bash
gh secret set SUPABASE_DB_PASSWORD --env banco-de-producao --repo nucleo-samauma/calendario-sm
```
Cada comando pede o valor e não o mostra na tela. **Digite ou cole o valor só ali, no terminal.** Nunca em chat,
em issue, em arquivo do repositório nem no próprio comando (com `--body` ele ficaria no histórico do terminal).
- `SUPABASE_ACCESS_TOKEN`: supabase.com → foto da conta → **Account preferences** → **Access Tokens** →
  **Generate new token**. Dá acesso à conta inteira do Supabase: só existe como segredo do GitHub.
- `SUPABASE_DB_PASSWORD`: a senha do banco de **produção** (painel do projeto `calendario-sm` → Project
  Settings → Database; se não lembrar, **Reset database password**).

Conferir que ficaram no lugar certo (mostra só os nomes, nunca os valores):
```bash
gh secret list --env banco-de-producao --repo nucleo-samauma/calendario-sm
```
```bash
gh secret list --repo nucleo-samauma/calendario-sm
```
A primeira lista tem de mostrar os dois; a segunda **não** pode mostrar nenhum deles. Se algum aparecer na segunda
(cadastrado antes, como segredo do repositório), apague de lá:
```bash
gh secret delete SUPABASE_ACCESS_TOKEN --repo nucleo-samauma/calendario-sm
```
```bash
gh secret delete SUPABASE_DB_PASSWORD --repo nucleo-samauma/calendario-sm
```
Depois rode o **ensaio** (acima) para ver os dois funcionando sem aplicar nada.

Com o ensaio verde, ligue a automática (é uma variável comum, não um segredo):
```bash
gh variable set MIGRACAO_AUTOMATICA --body sim --repo nucleo-samauma/calendario-sm
```
Enquanto ela não for `sim`, a etapa `migrar-producao` nem pede aprovação: a etapa 4 só avisa que há migração por
aplicar, e a migração segue manual (docs/operacao/supabase.md). Para desligar de novo:
```bash
gh variable delete MIGRACAO_AUTOMATICA --repo nucleo-samauma/calendario-sm
```

A aprovação vem do environment `banco-de-producao`, que tem o dono como revisor obrigatório e só aceita a branch
`main`. Sem aprovação nada é lido nem gravado na produção.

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
- Aprovar a migração da produção (e, na primeira vez, cadastrar os dois segredos do environment e rodar o ensaio).
- Testar no iPhone com o app instalado (área segura, teclado, "Nova versão disponível").
