# Fase 4 — Premissas na tela: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar, editar e excluir premissas pela tela, a partir de um modelo, com formulário que muda conforme o modelo e prévia de quantos alertas a regra geraria no ano.

**Architecture:** O domínio do formulário já está pronto e testado em `src/dominio/motor/formulario.ts` (commit e689867): `MODELO_INFO` descreve os campos de cada modelo, `validarRascunho` devolve os erros em português, `gravarCampo`/`lerCampo` editam `parametros` por caminho. Esta fase acrescenta o CRUD no banco (a RLS `premissas_editor` já permite tudo ao editor), uma página de formulário genérica que desenha os campos a partir de `MODELO_INFO`, e a lista de premissas agrupada por tipo com "Nova premissa" e "Editar".

**Tech Stack:** React 19 + TypeScript, Vitest 5, Supabase, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-calendario-mr-design.md` (§6.2, §8 Premissas, §11 fase 4: "Uma premissa criada pela tela muda a geração e os alertas").

## Global Constraints

- Só Edição acessa as rotas de premissas (use `ed(...)` em `App.tsx`, como as outras).
- Textos em português do Brasil; dias da semana e meses com os nomes de `src/dominio/datas.ts` / `src/dominio/motor/contexto.ts`.
- Excluir premissa: os registros que ela gerou **ficam** (FK `registros.premissa_id` é `on delete set null`). Pedir confirmação.
- Sem migração nova nesta fase.
- Comandos: `npm test`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:integracao`, `npm run test:e2e`, build com `VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Não fazer push.

## Interfaces já existentes (usar, não recriar)

- `src/dominio/motor/formulario.ts`: `TipoCampo`, `Campo { chave, rotulo, tipo, opcional?, ajuda?, min?, max?, opcoes? }`, `InfoModelo { nome, ajuda, alvo, campos, padrao }`, `MODELO_INFO: Record<Modelo, InfoModelo>`, `RascunhoPremissa` (= Premissa sem `id`/`ordem` obrigatórios), `rascunhoNovo(modelo, forca?)`, `exigeTipoAlvo(modelo, parametros)`, `lerCampo(parametros, chave)`, `gravarCampo(parametros, chave, valor)` (valor vazio — `undefined`, `''`, `[]` — remove a chave), `validarRascunho(r, idsDosTipos): string[]`, `proximaOrdem(premissas): number`.
- `src/dominio/motor/tipos.ts`: `Premissa`, `Modelo`, `MODELOS`, `Forca`.
- `src/dominio/motor/validar.ts`: `validar(ctx)`.
- `src/app/useContextoAnos.ts`: `useContextoAnos(anos)` → `{ premissas, tipos, registros, carregando, erro, recarregar }`.
- `src/app/componentes/ListaAlertas.tsx`: `<ListaAlertas alertas={...} />`.
- `src/dados/premissas.ts`: `listarPremissas()`, `definirAtiva(id, ativa)`.
- `src/dominio/datas.ts`: `NOMES_MESES` ('Janeiro'…), `DIAS_SEMANA_CURTOS` ('dom'…), `deISO`, `hojeBrasil`. `src/dominio/motor/contexto.ts`: `NOMES_DIAS` ('domingo'…).

---

### Task 1: CRUD de premissas no banco

**Files:**
- Modify: `src/dados/premissas.ts`
- Create: `src/dados/linhaPremissa.ts` (puro, sem cliente Supabase, para o teste em Node)
- Test: `tests/integracao/premissas.test.ts` (acrescentar um `describe`)

**Interfaces — Produces:**
- `paraLinhaPremissa(r: RascunhoPremissa, ordem: number)` → objeto para insert/update (`modelo, tipo_alvo_id, parametros, forca, ativa, descricao: descricao.trim(), ordem`), em `src/dados/linhaPremissa.ts`.
- `criarPremissa(r: RascunhoPremissa, ordem: number): Promise<Premissa>`
- `atualizarPremissa(id: string, r: RascunhoPremissa, ordem: number): Promise<void>`
- `excluirPremissa(id: string): Promise<void>`

- [ ] **Step 1: Criar `src/dados/linhaPremissa.ts`**

```ts
import type { RascunhoPremissa } from '../dominio/motor/formulario';

export const paraLinhaPremissa = (r: RascunhoPremissa, ordem: number) => ({
  modelo: r.modelo, tipo_alvo_id: r.tipo_alvo_id, parametros: r.parametros,
  forca: r.forca, ativa: r.ativa, descricao: r.descricao.trim(), ordem,
});
```

- [ ] **Step 2: Acrescentar em `src/dados/premissas.ts`**

```ts
import type { RascunhoPremissa } from '../dominio/motor/formulario';
import { paraLinhaPremissa } from './linhaPremissa';

