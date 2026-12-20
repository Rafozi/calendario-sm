# Auditoria completa — 20/12/2026

Nota final (avaliador independente): **7,2 / 10**. Pesos: Dados 45%, Layout/UX 30%, Arquitetura 25%.

| Área | Nota do especialista | Nota calibrada |
|---|---|---|
| Arquitetura técnica | 7,0 | 7,2 |
| Layout e experiência | 7,6 | 7,5 |
| Validação de dados | 7,4 | 7,0 |

## Revisão independente (4º agente)

Conferiu as afirmações no código, rodou os testes, o build e a sonda de dados de 2026 a 2032.

**Ajustes nas conclusões dos especialistas**
- Limite de 1000 linhas: o risco existe, mas o volume atual (~190 registros/ano) está longe dele. Rebaixado de Alta para Média.
- Recarga automática do PWA: acontece logo ao abrir o app, não no meio do uso. Média.
- Duas sessões no mesmo dia: **confirmado**, 11 casos entre 2026 e 2031. Em 2027 (já gerado): **22/07, Recriação da UDV + Quadro de Mestres**.
- Transmissão nasce "a confirmar" mesmo sendo obrigatória: confirmado.

**O que os três deixaram passar**
- O 2027 já gravado no banco provavelmente tem o choque de 22/07. Corrigir o motor não muda o que já está gravado.
- O "Gerar" não confere se leu todos os registros antes de calcular.

**As 8 correções prioritárias**
1. Regra "uma sessão por dia" no motor, com teste de 2026 a 2032 (Dados, M). *Precisa de decisão do dono.*
2. Revisar 2027 no banco depois da regra definida (Dados, P).
3. Situação da Transmissão: pendente ou confirmada (Dados, P). *Precisa de decisão do dono.*
4. Botão "Voltar" nas subpáginas e formulários (UX, P).
5. Paginar as leituras de registros e chaves (Arquitetura/Dados, P).
6. Tratar 29/02 em data fixa e validar o dia do aniversário (Dados, P).
7. Alvos de toque de 44px e estado de carregamento na Lista e em Convites (UX, P).
8. Aviso de nova versão no PWA e cancelamento de respostas antigas ao trocar de mês (Arquitetura, P/M).

Fora do top 8: compactar Pendentes, dividir o código em partes, fórmula no CSV, CI com lint e migrações automáticas, e "excluir registro gerado faz ele voltar" (*precisa de decisão do dono*: excluir deve virar descartar?).

---

Os relatórios completos estão abaixo, na ordem: arquitetura, layout, dados.

---

# Auditoria de Arquitetura Técnica — Calendário Samaúma

## 1. Nota: 7,0 / 10
Domínio puro e bem testado (115 testes unitários passando, `tsc` limpo), RLS como fronteira de segurança correta e backup cifrado automatizado. Perde pontos na camada de dados do cliente (sem cache, sem paginação nas leituras longas, sem proteção contra respostas fora de ordem), bundle único de 637 kB, atualização de PWA que pode recarregar no meio de uma edição e migrações aplicadas à mão.

## 2. Pontos fortes
- Camadas bem separadas: `dominio/` não importa React nem Supabase; `dados/` é fino; `app/` só orquestra.
- Motor (`gerar`/`validar`) e calculadoras cobertos por testes unitários; CI roda `npm test` + `tsc -b` antes do deploy (`.github/workflows/deploy.yml`).
- RLS aplica horizonte de meses e papel de editor no banco (`20261218000002_rls.sql:31-44`); `RequerEditor` é só UX.
- Concorrência otimista na edição via `atualizado_em` (`dados/registros.ts:39-46`).
- Backup 2×/semana cifrado AES-256/PBKDF2, que também mantém o Supabase free acordado.
- Exportação já pagina (`dados/exportar.ts:8-20`).

## 3. Problemas

