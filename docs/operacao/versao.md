# Contrato de versão entre o app e o banco

O app instalado (PWA) pode ficar dias numa versão antiga. Se uma migração traz algo que essa versão não entende
(um modelo de premissa novo, por exemplo), o Gerar antigo erraria o ano.

- `src/dados/versao.ts` → `VERSAO_APP`: a versão deste build.
- Tabela `app_config`, linha `versao_minima`: a menor versão que o banco aceita. Só migrações gravam nela.
- Se `versao_minima > VERSAO_APP`, o app mostra "Há uma versão nova do app. Atualize para continuar." com o botão
  Atualizar, e o Gerar fica bloqueado. O Gerar também fica bloqueado se houver premissa de modelo desconhecido.
- Sem internet ou sem resposta do banco, nada é bloqueado.

O caminho contrário também é conferido: o app publicado pode estar à frente do banco (a migração ainda não foi aplicada em produção).

- `src/dados/versao.ts` → `VERSAO_BANCO_ESPERADA`: o número da última migração de que este build precisa.
- Tabela `app_config`, linha `versao_banco`: o número da última migração aplicada. Toda migração, da 23 em diante, grava o próprio número.
- Se `versao_banco < VERSAO_BANCO_ESPERADA`, ou a linha não existe, quem é do nível Edição vê "O banco ainda não recebeu a última
  atualização. Avise o administrador." e o Gerar fica bloqueado. Os outros níveis não veem nada. Aplicada a migração, o aviso some sozinho.

## Quando subir a versão
Numa mudança de banco que um app mais antigo não entende (um modelo de premissa novo, por exemplo):
1. Crie a migração com `insert into app_config (chave, valor) values ('versao_minima', '<N>') on conflict (chave) do update set valor = excluded.valor;`
   usando como `<N>` o número da própria migração (ex.: 22). Também vale `update app_config set valor = '<N>' where chave = 'versao_minima';`.
2. No mesmo commit, troque `VERSAO_APP` para `<N>` e ensine o modelo novo ao app (`MODELOS` e `MODELO_INFO`).
3. Aplique a migração no projeto de testes, para o CI passar (ver `ci.md`).
4. Publique o app primeiro e só depois aplique a migração em produção (assim quem atualiza já recebe a versão nova).

## Em toda migração nova (da 23 em diante)
1. Termine a migração com `insert into app_config (chave, valor) values ('versao_banco', '<N>') on conflict (chave) do update set valor = excluded.valor;`
   usando como `<N>` o número da própria migração. Também vale `update app_config set valor = '<N>' where chave = 'versao_banco';`.
2. No mesmo commit, troque `VERSAO_BANCO_ESPERADA` para `<N>`.
3. Isso não mexe em `versao_minima` nem em `VERSAO_APP`: esses só sobem quando o app antigo deixa de entender o banco (seção acima).
4. Escreva a migração de um jeito que possa ser aplicada de novo sem estrago (`if not exists`, `create or replace`, `drop … if exists`,
   `on conflict`) e diga isso no cabeçalho. É o que permite reexecutar a etapa `migrar-producao` depois de uma falha (ver `ci.md`).

Desde a migração 25, `versao_banco` e `versao_minima` **nunca descem**: um gatilho em `app_config` mantém o maior número quando uma
migração antiga é aplicada de novo (antes, a 23 reaplicada voltava `versao_banco` para 23 e o app avisava "banco atrasado" sem motivo).
As migrações continuam escritas do mesmo jeito. Para baixar de propósito, apague a linha e insira de novo.

A migração 23 subiu as duas coisas: criou `versao_banco` e também levou `versao_minima` e `VERSAO_APP` para 23, porque passou a recusar
que o app apague ou mude data e título de uma informação calculada direto na tabela (o app antigo fazia isso no Excluir ano e no
Gerar informações; o novo usa as funções `excluir_geracao_do_ano`, `atualizar_informacoes_calculadas` e `excluir_aniversarios_calculados`).

A migração 26 (importar o calendário regional) também subiu as duas coisas: trouxe o modelo de premissa `evento_regional`
("Evento regional no mesmo dia de uma sessão do núcleo"), que um app mais antigo não conhece, e por isso levou `versao_minima` e
`VERSAO_APP` para 26, além de `versao_banco` e `VERSAO_BANCO_ESPERADA`. Ela cria a tabela `lotes_importacao`, o tipo "Informação
Regional" (código `regional_info`) e as funções `importar_regional` e `desfazer_lote_importacao`. Como sempre: publicar o app
primeiro e só depois aplicar a migração em produção. Enquanto a 26 não entra em produção, o editor vê "O banco ainda não recebeu a
última atualização", o Gerar fica bloqueado e a tela Mais › Importar regional abre, mas não grava (a função ainda não existe).

A migração 27 (Sessão Regional) subiu só `versao_banco` e `VERSAO_BANCO_ESPERADA`. Ela cria o tipo "Sessão Regional" (código
`regional_sessao`, evento que não é sessão do núcleo) e ensina o jeito `sessao` à função `importar_regional`. Não mexe em
`versao_minima` nem em `VERSAO_APP` (continuam em 26): o app anterior mostra o tipo novo como qualquer outro tipo de evento, e um
registro de origem regional já gerava o alerta e já era evitado pelo Gerar. Enquanto a 27 não entra em produção, o editor vê "O banco
ainda não recebeu a última atualização", o Gerar fica bloqueado e importar uma linha com o jeito Sessão é recusado pelo banco.

