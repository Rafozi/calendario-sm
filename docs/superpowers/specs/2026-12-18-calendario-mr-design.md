# Calendário MR — Design

**Data:** 2026-12-18
**Status:** aprovado em brainstorming, aguardando revisão da spec escrita
**Material de origem:** áudio de premissas (WhatsApp, 18/12/2026) e planilha `Calendário 2027 MR.xlsx`

## 1. Objetivo

Substituir a planilha anual por um webapp (PWA) compartilhado por link com o grupo do núcleo, que:

- mostra o calendário e a lista de registros conforme o nível de acesso de cada pessoa;
- **pré-cria** as sessões do ano a partir de premissas configuráveis, como eventos *pendentes de confirmação*;
- **alerta** quem edita sempre que um evento novo ou alterado esbarra em uma premissa;
- agrega ao calendário local os eventos do **calendário regional**, importados de xlsx/csv.

Fora de escopo: edição offline, notificações push, integração com Google Calendar, apps nativos de loja.

## 2. Conceitos

### 2.1 Registros

Todo item do calendário é um **registro**, de uma de duas categorias:

| | Evento | Informação |
|---|---|---|
| Exemplos | Sessões, casamentos, eventos regionais | Fase da lua, feriados, datas comemorativas, aniversário dos Mestres |
| Status | `pendente` → `confirmado` ou `descartado` | Sem status (sempre visível) |
| Premissas | Validado e gerado pelas premissas | Pode ser referência para uma regra; nunca é validado |

- Um dia aceita **qualquer número** de registros. Nenhum registro bloqueia o dia.
- A **hora é opcional** em qualquer registro. Com hora, a tela mostra `19h30 · Título`; sem hora, mostra só o título (no celular, um ponto colorido no dia).
- **Origem** do registro: `manual`, `motor` (sugerido por premissa), `calculado` (luas, feriados, aniversários) ou `regional` (importado).
- Registros regionais usam **uma cor única de "regional"**, seja qual for o tipo. Os locais usam a cor do tipo.

### 2.2 Tipos de registro

Cadastráveis pela tela, cada um com nome, categoria (evento ou informação), cor e, para eventos, a marcação **"é sessão"**.

- **"é sessão" ligado:** Escala, Transmissão da Assistência, Escala Anual, Casal, Instrutiva, Caráter Instrutivo, Direção, Quadro de Mestres, Extra irmandade.
- **"é sessão" desligado:** Casamento, Regional e outros eventos que não são sessão.

### 2.3 Dia, sábado e fim de semana "livre"

- Um dia é **livre** quando não tem nenhum evento de tipo "é sessão" com status `pendente` ou `confirmado`.
- Os `descartados` não contam.
- Informações, casamentos e regionais não tiram o "livre".
- **Fim de semana livre** é sábado e domingo livres.

## 3. Acesso

### 3.1 Níveis

| Nível | Pode | Horizonte | Vê não confirmados |
|---|---|---|---|
| Edição | Tudo: registros, premissas, usuários, convites, importação | Total | Sim |
| Visualização Total | Só ler | Total | Configurável |
| Visualização Parcial 1 | Só ler | Hoje + X meses (padrão 3), configurável | Configurável |
| Visualização Parcial 2 | Só ler | Hoje + Y meses (padrão 1), configurável | Configurável |

- As configurações valem **por nível**, não por pessoa.
- Pendentes aparecem com borda tracejada e o selo "a confirmar".
- Alertas de premissa e a tela de Premissas são **só para Edição**.
- Todos os níveis veem todos os tipos de registro, cada um dentro do seu horizonte.

### 3.2 Convites e cadastro

- Um Editor gera um **link de convite por nível** e o compartilha no WhatsApp.
- Quem clica informa **nome, e-mail e senha** e entra no nível definido pelo link.
- Cada convite tem validade (padrão 7 dias, configurável), limite de usos opcional, revogação a qualquer momento e o registro de quem entrou por ele.
- Convite para o nível **Edição** é sempre de **uso único, válido por 24h**.
- O Editor pode mudar o nível de um usuário ou desativá-lo.
- Recuperação de senha por e-mail (fluxo padrão do Supabase).

