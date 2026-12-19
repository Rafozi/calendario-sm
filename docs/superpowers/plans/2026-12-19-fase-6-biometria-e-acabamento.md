# Fase 6 — Biometria e acabamento: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entrar com Face ID / digital (passkeys) no app instalado; exportar os dados (CSV e backup JSON) pela tela; backup semanal automático, criptografado, que também mantém o Supabase acordado.

**Architecture:**
- **Biometria:** passkeys nativas do Supabase Auth (beta desde 28/05/2026, supabase-js ≥ 2.105; o projeto usa 2.120.1). O cliente liga `auth.experimental.passkey`. A pessoa entra uma vez com senha, ativa a biometria no aparelho e, dali em diante, usa "Entrar com biometria" (credencial descobrível, sem digitar e-mail). Relying Party ID de produção: `rafozi.github.io` (decisão do usuário; mudar de domínio exige recadastrar a biometria, a senha continua valendo). Dev: `localhost`.
- **Exportar:** página em Mais, só Edição; CSV de registros (Excel em português: `;`, BOM UTF-8) e backup JSON completo do que o editor lê.
- **Backup semanal:** GitHub Action (seg e qui) roda `scripts/backup.mjs` com a chave `service_role` de produção (segredo do GitHub), comprime e criptografa com `openssl` (AES-256, PBKDF2) usando a senha `BACKUP_SENHA` (segredo), e guarda como artefato por 90 dias. O repositório é público: nada vai aberto. Restauração por `scripts/restaurar.mjs`.

**Tech Stack:** React 19 + TypeScript, supabase-js 2.120, Vitest, Playwright (Chromium com autenticador virtual via CDP), GitHub Actions, Node 22.

**Spec:** `docs/superpowers/specs/2026-12-18-calendario-mr-design.md` (§3.3, §8 Entrar/Mais, §9 Supabase gratuito, §11 fase 6).

## Global Constraints

- Nunca imprimir valores de `.env.test` nem chaves. A chave `service_role` de produção só existe como segredo do GitHub; nenhum código do app (navegador) a usa.
- Textos em português do Brasil. Nome genérico do recurso na tela: **biometria** ("Face ID ou digital").
- Biometria é opcional: a senha sempre funciona. Se o navegador não suporta (`!window.PublicKeyCredential`), nada de biometria aparece.
- Sem migração de banco nesta fase.
- Comandos: `npm test`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:integracao`, `npm run test:e2e`, build com `VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Não fazer push.

## Interfaces já existentes

- `src/dados/supabase.ts` (cliente do app), `src/app/sessao.tsx` (`useSessao()` → `{ usuario, nivel, editor, sair, recarregar, … }`; recarrega no evento `SIGNED_IN`).
- `src/app/paginas/Entrar.tsx` (login por senha), `src/app/componentes/Navegacao.tsx` (para não-editores mostra um botão `Sair`), `src/app/paginas/mais/Mais.tsx` (lista de links + `Sair`), `src/app/App.tsx` (rotas; `RequerLogin`, `ed(...)`).
- `src/dados/tabelasBackup.ts`: `TABELAS_BACKUP` (ordem de restauração), `TabelaBackup`, `interface Backup { versao: 1; gerado_em; tabelas }`.
- `tests/integracao/ambiente.ts`: `RODADA`, `admin`, `criarConvite`, `cadastrar`, `limpar`.

## API de passkeys do supabase-js (do guia oficial)

```ts
createClient(url, key, { auth: { /* … */ experimental: { passkey: true } } })
const { data, error } = await supabase.auth.registerPasskey();      // usuário logado; data: { id, friendly_name?, created_at }
const { data, error } = await supabase.auth.signInWithPasskey();    // descobrível; data.session, data.user; dispara SIGNED_IN
const { data } = await supabase.auth.passkey.list();                // [{ id, friendly_name, created_at, last_used_at? }]
await supabase.auth.passkey.delete({ passkeyId });
```
Códigos de erro (`error.code`): `passkey_disabled`, `too_many_passkeys`, `webauthn_credential_exists`, `webauthn_credential_not_found`, `webauthn_challenge_not_found`, `webauthn_challenge_expired`, `webauthn_verification_failed`; cancelar o diálogo do aparelho também devolve `error` (o `NotAllowedError` do navegador). **Confira os nomes reais nos tipos de `node_modules/@supabase/auth-js`** antes de usar; se divergirem, siga os tipos e anote no relatório.

---

### Task 1: Biometria (passkeys)