### Alta
1. **Leituras longas sem paginação → dados somem silenciosamente.** `listarRegistros` (`dados/registros.ts:18-24`) não usa `range`, e o servidor tem `max_rows: 1000` (`supabase/config.jsonc:20`). A Lista pede ~1.166 dias (`Lista.tsx:20`), a Busca ~1.900 dias (`BuscaRegistros.tsx:17`) e `useContextoAnos` 3 anos (Premissas/Registrar). Ordenado por data asc, o corte elimina justamente os registros **futuros**. Impacto: lista/busca incompletas e validação de premissas com alertas falsos. Volume real por ano: a confirmar. Correção: reutilizar `todasAsPaginas` de `exportar.ts` em `listarRegistros`, ou busca no servidor (`ilike` + limite).
2. **Atualização do PWA pode recarregar no meio de uma edição.** `registerType: 'autoUpdate'` (`vite.config.ts:9`) + `registerSW({ immediate: true })` (`main.tsx:11`) recarrega a página quando uma versão nova assume. Impacto: perda do que estava sendo digitado em Registrar/PremissaForm. Correção: `registerType: 'prompt'` com aviso "Nova versão — atualizar", ou recarregar só em rotas sem formulário.

### Média
3. **Condição de corrida ao trocar de mês.** `useDadosCalendario.ts:14-29` não cancela nem ignora respostas antigas; navegar rápido pode deixar o mês anterior sobrescrever o atual. Correção: flag `ativo`/`AbortController` no efeito.
4. **Sem cache em memória nem pré-carga.** Cada troca de mês busca de novo `tipos` e `registros`; `listarTipos` é chamado em 5 lugares (`useDadosCalendario`, `useContextoAnos`, `Pendentes.tsx:48`, `Registrar.tsx:39`…). A busca baixa ~5 anos toda vez que é aberta. Impacto: sensação de lentidão e tráfego. Correção: TanStack Query (ou cache próprio com SWR), pré-carga do mês anterior/seguinte, `tipos` com `staleTime` longo.
5. **Bundle único de 637 kB (194 kB gzip).** Todas as 20 rotas importadas estaticamente (`App.tsx:4-23`); `astronomy-engine`, usado só em telas de editor (`Premissas`, `mais/Informacoes`), entra no carregamento inicial (verificado pelo build). Correção: `React.lazy` nas rotas de editor e `mais/*`.
6. **Cache offline cresce sem limite e não é limpo ao sair.** Chave `dados:${de}:${ate}` (`useDadosCalendario.ts:12`); na Lista ela muda todo dia (depende de `hoje`), acumulando entradas no localStorage até estourar a cota (erro engolido em `cacheOffline.ts:7`), e o cache de ontem não é encontrado offline. `sair()` só faz `signOut` (`sessao.tsx:41`): os dados ficam no aparelho (ruim em celular compartilhado). Correção: chave por mês, LRU, e limpar `calmr:*` no logout; ou runtimeCaching do Workbox para a API.
7. **Todo erro vira "offline".** `useDadosCalendario.ts:20` trata 401, falha de RLS ou bug como "Sem conexão"; 14 `catch {}` silenciosos em `src/app`; nenhuma telemetria. Correção: distinguir `navigator.onLine` e o tipo de erro; registrar erros (Sentry ou tabela de logs).
8. **Automação incompleta no CI.** O deploy não roda `oxlint` (hoje 8 avisos `set-state-in-effect`), nem e2e/integração; migrações dependem de `supabase db push` manual (`docs/operacao/supabase.md:18-22`), então é possível publicar código que exige uma migração ainda não aplicada. Correção: lint no CI; integração+e2e contra um projeto Supabase de staging; job `supabase db push` com aprovação manual.