A migração 28 (ordem do dia) subiu só `versao_banco` e `VERSAO_BANCO_ESPERADA`. Ela cria a tabela `ordem_do_dia` (uma linha por
dia, com a lista de ids na ordem escolhida pelo nível Edição; quem lê registros lê a ordem, só Edição grava) e não mexe nos
registros. Não mexe em `versao_minima` nem em `VERSAO_APP` (continuam em 26): o app anterior não lê a tabela e mostra a ordem de
sempre (hora, depois título). Enquanto a 28 não entra em produção, o app novo também mostra a ordem de sempre, sem erro; o editor
vê "O banco ainda não recebeu a última atualização", o Gerar fica bloqueado e arrastar para mudar a ordem avisa que não gravou.
O backup (app e script semanal) já inclui a tabela e, num banco sem ela, sai sem ela.

A migração 29 (data gerada) subiu só `versao_banco` e `VERSAO_BANCO_ESPERADA`. Ela cria a coluna `registros.data_gerada`: a data
que o Gerar calculou para a sugestão. O Gerar grava ao criar e mover o registro não muda; um gatilho garante isso para o que vem do
app (a sugestão nasce com `data_gerada` = data, e nenhuma alteração pela API muda a coluna). É por ela que o Refazer avisa "você
mudou esta sugestão de dia", porque a descrição agora acompanha a data quando o registro muda de dia (`descricaoComData`) e deixou
de servir de sinal. A migração preenche os registros do Gerar que já existem (pela chave com a data inteira, ou pelo começo do motivo
na descrição); onde não dá, fica nula e o app usa o método antigo. Não mexe em `versao_minima` nem em `VERSAO_APP` (continuam em 26):
o app anterior não lê a coluna, e o gatilho a preenche por ele. Enquanto a 29 não entra em produção, o app novo move e acerta a
descrição normalmente, o editor vê "O banco ainda não recebeu a última atualização" e o Gerar e o Refazer ficam bloqueados.
O backup (app e script semanal) leva a coluna junto, porque copia todas as colunas de `registros`.

A migração 30 (graus e perfis de acesso) subiu `versao_banco` e `VERSAO_BANCO_ESPERADA` para 30 e **só o `VERSAO_APP`** para 27:
ela não grava `versao_minima` (continua em 26). É de propósito: o app é publicado primeiro, e a exigência sobe depois, numa
migração própria (abaixo). O que ela faz: os níveis viram os perfis Mestre Representante, Quadro de Mestre, Corpo do Conselho e
Irmandade (mesmos ids); `usuarios.grau` define o perfil (um gatilho deriva `nivel_id`); `usuarios.admin` dá o acesso de
administrador sem mudar o grau, e `sou_editor()` passa a valer para o perfil de edição ou para quem é administrador;
`niveis.tipos_ocultos` esconde tipos de registro de um perfil de visualização; `convites.grau_fixo` separa o link geral do link do
Mestre Representante, e o cadastro por link geral sem grau, ou com o grau Mestre Representante, é recusado pelo banco.
- **App novo (27) com o banco antigo (29)**: abre e funciona como antes. Quem edita vê "O banco ainda não recebeu a última
  atualização" e o Gerar fica bloqueado. A tela de cadastro não mostra o campo de grau (o banco antigo não fala de grau) e o perfil
  vem do convite, como era. Gerar convite, mudar grau, marcar administrador e marcar tipos em Perfis de acesso avisam que não gravaram.
- **App antigo (26) com o banco novo (30)**: abre e continua lendo e editando. O que deixa de funcionar nele: o cadastro pela tela
  antiga de convite é recusado (ela não manda o grau); o convite criado nele vira link geral, qualquer que seja o nível escolhido;
  trocar o nível de alguém só vale para quem não tem grau; quem recebeu só a marca de administrador não ganha as abas de edição
  enquanto não atualizar o app.
- Por isso, **depois** de publicar o app 27 e aplicar a 30, vale uma migração 31 só com
  `insert into app_config (chave, valor) values ('versao_minima', '27') on conflict (chave) do update set valor = excluded.valor;`
  e a linha de `versao_banco` 31 (subindo `VERSAO_BANCO_ESPERADA` para 31 no mesmo commit): o app antigo passa a pedir para atualizar.
  Enquanto ela não existe, `npm test` aceita o app um passo à frente (`versao_minima` das migrações ≤ `VERSAO_APP`).

## O que os testes conferem sozinhos
`npm test` barra a publicação se o processo acima for esquecido:
- `tests/dados/processoDeVersao.test.ts`
  - todo modelo aceito pelo banco (o último `check (modelo in (...))` das migrações) é conhecido do app, e o app
    não oferece modelo que o banco recusa;
  - uma migração que acrescenta um modelo grava `versao_minima` nela mesma, com o próprio número;
  - a última `versao_minima` das migrações, escrita como `insert` ou como `update`, não passa de `VERSAO_APP`,
    e ela nunca desce;
  - toda migração da 23 em diante grava `versao_banco` com o próprio número, e `VERSAO_BANCO_ESPERADA` é o número da última migração.
- `tests/dados/versao.test.ts`: quando o app bloqueia e quando não bloqueia (sem resposta do banco, não bloqueia), nos dois sentidos.
- `tests/app/auditoria7.test.tsx` e `tests/e2e/versao.spec.ts`: com `versao_banco` menor (ou sem a linha), o editor vê o aviso e o
  Gerar fica desabilitado; quem só visualiza não vê nada.
- `tests/app/rotas.test.tsx` e `tests/e2e/versao.spec.ts`: com `versao_minima` maior, a faixa aparece e o
  Gerar fica desabilitado; com premissa de modelo desconhecido, o Gerar também fica desabilitado.

O que os testes **não** enxergam: uma mudança de banco que não é modelo novo e mesmo assim quebra o app antigo
(uma coluna que o Gerar passa a exigir, um valor novo num campo). Nesses casos, subir a versão continua
dependendo de quem escreve a migração se perguntar: "um app de uma semana atrás entende isto?".