**Files:**
- Modify: `src/dados/supabase.ts` (liga `experimental: { passkey: true }`)
- Create: `src/dados/biometria.ts`, `src/dominio/biometria.ts`, `src/app/paginas/Conta.tsx`, `src/app/componentes/OfertaBiometria.tsx`
- Modify: `src/app/paginas/Entrar.tsx`, `src/app/App.tsx` (rota `/conta` com `RequerLogin`), `src/app/componentes/Navegacao.tsx`, `src/app/paginas/mais/Mais.tsx`, `src/app/paginas/Calendario.tsx` (mostra a oferta no topo), `src/app/estilo.css`
- Test: `tests/dominio/biometria.test.ts`, `tests/e2e/biometria.spec.ts`

**Produces:**
- `src/dominio/biometria.ts` (puro): `mensagemErroBiometria(erro: { code?: string; name?: string; message?: string } | null): string` — `NotAllowedError`/cancelado → `Biometria cancelada.`; `webauthn_credential_not_found` → `Este aparelho não tem biometria cadastrada para o calendário. Entre com a senha e ative em Minha conta.`; `webauthn_credential_exists` → `A biometria deste aparelho já está ativa.`; `too_many_passkeys` → `Limite de aparelhos atingido. Remova um em Minha conta.`; `passkey_disabled` → `A biometria está desligada no servidor.`; `webauthn_challenge_expired`/`webauthn_challenge_not_found` → `O tempo acabou. Tente de novo.`; outros → `Não foi possível usar a biometria. Tente de novo ou entre com a senha.`. E `chaveOfertaDispensada(userId: string) = \`biometria-oferta-dispensada:${userId}\``.
- `src/dados/biometria.ts`: `suportaBiometria(): Promise<boolean>` (`window.PublicKeyCredential` existe **e** `PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()` é true; qualquer exceção → false), `ativarBiometria(): Promise<void>`, `entrarComBiometria(): Promise<void>`, `listarBiometrias(): Promise<{ id: string; nome: string; criadaEm: string; usadaEm: string | null }[]>`, `removerBiometria(id: string): Promise<void>` — todas lançam um `Error` com `message = mensagemErroBiometria(error)` quando o Supabase devolve erro.

**Comportamento:**
- **Entrar:** se `suportaBiometria()`, acima do formulário, botão `Entrar com biometria` (classe padrão) e, abaixo dele, `ou use e-mail e senha`. Sucesso → `navegar('/')`. Erro → mensagem em `.erro`. Troque o título `Calendário MR` por `Calendário Samaúma`.
- **Minha conta** (`/conta`, qualquer pessoa logada): título `Minha conta`; `Nome`, `Nível` (de `useSessao`). Seção `Biometria`:
  - não suportada: `Este aparelho ou navegador não oferece biometria. Use e-mail e senha.`
  - suportada: lista dos aparelhos (`nome` ou `Aparelho sem nome`, `ativada em dd/mm/aaaa`, `último uso dd/mm/aaaa` se houver) com botão `Remover` (confirm `Remover a biometria deste aparelho da sua conta?`), e o botão `Ativar biometria neste aparelho` (após sucesso recarrega a lista e mostra `Biometria ativada. Da próxima vez toque em "Entrar com biometria".`).
  - Botão `Sair` (secundario) no fim.
- **Navegação:** para não-editores, o botão `Sair` da barra vira um link `Conta` para `/conta`. Em `Mais`, acrescente o item `Minha conta e biometria` (link `/conta`) no topo da lista.
- **Oferta** (`OfertaBiometria`, no topo do Calendário): aparece só se `suportaBiometria()`, a pessoa não tem nenhuma biometria (`listarBiometrias()` vazia) e `localStorage[chaveOfertaDispensada(id)]` não existe. Texto: `Entrar mais rápido? Ative o Face ID ou a digital neste aparelho.` Botões `Ativar` (chama `ativarBiometria`, some ao concluir) e `Agora não` (grava a chave e some). Erros de rede ao listar → não mostra nada.

**E2E** (`tests/e2e/biometria.spec.ts`) — Chromium com autenticador virtual:
```ts
const cdp = await page.context().newCDPSession(page);
await cdp.send('WebAuthn.enable');
await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
  protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
  isUserVerified: true, automaticPresenceSimulation: true } });
```
Cenário: cadastra um editor pelo convite (padrão dos outros specs) → vê a oferta no Calendário → `Ativar` → vai em `#/conta` e vê 1 aparelho → `Sair` → em `#/entrar` clica `Entrar com biometria` → vê a aba `Calendário`. `afterAll(limpar)`. **O projeto dev precisa ter passkeys ligadas (RP ID `localhost`, origem `http://localhost:5173`)** — o usuário faz isso no painel. Se o teste falhar com `passkey_disabled`, deixe o spec pronto, rode só os outros e relate.