### Baixa
9. **Agrupamento por mês triplicado**: `dominio/lista.ts:11-24`, `BuscaRegistros.tsx:24-34`, `Pendentes.tsx:12-22` (os dois últimos com `find` O(n·g)). Correção: exportar `agrupar` de `lista.ts`.
10. **Tipagem fraca nas fronteiras.** Sem tipos gerados do Supabase (`supabase gen types`); 8 casts `as unknown as Params…` em `motor/gerar.ts` (95-242); `data as Premissa[]`. `strict` não explícito no `tsconfig.app.json` (TS 7 o liga por padrão — a confirmar). Correção: tipos gerados, uniões discriminadas por `modelo`, `"strict": true` explícito.
11. **Contexto de sessão recria `value` a cada render** (`sessao.tsx:45`), rerenderizando todos os consumidores. Correção: `useMemo`.
12. **12 estilos inline** (Filtros, Legenda, telas `mais/*`). Correção: classes em `estilo.css`.
13. **Nada se atualiza sozinho**: sem refetch ao voltar o foco ou reconectar (`visibilitychange`/`online`), sem Supabase Realtime; a mudança de outro editor só aparece depois de navegar.

## 4. Top 5 melhorias (automatizar + mais responsivo)
1. **Camada de dados com cache** (TanStack Query): SWR, pré-carga de meses vizinhos, refetch no foco/reconexão, cancelamento de respostas antigas e paginação em `listarRegistros`. Resolve 1, 3, 4 e 13. Esforço **M**.
2. **Pipeline de CI completo**: lint + typecheck + unitários + integração/e2e contra Supabase de staging + migrações aplicadas pelo workflow com aprovação. Esforço **M**.
3. **Code splitting**: `React.lazy` nas rotas de editor e `mais/*`, `manualChunks` para `supabase-js` e `astronomy-engine`. Estimativa: corta >40% do JS inicial para quem só lê. Esforço **P**.
4. **PWA com aviso de atualização** (`prompt`) + cache offline por mês com limpeza e apagamento no logout; opcional Realtime para o calendário se atualizar sozinho. Esforço **P/M**.
5. **Tipos gerados do Supabase + parâmetros de premissa tipados**, e unificação do agrupamento por mês e da busca de `tipos`. Menos casts, menos duplicação, menos bugs silenciosos. Esforço **M**.

Verificado: `npm test` (20 arquivos, 115 testes ok), `tsc --noEmit` (0 erros), build com env falsa (chunk de 636,99 kB, aviso >500 kB), `oxlint` (8 avisos). Não rodei integração nem e2e.

---

# Auditoria de Layout e UX — Calendário Samaúma

## 1. Nota: 7,6 / 10
Sistema visual coeso e contido (tokens claros, um único verde usado com disciplina, cores dos tipos preservadas, inputs a 16px). Perde pontos por ações densas com alvos de toque abaixo de 44px, telas sem estado de carregamento ou sem caminho de volta no PWA instalado, e por uma fila de Pendentes que no iPhone exige rolagem excessiva.

## 2. Pontos fortes
- Tokens no topo de `estilo.css` (l.3–31); verde só em ação primária, aba ativa e "hoje" (`.dia.hoje .numero`, l.197).
- Inputs/selects com `font-size:1rem` (l.87): sem zoom do iOS; `touch-action: manipulation` (l.36); `prefers-reduced-motion` (l.356).
- Grade bem adaptada: chips no desktop, pontos no celular (l.216–224); "a confirmar" diferenciado por borda tracejada, não só por cor.
- Bottom bar e sidebar com safe-area inferior/lateral (l.63); barra de seleção fixa acima da tab bar (l.273).
- Textos de confirmação destrutiva claros e quantificados (`Premissas.tsx:82`, "Excluir ano" diz o que some e que não dá para desfazer).
- Busca do Calendário rola até o dia aberto; painel com `aria-live`; busca vazia na Lista oferece "Procurar nos anteriores".

## 3. Ajustes recomendados