### 3.3 Biometria

- Com o PWA instalado (iOS/Android), depois do primeiro login por senha, o app oferece "Ativar entrada por biometria".
- Usa **passkeys (WebAuthn)**, com Face ID, Touch ID ou digital. A senha continua valendo como alternativa.
- Implementação: o Supabase Auth oferece passkeys nativas em **beta** desde maio/2026 (`auth.registerPasskey()`, ativado em Authentication → Passkeys). Por estar em beta, entra na fase 6 e o login por senha é sempre mantido.
- **Restrição:** a passkey fica presa ao domínio (relying party). Se o domínio mudar depois, por exemplo de `*.github.io` para um domínio próprio, todos precisarão cadastrar a biometria de novo. **Decidir o domínio final antes da fase 6.**

## 4. Arquitetura

```
┌─ GitHub Pages (PWA, repositório público) ────────┐
│  Telas (React + TypeScript + Vite)                │
│  Motor de premissas (TypeScript puro, sem I/O)    │
│  Calculadoras: luas, feriados, datas móveis       │
└────────┬─────────────────────────────────────────┘
         ↓ supabase-js (chave anon pública)
┌─ Supabase (plano gratuito) ──────────────────────┐
│  Auth: e-mail/senha + passkeys                    │
│  Postgres + Row Level Security                    │
└──────────────────────────────────────────────────┘
```

- **O motor roda no navegador** de quem edita, então os alertas aparecem na hora. Ele é um módulo isolado, com entrada e saída em dados puros, e poderia ser levado para uma Edge Function sem reescrever.
- **O repositório é público** (exigência do GitHub Pages gratuito). Fica exposto só o código; dados e permissões vivem no Supabase.
- **A segurança é aplicada no banco (RLS)**, não só na tela.
- Deploy por GitHub Actions a cada push na branch principal.

## 5. Dados

| Tabela | Campos principais |
|---|---|
| `niveis` | id, nome, tipo (`edicao`/`visualizacao`), horizonte_meses (null = total), ve_nao_confirmados |
| `usuarios` | id (= auth.uid), nome, email, nivel_id, convite_id, ativo |
| `convites` | id, token, nivel_id, expira_em, max_usos (null = ilimitado), usos, revogado, criado_por |
| `tipos_registro` | id, nome, categoria (`evento`/`informacao`), cor, e_sessao |
| `registros` | id, tipo_id, data, hora (null), titulo, descricao, status (`pendente`/`confirmado`/`descartado`, null para informação), origem, premissa_id (null), lote_id (null), chave_geracao (null), criado_por, atualizado_em |
| `lotes_importacao` | id, arquivo_nome, importado_em, importado_por, mapeamento (jsonb), total_linhas |
| `premissas` | id, modelo, tipo_alvo_id, parametros (jsonb), forca (`obrigatoria`/`preferencia`), ativa, descricao, ordem |
| `aniversarios` | id, nome, dia, mes |

- `chave_geracao` identifica de forma estável uma sugestão do motor, por exemplo `escala:2027-01:1`. Com ela, rodar "Gerar ano" de novo **não duplica** nada e **não mexe** em registros já confirmados, movidos ou descartados.
- `atualizado_em` serve de controle de concorrência otimista na edição (ver §9).

### 5.1 Regras de acesso (RLS)

- **Edição:** leitura e escrita em todas as tabelas.
- **Visualização**, em `registros`, lê só se todas as condições valerem:
  - `data <= hoje + horizonte_meses` (ou horizonte nulo);
  - `status` diferente de `descartado`;
  - `status = 'confirmado'`, ou o nível tem `ve_nao_confirmados`, ou a categoria é `informacao`.
- **Visualização** lê `tipos_registro` e o próprio registro em `usuarios`. **Não** lê `premissas`, `convites`, `lotes_importacao`, os outros usuários nem `aniversarios` (os aniversários chegam como registros).
- Cadastro por convite é uma função no banco (`security definer`) que valida o token, a validade, os usos e a revogação, e cria o usuário no nível do convite. Essa é a única porta de entrada de novos usuários.