- [ ] **Step 1:** Escrever `tests/dominio/biometria.test.ts` (uma expectativa por código de erro + cancelamento + desconhecido + chave da oferta), ver falhar, implementar `src/dominio/biometria.ts`, ver passar.
- [ ] **Step 2:** Implementar dados, páginas, oferta, navegação.
- [ ] **Step 3:** Escrever o e2e e rodar `npm run test:e2e`.
- [ ] **Step 4:** `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, build.
- [ ] **Step 5:** Commit `feat(biometria): entrar com Face ID ou digital (passkeys)`.

---

### Task 2: Exportar dados (página)

**Files:**
- Create: `src/dominio/exportar.ts`, `src/app/paginas/mais/Exportar.tsx`, `src/dados/exportar.ts`
- Test: `tests/dominio/exportar.test.ts`
- **Não** mexa em `App.tsx` nem `Mais.tsx` (o coordenador liga a rota `/mais/exportar` e o link depois).

**Produces:**
- `src/dominio/exportar.ts` (puro):
  - `registrosParaCsv(registros: Registro[], tipos: TipoRegistro[]): string` — começa com `\uFEFF`; separador `;`; quebra de linha `\r\n`; cabeçalho `Data;Dia;Hora;Tipo;Título;Situação;Origem;Descrição`; `Data` em `dd/mm/aaaa`; `Dia` = `DIAS_SEMANA_CURTOS`; `Hora` `HH:MM` ou vazio; `Tipo` = nome do tipo (ou `tipo removido`); `Situação` = `confirmado`/`pendente`/`descartado` (ou vazio); campos com `;`, `"` ou quebra de linha vão entre aspas, com `"` dobradas. Ordena por data e hora (sem hora primeiro).
  - `nomeArquivo(prefixo: string, hoje: DataISO, ext: string)` → `${prefixo}-${hoje}.${ext}`.
- `src/dados/exportar.ts`: `listarRegistrosParaExportar(de: DataISO, ate: DataISO): Promise<Registro[]>` (inclui descartados), `montarBackup(): Promise<Backup>` (lê cada tabela de `TABELAS_BACKUP` com `select('*')`, ordenado pela chave primária quando houver `id`; `gerado_em = new Date().toISOString()`).
- `Exportar.tsx`: título `Exportar dados`. Bloco 1 `Planilha (CSV)`: seletor `Ano` (do ano atual −1 até +2, padrão `anoDePlanejamento()` de `src/dominio/datas.ts`) com a opção `Todos os anos`; checkbox `Incluir descartados` (padrão desmarcado); botão `Baixar CSV` → baixa `calendario-{ano|todos}-{hoje}.csv` via `Blob` + `URL.createObjectURL` + `<a download>`. Bloco 2 `Backup completo (JSON)`: texto `Todas as tabelas que você vê no app, para guardar ou restaurar.`; botão `Baixar backup` → `backup-calendario-{hoje}.json` (`JSON.stringify(b, null, 2)`). Mostra `Preparando…` durante e `Não foi possível exportar. Tente de novo.` em erro.

- [ ] **Step 1:** Testes de `registrosParaCsv` (BOM, cabeçalho, aspas, ordem, hora vazia, tipo removido) e `nomeArquivo`; ver falhar; implementar; ver passar.
- [ ] **Step 2:** Dados e página.
- [ ] **Step 3:** `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, build.
- [ ] **Step 4:** Commit `feat(exportar): CSV e backup JSON pela tela`.

---

### Task 3: Backup semanal criptografado

**Files:**
- Create: `scripts/backup.mjs`, `scripts/restaurar.mjs`, `.github/workflows/backup.yml`, `docs/operacao/backup.md`
- Test: `tests/integracao/backup.test.ts`

**`scripts/backup.mjs`** (Node 22, ESM, sem TypeScript): exporta `async function exportarTudo(cliente)` que devolve o objeto `Backup` (mesma forma de `src/dados/tabelasBackup.ts`; repita a lista de tabelas no script e mantenha um comentário apontando para esse arquivo) e, quando executado direto (`import.meta.url === pathToFileURL(process.argv[1]).href`), lê `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` do ambiente (erro claro se faltar), pagina cada tabela de 1000 em 1000 (`range`), acrescenta `auth_usuarios: [{ id, email, created_at }]` (via `auth.admin.listUsers`, paginado) só para referência, e escreve o JSON em `stdout`. Nunca imprime a chave.