export async function criarPremissa(r: RascunhoPremissa, ordem: number): Promise<Premissa> {
  const { data, error } = await supabase.from('premissas').insert(paraLinhaPremissa(r, ordem)).select('*').single();
  if (error) throw error;
  return data as Premissa;
}

export async function atualizarPremissa(id: string, r: RascunhoPremissa, ordem: number): Promise<void> {
  const { error } = await supabase.from('premissas').update(paraLinhaPremissa(r, ordem)).eq('id', id);
  if (error) throw error;
}

export async function excluirPremissa(id: string): Promise<void> {
  const { error } = await supabase.from('premissas').delete().eq('id', id);
  if (error) throw error;
}
```

- [ ] **Step 3: Acrescentar ao fim de `tests/integracao/premissas.test.ts`** (reuse `editor`/`total` já declarados lá; importe `paraLinhaPremissa`, `rascunhoNovo` e `RODADA`, `admin` de `./ambiente`):

```ts
describe('CRUD de premissas', () => {
  test('editor cria, edita e exclui; registro gerado fica com premissa_id nulo; visualização não altera', async () => {
    const { data: tipo } = await editor.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
    const r = { ...rascunhoNovo('dia_semana'), tipo_alvo_id: tipo!.id, descricao: `${RODADA} casamento no sábado`,
      parametros: { dias: [6] } };
    const ins = await editor.from('premissas').insert(paraLinhaPremissa(r, 9990)).select('*').single();
    expect(ins.error).toBeNull();
    const id = ins.data!.id as string;

    const upd = await editor.from('premissas')
      .update(paraLinhaPremissa({ ...r, forca: 'preferencia', parametros: { dias: [5, 6] } }, 9990)).eq('id', id);
    expect(upd.error).toBeNull();
    const lida = await editor.from('premissas').select('forca, parametros').eq('id', id).single();
    expect(lida.data).toEqual({ forca: 'preferencia', parametros: { dias: [5, 6] } });

    const reg = await admin.from('registros').insert({ tipo_id: tipo!.id, data: '2031-05-10',
      titulo: `${RODADA} gerado`, status: 'pendente', origem: 'motor', premissa_id: id }).select('id').single();
    expect(reg.error).toBeNull();

    const tentativa = await total.from('premissas').update({ ativa: false }).eq('id', id).select('id');
    expect(tentativa.data ?? []).toEqual([]);

    const del = await editor.from('premissas').delete().eq('id', id);
    expect(del.error).toBeNull();
    const depois = await admin.from('registros').select('premissa_id').eq('id', reg.data!.id).single();
    expect(depois.data).toEqual({ premissa_id: null });
  });
});
```

Garanta que o `afterAll` desse arquivo também apague `premissas` com `descricao like '${RODADA}%'` (pelo `admin`), caso o teste falhe no meio. Os registros com título `${RODADA}%` já são apagados por `limpar()`.

- [ ] **Step 4: Rodar** `npm run test:integracao` (todos passam, 18), `npm test`, `npx tsc --noEmit -p tsconfig.app.json`.
- [ ] **Step 5: Commit** `feat(premissas): criar, editar e excluir no banco`.

---

### Task 2: Componente `CampoPremissa` (um campo do formulário)

**Files:**
- Create: `src/app/componentes/CampoPremissa.tsx`
- Modify: `src/app/estilo.css` (acrescentar no fim)

**Interfaces — Produces:**

```ts
export default function CampoPremissa(props: {
  campo: Campo;               // de MODELO_INFO[modelo].campos
  valor: unknown;             // lerCampo(parametros, campo.chave)
  tipos: TipoRegistro[];      // para os campos 'tipo' | 'tipos' | 'sequencia'
  aoMudar: (valor: unknown) => void; // o pai faz gravarCampo(parametros, campo.chave, valor)
}): JSX.Element
```

Desenho por `campo.tipo` (todos dentro de um `<fieldset className="campo-premissa">` com `<legend>{campo.rotulo}{campo.opcional ? ' (opcional)' : ''}</legend>` e, se houver, `<small>{campo.ajuda}</small>`):
- `tipo`: `<select aria-label={rotulo}>` com opção vazia `—` (valor `''` → `aoMudar(undefined)`) e um `<option>` por tipo **de sessão ou evento** (`categoria !== 'informacao'`), texto `t.nome`.
- `tipos`: um checkbox por tipo (mesmo filtro), rótulo `t.nome`; devolve a lista de ids marcados na ordem de `tipos`.
- `sequencia`: lista ordenada dos tipos escolhidos, cada um com botões `↑`, `↓` e `Remover` (aria-labels `Subir {nome}`, `Descer {nome}`, `Remover {nome}`), e um `<select aria-label="Acrescentar à sequência">` com os tipos ainda não escolhidos; escolher acrescenta no fim.
- `diaSemana`: `<select aria-label={rotulo}>` com `NOMES_DIAS` (valor numérico 0–6).
- `dias`: 7 checkboxes `DIAS_SEMANA_CURTOS`, com aria-label `NOMES_DIAS[i]`; devolve os números marcados em ordem crescente.
- `ordinais`: 5 checkboxes `1º`…`5º`; devolve números em ordem crescente.
- `meses`: 12 checkboxes com as 3 primeiras letras de `NOMES_MESES` (aria-label = nome completo); mais dois botões pequenos `Todos` e `Ímpares` quando **não** opcional (`Ímpares` = [1,3,5,7,9,11]).
- `numero`: `<input type="number" aria-label={rotulo} min max step=1>`; texto vazio → `aoMudar(undefined)`; senão `aoMudar(Number(v))`.
- `mmdd`: dois selects `Dia` (1–31) e `Mês` (`NOMES_MESES`), aria-labels `{rotulo}: dia` e `{rotulo}: mês`; grava `'MM-DD'` com zero à esquerda; se o valor atual for indefinido, mostrar dia 1 de janeiro mas só gravar ao mudar.
- `datas`: uma linha por data com selects dia/mês e `<input aria-label="Nome da data {i+1}">`, botão `Remover` por linha e botão `+ Data` no fim (acrescenta `{ dia: 1, mes: 1, nome: '' }`).
- `opcao`: `<select aria-label={rotulo}>`; se `opcional`, primeira opção vazia `—` → `undefined`.
- `booleano`: um checkbox com o rótulo ao lado; desmarcado → `aoMudar(undefined)`.

CSS:

```css
.campo-premissa { border: 1px solid #e5e7eb; border-radius: 8px; padding: .5rem .75rem; margin: .5rem 0; }
.campo-premissa legend { font-weight: 600; font-size: .9rem; padding: 0 .25rem; }
.campo-premissa small { display: block; color: #6b7280; margin-bottom: .3rem; }
.campo-premissa .opcoes { display: flex; flex-wrap: wrap; gap: .3rem .8rem; }
.campo-premissa .opcoes label { display: inline-flex; align-items: center; gap: .25rem; font-weight: normal; }
.campo-premissa .linha { display: flex; gap: .4rem; align-items: center; margin: .25rem 0; flex-wrap: wrap; }
```

- [ ] **Step 1: Implementar** (leia `src/app/paginas/Registrar.tsx` e `estilo.css` para seguir as convenções de formulário).
- [ ] **Step 2: Conferir** `npx tsc --noEmit -p tsconfig.app.json` e o build.
- [ ] **Step 3: Commit** `feat(premissas): componente de campo por modelo`.

---

### Task 3: Página do formulário e lista por tipo

Depende das Tasks 1 e 2.

**Files:**
- Create: `src/app/paginas/PremissaForm.tsx`
- Modify: `src/app/App.tsx` (rotas `/premissas/nova` e `/premissas/:id`, antes de nada que case com elas), `src/app/paginas/Premissas.tsx` (lista agrupada, botões), `src/app/estilo.css` (se precisar)

**`PremissaForm`** (rota `/premissas/nova` e `/premissas/:id`):
- Usa `useContextoAnos([ano])` com `ano = deISO(hojeBrasil()).ano` (ano da prévia; seletor ◀ ▶ igual ao da página Premissas).
- Editar: acha a premissa por `id` em `premissas`; se não existir após carregar, mostra `Premissa não encontrada.` e link `Voltar`. O rascunho inicial é a própria premissa.
- Nova: primeiro passo mostra a lista de modelos (`MODELOS` em ordem, cada um um botão com `MODELO_INFO[m].nome` em negrito e a `ajuda` embaixo). Escolher cria `rascunhoNovo(m)`. Em edição o modelo não muda (mostrar só o nome).
- Campos fixos, nesta ordem:
  1. `Descrição` (`<textarea aria-label="Descrição">`).
  2. `Tipo de registro` (`<select aria-label="Tipo de registro">`, tipos com `categoria !== 'informacao'`), só quando `exigeTipoAlvo(modelo, parametros)`; ao deixar de exigir (ex.: frequência mudou para fim de semana livre), zere `tipo_alvo_id` para `null`.
  3. `Força`: dois radios `Obrigatória` (🔴) / `Preferência` (🟡).
  4. `Ativa` (checkbox).
  5. Os campos do modelo: `MODELO_INFO[modelo].campos.map(c => <CampoPremissa campo={c} valor={lerCampo(r.parametros, c.chave)} tipos={tipos} aoMudar={(v) => setR({ ...r, parametros: gravarCampo(r.parametros, c.chave, v) })} />)`.
- **Prévia** (classe `painel-alertas`, título `Prévia em {ano}`): se `validarRascunho` tiver erros, `Complete o formulário para ver a prévia.`; senão roda `validar({ ano, premissas: [{ ...r, id: '__previa__', ordem: 0, ativa: true }], tipos, registros })` e mostra `Esta premissa geraria {n} alerta(s) em {ano}.` (ou `Esta premissa não geraria alertas em {ano}.`) seguido de `<ListaAlertas alertas={lista.slice(0, 10)} />` e, se houver mais, `… e mais {n-10}.`. Para `recorrencia_mensal` com `apenasReservar`, acrescente: `Esta premissa só reserva datas ao gerar o ano.`
- **Salvar**: mostra os erros de `validarRascunho(r, tipos.map(t => t.id))` em `<ul className="erro">` (só depois da primeira tentativa); sem erros, `criarPremissa(r, proximaOrdem(premissas))` ou `atualizarPremissa(id, r, premissaOriginal.ordem)` e `navigate('/premissas')`. Falha: `Não foi possível salvar. Tente de novo.` mantendo o formulário.
- **Excluir** (só edição, botão `secundario` no fim): `confirm('Excluir esta premissa? Os registros que ela já gerou continuam no calendário.')` → `excluirPremissa(id)` → `navigate('/premissas')`.
- Botão `Cancelar` volta para `/premissas`.

**`Premissas.tsx`** — trocar a seção "Premissas cadastradas":
- Título `Premissas cadastradas` com o botão `+ Nova premissa` (navega para `/premissas/nova`).
- Agrupar por tipo: um `<h3>` por tipo-alvo (nome do tipo; ordem pela menor `ordem` de cada grupo) e um grupo final `Várias sessões` para `tipo_alvo_id === null`.
- Cada linha mantém checkbox ativo, força e descrição, e acrescenta `<small>{MODELO_INFO[p.modelo].nome}</small>` e um botão `Editar` (aria-label `Editar {descricao}`) que navega para `/premissas/{id}`.
- Remover a frase "Criar e editar premissas chega numa próxima versão."

- [ ] **Step 1: Implementar** `PremissaForm.tsx`, rotas e mudanças em `Premissas.tsx`.
- [ ] **Step 2: Conferir** `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, build, e `npm run test:e2e` (os 3 existentes continuam passando).
- [ ] **Step 3: Commit** `feat(premissas): criar e editar premissas pela tela, com prévia`.

---

### Task 4: E2E — premissa criada pela tela gera alerta

Depende da Task 3.

**Files:**
- Create: `tests/e2e/premissas.spec.ts`

Cenário (padrão de `tests/e2e/alertas.spec.ts` e `pendentes.spec.ts`: `admin`, `criarConvite`, `limpar`, `RODADA`, `waitUntil: 'domcontentloaded'`, 20 s para o cadastro, `test.setTimeout(90_000)`):
1. Cadastre um editor pelo convite (nível 1).
2. Vá para `#/premissas`, clique `+ Nova premissa`, escolha o modelo `Dia da semana`.
3. Descrição `${RODADA} Casamento só no sábado`; tipo `Casamento`; força `Obrigatória`; em `Dias permitidos` marque `sábado`. Veja a prévia (`Prévia em`). Clique `Salvar`. Espere voltar para a lista e ver a descrição.
4. Vá para `#/registrar/novo`, escolha o tipo `Casamento`, data `2031-06-02` (uma segunda-feira), título `${RODADA} casamento teste`. O painel de alertas mostra `deveria ser em sábado` (ou a mensagem que o validador `diaSemana` produz — confira em `src/dominio/motor/modelos/calendario.ts`). Não salve.
5. Volte para `#/premissas`, clique `Editar ${RODADA} Casamento só no sábado`, clique `Excluir` aceitando o `confirm`; a descrição some da lista.
6. `afterAll`: `limpar()` e apagar `premissas` com `descricao like '${RODADA}%'` pelo admin.

- [ ] **Step 1: Escrever e rodar** `npm run test:e2e` (4 passam; rode 2 vezes seguidas).
- [ ] **Step 2: Commit** `test(e2e): criar premissa pela tela e ver o alerta`.

## Ordem de execução

Tasks 1 e 2 em paralelo → Task 3 → Task 4. Depois (coordenador): testes completos, push e deploy.