## 6. Motor de premissas

### 6.1 Interface

```ts
validar(contexto: ContextoAno): Alerta[]
gerar(contexto: ContextoAno): Sugestao[]

ContextoAno = { ano, premissas (ativas), tipos, registros (do ano ± margem) }
Alerta = { forca, premissaId, registrosIds[], mensagem, correcaoSugerida? }
Sugestao = { tipoId, data, hora?, titulo, chaveGeracao, premissaId, motivo }
```

Cada **modelo de regra** implementa `validar` e, quando faz sentido, `gerar`.

### 6.2 Modelos de regra

| Modelo | Parâmetros principais |
|---|---|
| `recorrencia_mensal` | tipo, dia da semana, ocorrências (1ª, 3ª, 5ª…), meses |
| `data_fixa_anual` | tipo, lista de {dia, mês, nome} |
| `intervalo` | tipo, mínimo, máximo, ideal (de–até) em dias; ou "a cada N meses" |
| `dia_semana` | tipo, dias permitidos, dias preferidos |
| `condicao_livre` | tipo, exige (dia anterior / sábado / fim de semana) livre |
| `frequencia_minima` | tipo (ou "fim de semana livre"), quantidade, período (mês, bimestre, semestre, ano), exceto-se (tipo existir no período) |
| `janela_primeira` | tipo, data inicial e final da primeira ocorrência do ano |
| `ordem_primeiras` | sequência de tipos (vale só para as primeiras do ano) |
| `proximidade_alvo` | tipo origem, dia-alvo, tolerância ±N dias, meses (ex.: ímpares), tipo resultante, ação se falhar (criar extra) |
| `excecao_limitada` | tipo, situação (ex.: após Escala), máximo por ano |

Toda premissa tem **força** (`obrigatoria` → alerta 🔴; `preferencia` → aviso 🟡 e peso na nota da sugestão), **ativa** e **descrição** em texto livre. Premissas são criadas, editadas e excluídas pela tela, sempre a partir de um modelo. Lógica que nenhum modelo cobre vira um modelo novo numa versão futura.

### 6.3 Algoritmo de "Gerar ano"

1. **Informações calculadas:**
   - fases da lua (cálculo astronômico);
   - feriados nacionais, incluindo os móveis a partir da Páscoa: Carnaval, Sexta-feira Santa, Páscoa, Corpus Christi;
   - Dia das Mães (2º domingo de maio) e Dia dos Pais (2º domingo de agosto);
   - aniversários da tabela `aniversarios`.
2. **Fixos:** `recorrencia_mensal` e `data_fixa_anual`.
3. **Derivados:** `proximidade_alvo` converte ou cria a Transmissão; `frequencia_minima` com exceção cria as Extras irmandade.
4. **Flexíveis, em sequência, respeitando `ordem_primeiras`:** Quadro de Mestres → Direção → Caráter Instrutivo → Instrutivas e as demais ocorrências. Para cada ocorrência:
   - gera as datas candidatas da janela;
   - descarta as que ferem premissas **obrigatórias**;
   - dá nota às restantes pelas **preferências**;
   - escolhe a maior nota (desempate pela data mais cedo).

   Cada escolha entra no contexto antes da próxima, por causa dos intervalos.
5. **Conferência final:** `validar` no ano inteiro (mês sem fim de semana livre, semestre sem Casal etc.).
6. Se não houver data válida, o motor **não força**: gera um alerta "Não foi possível sugerir X em Y" com a regra que impediu.

Toda sugestão traz um **motivo** legível, por exemplo: *"Instrutiva em 16/05: domingo, sábado livre, 70 dias da anterior (ideal 60–75)."*

### 6.4 Alertas ao editar

- Ao criar ou mover um evento, o motor roda `validar` no ano **com a mudança simulada** e compara com o estado atual.
- Mostra só os alertas **causados ou resolvidos** pela mudança, com sugestão de correção quando possível ("Mover para 23/05 resolve").
- Alertas **não impedem** salvar.

### 6.5 Premissas iniciais (do áudio)