### Grosseiros
1. **Fila de Pendentes longa demais no celular** (`m-pendentes.png`, `Pendentes.tsx:108-133`, `estilo.css:260-266`): cada item ocupa ~200px; "Descartar" quebra para uma 2ª linha; título e tipo repetem ("Sessão de Escala / Sessão de Escala") e o motivo repete o título. Com 60 itens, revisar vira rolagem enorme. Mudança: esconder `.tipo` quando `tipo.nome === r.titulo`; `.motivo` em 1 linha (`-webkit-line-clamp:1`); no celular, ações só com ícone (`button.icone` 44px com `aria-label`), alinhadas à direita do título numa só linha.
2. **Sem caminho de volta nas subpáginas no PWA instalado** (`paginas/mais/*.tsx`, `Conta.tsx`; nenhum "Voltar" encontrado por grep). No iPhone em tela cheia não há botão voltar do navegador; em Usuários/Convites/Tipos/Conta só se sai tocando de novo na aba "Mais". Mudança: componente `<CabecalhoVoltar to="/mais">` com `ChevronLeft` de 44px antes do h1; idem em `Registrar` e `PremissaForm` (hoje só há "Cancelar" no fim do formulário).
3. **Lista sem estado de carregamento** (`Lista.tsx:20` não lê `carregando`): enquanto os dados chegam aparece "Nenhum registro daqui para frente", um falso vazio. Mudança: ler `carregando` do hook e mostrar `<p className="carregando">` antes do vazio. O mesmo em `Convites`/`Mais/*`, que não têm estado de carregamento nem de erro (`Convites.tsx:13-23`).
4. **Alvos de toque < 44px nas ações mais usadas** (`estilo.css:110` `.pequeno`=36px; l.93 checkbox ~17px; l.155 pílulas de filtro ~30px; l.254 alternador 34px). Afeta navegação de mês/"Hoje", Confirmar/Mover/Descartar, Editar premissa, seletor de ano e checkbox de Pendentes. Mudança: `@media (pointer:coarse){ button.pequeno{min-height:44px} .pequeno.icone{width:44px} }`; envolver o checkbox de Pendentes num `<label>` de 44×44; pílulas `min-height:36px` com área de toque ampliada por `padding`.

### Médios
5. **Fluxo de Convites frágil** (`Convites.tsx`): "Copiar link" sem retorno de sucesso (l.49); "Revogar" sem confirmação e o convite deixa de valer na hora (l.53); `<button>` dentro de `<a>` (l.50-52), interativo aninhado/HTML inválido; `gerar` sem tratamento de erro (l.20-24); cartão é uma linha corrida de "·". Mudança: feedback "Link copiado" com `role="status"`, `confirm` ao revogar, `<a className="botao secundario">` (precisa de classe de link com aparência de botão), cartão em `dl` de duas linhas.
6. **`window.confirm` em ações irreversíveis grandes** (`Premissas.tsx:82`, `Pendentes.tsx:58`): no iOS mostra o domínio e não tem estilo; "Excluir 2027" apaga também o que já foi confirmado. Mudança: `<dialog>` próprio com botão vermelho "Excluir 60 sessões" e foco inicial em "Cancelar". Em contrapartida, tirar o `confirm` de "Gerar" (l.60), que é idempotente e só gera atrito.
7. **Ações em lote sem desfazer**: "Confirmar o mês" (`Pendentes.tsx:100`) confirma dezenas de itens com um toque, sem confirmação nem desfazer. Mudança: toast "12 confirmados · Desfazer" por ~6s.
8. **Arquitetura da informação**: a aba "Registrar" é, na prática, a fila de Pendentes (`Navegacao.tsx:11`) e não mostra contagem. Mudança: renomear para "Pendentes" ou manter o nome e pôr um selo numérico (`aria-label="Registrar, 60 pendentes"`). Na Lista, o h1 "Próximos" repete o alternador logo abaixo (`Lista.tsx:34`, `m-lista-busca.png`): h1 "Lista".
9. **Sem retorno após salvar**: `Registrar.tsx:76` volta direto, sem confirmação visual; ao editar, o formulário aparece vazio até carregar (l.40), sem estado de carregamento. Mudança: toast "Registro salvo" e `<p className="carregando">` enquanto `id && !versao`.
10. **Premissas longas no celular** (`excluir/m-premissas.png`): os alertas empurram a lista de premissas bem para baixo. Mudança: `<details>` "Alertas de 2027 (8)", fechado por padrão quando `obrig === 0`.