**`scripts/restaurar.mjs`**: uso `node scripts/restaurar.mjs backup.json` com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente. Para cada tabela em `TABELAS_BACKUP`, **exceto `usuarios`** (dependem de contas do Auth, que o backup não recria), faz `upsert` em lotes de 500 (`onConflict` pela chave primária). Antes, zera as colunas que apontam para `usuarios` (descubra quais em `supabase/migrations/`, ex.: `convites.criado_por`) quando o id não existir em `usuarios` do destino. Pede confirmação digitando o ref do projeto (lido de `SUPABASE_URL`) antes de escrever. Imprime quantas linhas por tabela.

**`.github/workflows/backup.yml`:**
```yaml
name: Backup
on:
  schedule: [{ cron: '0 9 * * 1,4' }]   # seg e qui, 06:00 em Brasília — também evita a pausa do Supabase gratuito
  workflow_dispatch:
permissions: { contents: read }
jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - name: Exportar e criptografar
        env:
          SUPABASE_URL: ${{ secrets.VITE_SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
          BACKUP_SENHA: ${{ secrets.BACKUP_SENHA }}
        run: |
          test -n "$SUPABASE_SERVICE_ROLE_KEY" -a -n "$BACKUP_SENHA" || { echo "Faltam os segredos SUPABASE_SERVICE_ROLE_KEY e BACKUP_SENHA"; exit 1; }
          set -o pipefail
          node scripts/backup.mjs | gzip -9 | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_SENHA -out backup.json.gz.enc
          test -s backup.json.gz.enc
      - uses: actions/upload-artifact@v4
        with: { name: 'backup-${{ github.run_number }}', path: backup.json.gz.enc, retention-days: 90, if-no-files-found: error }
```

**`docs/operacao/backup.md`:** o que é salvo e quando; como cadastrar os dois segredos (`gh secret set SUPABASE_SERVICE_ROLE_KEY --repo Rafozi/calendario-sm` e `gh secret set BACKUP_SENHA --repo Rafozi/calendario-sm`, que pedem o valor sem mostrar; a chave está no painel do Supabase de **produção** → Project Settings → API Keys → `service_role`); guardar a senha num lugar seguro (sem ela o backup não abre); rodar na hora pelo botão "Run workflow" em Actions → Backup; baixar o artefato; abrir:
```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in backup.json.gz.enc -pass pass:SUA_SENHA | gunzip > backup.json
```
e restaurar (`SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/restaurar.mjs backup.json`), avisando que contas não são restauradas (as pessoas entram de novo por convite) e que o export manual fica em Mais → Exportar dados.

**`tests/integracao/backup.test.ts`:** importa `exportarTudo` de `../../scripts/backup.mjs` (acrescente um `scripts/backup.d.mts` mínimo ou `// @ts-expect-error` se o TypeScript reclamar) e roda com o `admin` do dev: o resultado tem `versao: 1`, todas as tabelas de `TABELAS_BACKUP` como arrays, `niveis` com 4 linhas, `premissas` com ≥ 29. Teste também o ciclo de criptografia localmente com `child_process` (`echo '{}' | gzip | openssl enc … -pass pass:x` e o caminho inverso devolvendo `{}`).

- [ ] **Step 1:** Escrever o teste de integração; ver falhar; implementar `backup.mjs`; ver passar.
- [ ] **Step 2:** `restaurar.mjs` (teste manual: rode contra o **dev** com um backup do próprio dev e confirme que nada muda nas contagens; nunca rode contra produção).
- [ ] **Step 3:** Workflow e documento. Valide o YAML (`npx --yes yaml-lint .github/workflows/backup.yml` ou `node -e` com o pacote `yaml` se existir; senão revise à mão).
- [ ] **Step 4:** `npm run test:integracao`, `npm test`, `npx tsc --noEmit -p tsconfig.app.json`.
- [ ] **Step 5:** Commit `feat(backup): backup semanal criptografado e restauração`.

## Ordem de execução

Tasks 1, 2 e 3 em paralelo (arquivos separados). Depois o coordenador: liga `/mais/exportar` (rota `ed(<Exportar />)` e item `Exportar dados` em `Mais`), roda tudo, faz push. O usuário: liga passkeys no painel (dev e produção) e cadastra os dois segredos do GitHub; então o coordenador dispara o workflow Backup uma vez e confere o artefato.