Entram pré-cadastradas na fase 2; força e parâmetros são ajustáveis depois.

1. **Escala:** 1º e 3º sábado de cada mês. *Obrigatória.*
2. **Transmissão da Assistência:** nos meses ímpares, a Escala a ±3 dias do dia 22 vira Transmissão; se nenhuma estiver na janela, cria uma Transmissão extra. *Obrigatória.*
3. **Escalas Anuais:** 06/01, 10/02, 27/03, 23/06, 22/07, 10/09, 01/11 e 24/12. Cada uma com nome próprio (a definir). *Obrigatória.*
4. **Casal:** 1 por semestre, obrigatoriamente em 5º sábado; todos os 5º sábados ficam reservados (pendentes). *Obrigatória.*
5. **Extra irmandade:** 1 quinta-feira a cada 2 meses, exceto quando houver Transmissão extra no período. *Preferência.*
6. **Caráter Instrutivo:** ≥ 1 por ano, de preferência no 1º semestre, numa sexta ou sábado de fim de semana livre. Quantidade *obrigatória*; o resto *preferência*.
7. **Instrutiva, primeira do ano:** entre o fim de fevereiro e o começo de março, depois do Caráter Instrutivo (cerca de 2 semanas a 1 mês). *Preferência.*
8. **Instrutiva, intervalo:** 60–80 dias entre uma e outra (*obrigatória*), ideal 60–75 (*preferência*).
9. **Instrutiva, dia:** domingo (*obrigatória*), com sábado livre (*preferência*). Depois de uma Escala, no máximo 1 vez por ano (*preferência*).
10. **Direção:** primeira entre janeiro e fevereiro, de preferência no começo de fevereiro. Depois, a cada ~3 meses, de preferência em sábado livre.
11. **Quadro de Mestres:** quinta-feira, primeira em janeiro ou no começo de fevereiro, depois ~1 a cada 2 meses. Pode cair logo após a Transmissão.
12. **Ordem das primeiras do ano:** Quadro de Mestres → Direção → Caráter Instrutivo. *Obrigatória*, só para as primeiras.
13. **Fim de semana livre:** ≥ 1 sábado e domingo livres por mês. *Obrigatória.*

## 7. Importação do calendário regional

1. O Editor envia um `.xlsx` ou `.csv` (leitura no navegador com SheetJS).
2. **Mapeamento de colunas:** data, título e, opcionalmente, hora, descrição e tipo. O mapeamento fica salvo no lote e é sugerido na próxima importação.
3. **Prévia:**
   - linhas inválidas, com o motivo;
   - **duplicados**, por data + título normalizado, que são pulados (permite reimportar uma versão atualizada);
   - alertas de premissa causados pelos novos eventos.
4. Confirmar grava os registros como `evento`, `confirmado`, origem `regional`, ligados ao lote.
5. **Desfazer lote** remove todos os registros daquele lote.

O formato real do arquivo regional ainda não é conhecido. **Pendência:** obter um arquivo de exemplo antes da fase 5.

## 8. Telas

Navegação: barra inferior no celular e menu lateral no computador.

| Perfil | Abas |
|---|---|
| Visualização | Calendário · Lista |
| Edição | Calendário · Lista · Registrar · Premissas · Mais |

**Calendário**
- Mês com a semana começando na segunda.
- No computador, cada dia lista hora e título; no celular, pontos coloridos, e tocar no dia abre a lista do dia.
- Cores por tipo, cor única para regionais, pendentes tracejados, informações em estilo discreto.
- Filtros por tipo e por local/regional, mais uma legenda.
- Meses além do horizonte aparecem bloqueados, com o aviso "disponível a partir de…".

**Lista**
- Registros de hoje em diante, do mais próximo ao mais distante, agrupados por mês.
- Cada item mostra data, dia da semana, "em N dias", hora, tipo e título.
- "Ver anteriores" mostra os passados do mais recente ao mais antigo. Mesmos filtros do calendário.