### Finos
- Erro em `.aviso` (âmbar) na Pendentes (`Pendentes.tsx:91,93`) vs `.erro` nas outras telas: padronizar e pôr `role="alert"` nos `.erro` (hoje só há 4 regiões vivas no app).
- `aria-label="+ Nova premissa"` (`Premissas.tsx:160`) é lido "mais nova premissa": remover o atributo, o texto visível já basta.
- A marca da sidebar diz "Calendário / Núcleo Samaúma" (`Navegacao.tsx:20`), mas o app se chama "Calendário Samaúma": unificar e incluir o ícone de 28px.
- Estilos inline em `Mais.tsx:27,36`, `Usuarios.tsx:26`, `Convites.tsx:48`, `Aniversarios.tsx:24`, `Tipos.tsx:45,48` → classes `.mt-1`/`.mt-2` ou `.lista-linhas + .lista-linhas`.
- `Legenda.tsx` não é importado em nenhum lugar: código morto, só com estilo inline. Remover.
- "registro(s)" e "selecionado(s)" (`Pendentes.tsx:58,141`, `BuscaRegistros.tsx:51`, `Calendario.tsx:97`) → plural de verdade com função `plural(n,'registro')`.
- `.dia.fora .numero` usa `--texto-3` com `opacity:.7` sobre `--fundo` (l.190): ~3:1. Tirar a opacidade.
- Foco dentro de `.barra-selecao` (fundo grafite) usa anel verde 25% (l.38) e quase some: `box-shadow:0 0 0 3px #fff8` nesse contexto.
- Botões fora de formulário sem `type="button"` (`Pendentes.tsx:100,123,129,142`, `Premissas.tsx:104,119`): hoje não quebra, mas é frágil.
- Safe area lateral em `main` no iPhone deitado não usa `env(safe-area-inset-left/right)` (l.53): a confirmar no aparelho.
- No celular os dias mostram só pontos, sem indicar o tipo. Aceitável, mas `title` ou toque longo não ajudam no iOS; considerar abrir o 1º dia com registro ao entrar no mês (a confirmar com o dono).