**Registrar** (Edição)
- **Pendentes:** sugestões com motivo; botões Confirmar, Mover e Descartar; confirmação em lote.
- **Novo/editar:** formulário com painel de alertas ao vivo.
- **Importar regional:** os passos da §7 e o histórico de lotes.

**Premissas** (Edição)
- Lista por tipo, com descrição, força e o botão ativar/desativar.
- Criar ou editar a partir de um modelo (o formulário muda conforme o modelo), com prévia de quantos alertas a regra geraria no ano atual.
- Botão **Gerar ano**.

**Mais** (Edição)
- Usuários e convites.
- Níveis.
- Tipos de registro.
- Aniversários.
- Exportar dados (CSV/xlsx).

**Entrar**
- Pelo convite: nome, e-mail e senha.
- Login normal: senha ou biometria.
- Recuperação de senha.
- Dica de "Adicionar à tela inicial" e oferta de biometria.

## 9. Erros, offline e operação

- **Offline:** o app abre com os últimos dados vistos e o aviso "offline, atualizado em…". Escrever exige conexão.
- **Concorrência:** ao salvar, compara `atualizado_em`. Se alguém alterou antes, aparece "este registro foi alterado por outra pessoa", com as opções Recarregar ou Sobrescrever.
- **Convite inválido** (expirado, revogado ou esgotado): mensagem clara e a orientação de pedir um novo link.
- **Falha ao salvar:** o formulário mantém o que foi digitado e permite tentar de novo.
- **Supabase gratuito:**
  - o projeto pausa após 7 dias sem uso e não tem backup automático;
  - um GitHub Action semanal acessa o projeto, para ele não pausar, e exporta um backup (em artefato privado ou outro destino privado, **nunca no repositório público**);
  - há também a exportação manual em "Mais".

## 10. Testes

- **Motor (Vitest):** um teste por modelo de regra e um por premissa da §6.5 sobre 2027. Exemplos:
  - a Escala de 16/01 vira Transmissão;
  - nenhum par de Instrutivas fica a menos de 60 dias;
  - todo mês tem fim de semana livre;
  - "Gerar ano" duas vezes não duplica.
- **Calculadoras:** feriados móveis e fases da lua de 2027 conferidos com a planilha atual.
- **RLS:** testes SQL garantindo, por exemplo, que um usuário Parcial 2 não lê registros além de 1 mês nem pendentes (com a opção desligada), mesmo pela API direta.
- **E2E (Playwright):** convite → cadastro → visualização com horizonte; registro com alerta; confirmação de pendente.

## 11. Fases de entrega

| Fase | Entrega | Pronto quando |
|---|---|---|
| 1. Base | Supabase + RLS, convites e cadastro, níveis, tipos, registro manual, Calendário, Lista, calculadoras de informação, PWA instalável, deploy no Pages | O grupo acessa pelo link, cada nível vê só o que deve |
| 2. Alertas | Motor `validar`, premissas da §6.5 cadastradas, painel de alertas | Criar uma Instrutiva a 50 dias da anterior gera alerta 🔴 |
| 3. Geração | Motor `gerar`, Gerar ano, caixa de pendentes | 2027 gerado do zero, revisado e confirmado; substitui a planilha |
| 4. Premissas na tela | CRUD de premissas por modelo, prévia de impacto | Uma premissa criada pela tela muda a geração e os alertas |
| 5. Regional | Importação xlsx/csv, mapeamento, lotes, desfazer | Arquivo regional real importado sem duplicar na reimportação |
| 6. Biometria e acabamento | Passkeys, exportação, backup semanal | Login por Face ID ou digital no PWA instalado (iOS e Android) |

## 12. Pendências

- Nomes de cada Escala Anual (ex.: 27/03 "Ressurreição do Mestre", 22/07 "Aniversário UDV", 10/09 "Aniversário do Núcleo Samaúma", 01/11 "Confirmação", 24/12 "Natal").
- Arquivo de exemplo do calendário regional (antes da fase 5).
- Lista de aniversários dos Mestres (a planilha de 2027 serve de ponto de partida).
- Domínio definitivo (antes da fase 6, por causa das passkeys).
- Quem cria a conta Supabase e o repositório GitHub, e com qual usuário.