## 4. Top 5 com maior retorno
1. Compactar a linha de Pendentes (ações só com ícone em uma linha, sem tipo nem motivo repetidos): a revisão anual fica 2–3× mais curta.
2. Alvos de 44px em `pointer:coarse` para `.pequeno`, checkbox e pílulas.
3. "Voltar" no topo de todas as subpáginas e formulários (essencial no PWA do iPhone).
4. Estados de carregamento e erro na Lista, Convites e Mais/*, mais o retorno "salvo / copiado / revogado".
5. `<dialog>` próprio para "Excluir ano"/"Descartar", "Desfazer" no "Confirmar o mês" e nenhum `confirm` em "Gerar".

Nota: as capturas `m-pendentes.png` e `d-3-dia.png` são anteriores à renomeação para "Quadro de Mestres" e ao botão de busca; nesses dois pontos vale o código.

---

# Auditoria de Validação de Dados — Calendário Samaúma

## 1. Nota: 7,4 / 10
O cálculo de datas é sólido (aritmética em UTC, "hoje" no fuso de Brasília, Páscoa e feriados móveis corretos, luas conferidas com eclipses conhecidos) e o motor é idempotente e respeita descartes. A nota cai porque, gerando vários anos, o motor coloca duas sessões no mesmo dia (inclusive confirmadas), aceita 29/02 em data fixa (o que derruba a gravação em ano não bissexto) e quase toda a validação de premissas existe só no navegador.

## 2. O que está correto e bem protegido
- `datas.ts`: tudo em `Date.UTC`, sem efeito de horário de verão; `somarMeses('2027-01-31',1)` = `2027-02-28`; `hojeBrasil` usa `America/Sao_Paulo` (02:30Z de 01/01/2027 → `2026-12-31`); o ano de planejamento muda corretamente entre 30/09 e 01/10.
- Páscoa e feriados móveis conferidos de 2026 a 2030: Páscoa 05/04/26, 28/03/27, 16/04/28, 01/04/29, 21/04/30; Carnaval 2028 em 29/02 (correto, bissexto); Sexta-feira Santa e Corpus Christi conferem; Consciência Negra incluída.
- Luas de 2027 (`astronomy-engine`): nova em 06/02 e 02/08, cheia em 20/02 e 17/08, batendo com os eclipses desses dias; 49 fases, sem duas no mesmo dia.
- Motor: chaves de geração (inclusive de descartados) impedem nova sugestão; upsert com `ignoreDuplicates` impede duplicar no banco; 5º sábado devolve `null` quando o mês não tem; a Transmissão converte a Escala certa.
- Banco: `chave_geracao unique`, título não vazio; trigger normaliza a situação (informação fica sem situação, evento sem situação vira confirmado); escrita só para editor (RLS); quem só visualiza não vê pendentes; registros não somem ao apagar um tipo (`on delete restrict`).
- Edição concorrente com trava otimista por `atualizado_em`.
- CSV com BOM, `;`, `\r\n`, aspas e quebras de linha escapadas corretamente.
- Backup/restauração: leitura paginada, restauração com confirmação pelo ref do projeto, upsert por id.
- 115 testes unitários passam.

## 3. Problemas

### Alta
**A1. Duas sessões no mesmo dia (verificado).** `gerar.ts:136` e `:153` só checam conflito com o próprio tipo; `melhor()` (`:270`) só evita alerta obrigatório, não exige dia livre de outra sessão. Rodando o gerador com as premissas iniciais:
- 2029-01-06: Escala Anual (Reis) + Escala do 1º sábado, ambas **confirmadas**; o mesmo em 2031-11-01.
- 2028-07-22: Transmissão + Escala Anual (Recriação da UDV).
- 2028-09-10: Instrutiva no mesmo domingo da Escala Anual do Aniversário do Núcleo.
- 2027-07-22 e 2028-01-06: Quadro de Mestres + Escala Anual.
- 2026-09-03, 2029-01-04, 2030-01-03, 2030-09-05, 2031-09-04: Quadro de Mestres + Extra irmandade.
Impacto: calendário confirmado com sessões sobrepostas. Correção: definir a regra de negócio (a Escala Anual substitui a Escala? a Transmissão muda de data?), criar uma premissa ou checagem "uma sessão por dia" usada em `temNoDia` e em `melhor()`, e testar de 2026 a 2032, não só 2027.

**A2. 29/02 em data fixa anual (verificado).** `formulario.ts:236` aceita 29/02 (valida contra 2028), mas `gerar.ts:134` monta `2027-02-29`. O Postgres rejeita, então o lote inteiro de `gravarSugestoes` falha ("Não foi possível gerar"), depois de as informações do ano já terem sido gravadas (`Premissas.tsx:65-67`). Correção: em ano não bissexto, pular ou usar 28/02, com aviso em `naoSugeridas`.

### Média
- **M1. A conferência final aceita alerta obrigatório.** 2028 gera "Nenhum fim de semana livre em setembro": a Instrutiva vai para 10/09 (dia de Escala Anual) e a reserva de Casal (pendente) também ocupa um sábado. Correção: destacar isso, e decidir se a reserva pendente de Casal conta como sessão para o fim de semana livre.
- **M2. Mudança de cadastro não chega ao ano já gerado** (aniversário de Mestre, nome de Escala Anual, nome de feriado): a chave não muda (`aniversario:id:ano`) e o upsert ignora o que existe. Ex.: corrigir um aniversário de 12/03 para 13/03 deixa 12/03 gravado. Correção: atualizar data/título quando a origem for `calculado`, ou oferecer "regerar informações".
- **M3. Excluir um registro gerado faz ele voltar.** `Registrar.tsx:85` apaga a linha, e a chave some junto, então o próximo "Gerar" sugere de novo. Correção: para registros do motor, trocar a exclusão por "descartar" ou avisar.
- **M4. Premissas sem validação no servidor**: `parametros jsonb` sem nenhuma checagem; um JSON malformado (ex.: sem `ocorrencias`) quebra `gerar` com TypeError. Só editores gravam, o que reduz o risco.
- **M5. Apagar um tipo deixa referências órfãs**: `premissas.tipo_alvo_id ... on delete cascade` apaga premissas em silêncio; os ids dentro de `parametros` (`sequencia`, `tiposAceitos`, `tipoOrigemId`, `excetoSe.tipoId`) ficam apontando para nada.
- **M6. Listagem sem paginação (risco, a confirmar)**: `listarRegistros` e `listarChavesGeracao` não paginam (a exportação pagina). O contexto de 3 anos tem ~380 linhas + 3 por aniversário; acima de 1000 (`max_rows` padrão do Supabase, a confirmar) o resultado é cortado sem aviso e alertas/chaves ficam incompletos.

### Baixa
- **B1. Injeção de fórmula no CSV (verificado)**: o título `=HYPERLINK("http://x")` sai como fórmula no Excel. Correção: prefixar com `'` os campos que começam com `= + - @`.
- **B2. "Gerar" não é atômico**: grava informações e depois sessões; uma falha no meio é recuperável porque a geração é idempotente.
- **B3. `excluirGeracaoDoAno` filtra pela data atual, não pelo ano da chave**: um registro gerado e movido para outro ano fica; um que veio de outro ano é apagado.
- **B4. Aniversário 31/02 é aceito** (`Aniversarios.tsx:20`, CHECK 1–31) e cai em 28/02 sem aviso; campo vazio vira dia 0 e dá erro genérico.
- **B5. Fases da lua no horário de Brasília**: se o núcleo estiver em UTC-4/-5 (Acre, Amazonas), uma fase entre 00h e 01h/02h de Brasília cai um dia antes no horário local (a confirmar a cidade).
- **B6. Transmissões nascem pendentes mesmo com premissa obrigatória**: quando uma Escala confirmada vira Transmissão, a sessão fica pendente. O teste trata isso como intencional; confirmar com o núcleo.
- **B7. Carnaval e Corpus Christi são ponto facultativo nacional**, mas aparecem rotulados como "Feriado".

## 4. Testes que faltam
1. Gerar de 2026 a 2032 com as premissas iniciais: nenhuma sessão colidindo no mesmo dia e nenhum alerta obrigatório (hoje só 2027 é testado).
2. Escala Anual num 1º/3º sábado (2029-01-06) e num dia de Transmissão (2028-07-22).
3. Data fixa 29/02 em 2027 e em 2028.
4. Aniversário em 29/02 em ano não bissexto, e mudança de data depois de gerar.
5. Tabela de Páscoa/Carnaval/Sexta-feira Santa/Corpus Christi de 2026 a 2035 (hoje são 4 casos).
6. Luas: fronteira no fim de dezembro e na virada do ano.
7. CSV com `=`, `+`, `-` e `@` no início do campo.
8. `gerar` com `parametros` malformado ou tipo apagado: não deve lançar erro.
9. Excluir um registro gerado e gerar de novo.
10. Intervalo atravessando o ano (Instrutiva em dezembro, próxima janela em janeiro).
11. Integração: `excluirGeracaoDoAno` com registro movido entre anos, e paginação acima de 1000 linhas.

Script de sondagem: /private/tmp/claude-501/s/637848376512/scratchpad/auditoria-dados/sonda.ts (rodar com `npx tsx`).
