# Fase 3 — Geração: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Botão "Gerar ano" que cria as sessões do ano como **pendentes** a partir das premissas, e a caixa de **Pendentes** para confirmar, mover ou descartar (uma a uma ou em lote).

**Architecture:** O motor `gerar` já está pronto e testado (`src/dominio/motor/gerar.ts`, 11 testes em `tests/dominio/motor/gerar.test.ts`). Esta fase liga o motor ao banco (gravação idempotente por `chave_geracao`) e à interface: o botão fica na aba Premissas; a aba Registrar passa a abrir a lista de pendentes, com o botão "Novo registro".

**Tech Stack:** React 19 + TypeScript, Vitest 5, Supabase (Postgres + RLS), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-calendario-mr-design.md` (§5 `chave_geracao`, §6.3, §8 Registrar/Premissas, §11 fase 3).

## Global Constraints

- Sugestões são gravadas com `status = 'pendente'`, `origem = 'motor'`, `premissa_id`, `chave_geracao` e o motivo em `descricao`.
- Rodar "Gerar ano" de novo **não duplica** e **não mexe** em registros já confirmados, movidos ou descartados (upsert com `ignoreDuplicates` em `chave_geracao` + o motor recebe as chaves já existentes, inclusive de descartados).
- Só Edição gera, confirma, move e descarta (RLS já garante a escrita).
- Textos em português do Brasil. Datas `DataISO` e funções de `src/dominio/datas.ts`.
- Comandos: `npm test`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:integracao`, `npm run test:e2e`, build com `VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Não fazer push. Não aplicar nada na produção.

## Interfaces já existentes (usar, não recriar)

- `gerar(ctx: ContextoAno, chavesExistentes?: Set<string>): ResultadoGeracao` e `interface Sugestao { tipoId; data; hora; titulo; chaveGeracao; premissaId; motivo }`, `ResultadoGeracao { sugestoes; alertas; naoSugeridas }` — `src/dominio/motor/gerar.ts`.
- `useContextoAnos(anos)` → `{ premissas, tipos, registros, carregando, erro, recarregar }` — `src/app/useContextoAnos.ts` (registros sem descartados, ano ±1).
- `ListaAlertas` — `src/app/componentes/ListaAlertas.tsx`.
- `listarAniversarios`, `listarTipos` — `src/dados/cadastros.ts`; `gravarInformacoes(infos, tipos)` — `src/dados/registros.ts`; `informacoesDoAno(ano, aniversarios)` — `src/dominio/calculadoras/informacoesDoAno.ts`.
- `formatarDataCurta`, `NOMES_MESES`, `deISO`, `hojeBrasil` — `src/dominio/datas.ts`. `corDoRegistro` / helpers em `src/dominio/visual.ts` (leia o arquivo).

---

### Task 1: Dados da geração e dos pendentes

**Files:**
- Create: `src/dados/geracao.ts`, `src/dados/linhasSugestao.ts` (puro, sem importar o cliente Supabase, para poder ser usado no teste de integração em Node)
- Modify: `src/dados/registros.ts` (exportar `COLUNAS` e `normalizar`)
- Test: `tests/integracao/geracao.test.ts`

**Interfaces — Produces:**
- `listarChavesGeracao(ano: number): Promise<Set<string>>` — todas as `chave_geracao` não nulas de registros do ano, **inclusive descartados**.
- `paraLinhasSugestao(s: Sugestao[])` — linhas para o banco, em `src/dados/linhasSugestao.ts`.
- `gravarSugestoes(s: Sugestao[]): Promise<number>` — upsert idempotente; devolve quantas foram criadas.
- `listarPendentes(): Promise<Registro[]>` — `status = 'pendente'`, por data e hora.
- `definirStatus(ids: string[], status: 'confirmado' | 'descartado'): Promise<void>`.

- [ ] **Step 1: Em `src/dados/registros.ts`, trocar `const COLUNAS` por `export const COLUNAS` e `const normalizar` por `export const normalizar`.**

- [ ] **Step 2: Criar `src/dados/linhasSugestao.ts` e `src/dados/geracao.ts`**

```ts
// src/dados/linhasSugestao.ts
import type { Sugestao } from '../dominio/motor/gerar';

export const paraLinhasSugestao = (s: Sugestao[]) => s.map((x) => ({
  tipo_id: x.tipoId, data: x.data, hora: x.hora, titulo: x.titulo, descricao: x.motivo,
  status: 'pendente' as const, origem: 'motor' as const, premissa_id: x.premissaId, chave_geracao: x.chaveGeracao,
}));
```

```ts
// src/dados/geracao.ts
import type { Sugestao } from '../dominio/motor/gerar';
import type { Registro } from '../dominio/tipos';
import { paraLinhasSugestao } from './linhasSugestao';
import { COLUNAS, normalizar } from './registros';
import { supabase } from './supabase';

export async function listarChavesGeracao(ano: number): Promise<Set<string>> {
  const { data, error } = await supabase.from('registros').select('chave_geracao')
    .gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`).not('chave_geracao', 'is', null);
  if (error) throw error;
  return new Set(data.map((r) => r.chave_geracao as string));
}

export async function gravarSugestoes(s: Sugestao[]): Promise<number> {
  if (s.length === 0) return 0;
  const { data, error } = await supabase.from('registros')
    .upsert(paraLinhasSugestao(s), { onConflict: 'chave_geracao', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;
  return data.length;
}

export async function listarPendentes(): Promise<Registro[]> {
  const { data, error } = await supabase.from('registros').select(COLUNAS)
    .eq('status', 'pendente').order('data').order('hora', { nullsFirst: true });
  if (error) throw error;
  return data.map(normalizar);
}

export async function definirStatus(ids: string[], status: 'confirmado' | 'descartado'): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('registros').update({ status }).in('id', ids);
  if (error) throw error;
}
```

- [ ] **Step 3: Escrever `tests/integracao/geracao.test.ts`**

O teste usa clientes reais e importa só `src/dados/linhasSugestao.ts` (não `geracao.ts`, que carrega o cliente do navegador). Ele reproduz as mesmas chamadas com o cliente do editor:

```ts
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { paraLinhasSugestao } from '../../src/dados/linhasSugestao';
import type { Sugestao } from '../../src/dominio/motor/gerar';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, total: SupabaseClient;
let sugestoes: Sugestao[];

beforeAll(async () => {
  [editor, total] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente);
  const { data: tipo } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão Instrutiva').single();
  const { data: premissa } = await admin.from('premissas').select('id').eq('modelo', 'intervalo').limit(1).single();
  sugestoes = [1, 2].map((i) => ({
    tipoId: tipo!.id, data: `2031-03-0${i}`, hora: null, titulo: `${RODADA} sugestão ${i}`,
    chaveGeracao: `${RODADA}:sug:${i}`, premissaId: premissa!.id, motivo: 'motivo de teste',
  }));
});
afterAll(async () => {
  await admin.from('registros').delete().like('chave_geracao', `${RODADA}:%`);
  await limpar();
});

const gravar = (c: SupabaseClient, s: Sugestao[]) => c.from('registros')
  .upsert(paraLinhasSugestao(s), { onConflict: 'chave_geracao', ignoreDuplicates: true }).select('id');

describe('gravação de sugestões', () => {
  test('editor grava como pendente e regravar não duplica nem altera', async () => {
    const r1 = await gravar(editor, sugestoes);
    expect(r1.error).toBeNull();
    expect(r1.data).toHaveLength(2);
    await editor.from('registros').update({ status: 'descartado' }).eq('chave_geracao', `${RODADA}:sug:1`);
    const r2 = await gravar(editor, sugestoes);
    expect(r2.data).toHaveLength(0);
    const { data } = await admin.from('registros').select('status, origem, descricao, chave_geracao')
      .like('chave_geracao', `${RODADA}:%`).order('chave_geracao');
    expect(data).toEqual([
      { status: 'descartado', origem: 'motor', descricao: 'motivo de teste', chave_geracao: `${RODADA}:sug:1` },
      { status: 'pendente', origem: 'motor', descricao: 'motivo de teste', chave_geracao: `${RODADA}:sug:2` },
    ]);
  });

  test('editor lê chaves inclusive de descartados; visualização não grava', async () => {
    const { data } = await editor.from('registros').select('chave_geracao')
      .gte('data', '2031-01-01').lte('data', '2031-12-31').not('chave_geracao', 'is', null);
    expect(data!.map((r) => r.chave_geracao)).toEqual(expect.arrayContaining([`${RODADA}:sug:1`, `${RODADA}:sug:2`]));
    const r = await gravar(total, [{ ...sugestoes[0], chaveGeracao: `${RODADA}:sug:x` }]);
    expect(r.error).not.toBeNull();
  });
});
```

- [ ] **Step 4: Rodar** `npm run test:integracao` (esperado: todos passam, 17) e `npx tsc --noEmit -p tsconfig.app.json`, `npm test`.

- [ ] **Step 5: Commit** (inclua `src/dados/linhasSugestao.ts`) `feat(geracao): gravar sugestões e ler/confirmar pendentes`.

---

### Task 2: Botão "Gerar ano" na aba Premissas

**Files:**
- Modify: `src/app/paginas/Premissas.tsx`

**Interfaces — Consumes:** Task 1 (`listarChavesGeracao`, `gravarSugestoes`), `gerar`, `informacoesDoAno`, `gravarInformacoes`, `listarAniversarios`.

Comportamento:
- Entre o seletor de ano e "Alertas de {ano}", uma caixa (classe `painel-alertas`) com o título `Gerar {ano}` e o texto: `Cria como pendentes as sessões do ano pelas premissas, mais luas, feriados, datas comemorativas e aniversários. Pode rodar de novo: nada é duplicado e o que você confirmou, moveu ou descartou não muda.`
- Botão `Gerar {ano}` (desabilitado durante a geração, rótulo `Gerando…`). Antes, `confirm('Gerar as sugestões de {ano}?')`.
- Ao gerar:
  1. `const [anivs, chaves] = await Promise.all([listarAniversarios(), listarChavesGeracao(ano)])`;
  2. `const infos = informacoesDoAno(ano, anivs)`; `const novasInfos = await gravarInformacoes(infos, tipos)`;
  3. `const r = gerar({ ano, premissas, tipos, registros }, chaves)` (premissas/tipos/registros do `useContextoAnos`);
  4. `const novas = await gravarSugestoes(r.sugestoes)`; `await recarregar()`;
  5. Guarde em estado e mostre: `{novas} sessões sugeridas como pendentes · {novasInfos} informações adicionadas.` e, se `novas > 0`, um link `Revisar pendentes` para `/registrar`. Se `r.naoSugeridas.length`, o subtítulo `Não foi possível sugerir` seguido de `<ListaAlertas alertas={r.naoSugeridas} />`.
  6. Em erro: `Não foi possível gerar. Tente de novo.` (classe `erro`).

- [ ] **Step 1: Implementar** (imports: `Link` de `react-router-dom`; `gerar` de `../../dominio/motor/gerar`; `listarChavesGeracao`, `gravarSugestoes` de `../../dados/geracao`; `listarAniversarios` de `../../dados/cadastros`; `gravarInformacoes` de `../../dados/registros`; `informacoesDoAno` de `../../dominio/calculadoras/informacoesDoAno`; tipo `Alerta`).
- [ ] **Step 2: Conferir** `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, build.
- [ ] **Step 3: Commit** `feat(premissas): botão Gerar ano`.

---

### Task 3: Caixa de Pendentes na aba Registrar

**Files:**
- Create: `src/app/paginas/Pendentes.tsx`
- Modify: `src/app/App.tsx` (rota `/registrar`), `src/app/componentes/Navegacao.tsx` (aba Registrar aponta para `/registrar`), `src/app/estilo.css` (acrescentar no fim)

**Interfaces — Consumes:** Task 1 (`listarPendentes`, `definirStatus`), `listarTipos`, `formatarDataCurta`, `NOMES_MESES`, `deISO`.

Comportamento (rota `/registrar`, só Edição — use `ed(<Pendentes />)` como as outras rotas de editor; declare-a **antes** de `/registrar/novo` e `/registrar/:id`):
- Título `Registrar`; botão-link `+ Novo registro` para `/registrar/novo`.
- Seção `Pendentes ({n})`. Vazio: `Nenhum registro pendente.`; carregando: `Carregando…`; erro: `Não foi possível carregar os pendentes.`
- Agrupados por mês (`{NOMES_MESES[mes-1]} de {ano}`), cada grupo com o botão `Confirmar o mês`.
- Cada linha (classe `pendente-linha`): checkbox (aria-label = `Selecionar {titulo} em {dataCurta}`), `formatarDataCurta(data)`, hora se houver, bolinha com a cor do tipo, título, e a `descricao` (motivo) em texto pequeno; botões `Confirmar`, `Mover` (link para `/registrar/{id}`) e `Descartar`.
- Barra de seleção quando houver selecionados: `Confirmar selecionados ({n})` e `Descartar selecionados ({n})`.
- `Descartar` (individual ou em lote) pede `confirm('Descartar {n} registro(s)? O motor não vai sugerir a mesma data de novo.')`.
- Cada ação chama `definirStatus` e recarrega a lista; em erro mostra `Não foi possível salvar. Tente de novo.`
- Na `Navegacao`, a aba `Registrar` passa a ser `{ para: '/registrar', rotulo: 'Registrar' }`.

CSS a acrescentar:

```css
.pendente-linha { display: grid; grid-template-columns: auto 1fr; gap: .2rem .6rem; padding: .5rem 0; border-bottom: 1px solid #e5e7eb; }
.pendente-linha .motivo { grid-column: 2; color: #6b7280; font-size: .8rem; }
.pendente-linha .acoes { grid-column: 2; display: flex; gap: .4rem; flex-wrap: wrap; }
.bolinha { display: inline-block; width: .7rem; height: .7rem; border-radius: 50%; margin-right: .3rem; vertical-align: middle; }
.barra-selecao { position: sticky; top: 0; background: #fff; padding: .5rem 0; display: flex; gap: .5rem; z-index: 1; }
```

- [ ] **Step 1: Implementar `Pendentes.tsx`, rota e aba.**
- [ ] **Step 2: Conferir** `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, build.
- [ ] **Step 3: Commit** `feat(registrar): caixa de pendentes com confirmar, mover e descartar`.

---

### Task 4: E2E — confirmar um pendente

**Files:**
- Create: `tests/e2e/pendentes.spec.ts`

Cenário (siga o padrão de `tests/e2e/alertas.spec.ts`: `admin`, `criarConvite`, `limpar`, `RODADA`):
1. Pelo admin, insira dois registros `Sessão de Escala` com `status: 'pendente'`, `origem: 'motor'`, datas `2031-02-01` e `2031-02-15`, títulos `${RODADA} pendente A` e `${RODADA} pendente B`.
2. Cadastre um editor pelo convite (nível 1) e espere a aba `Calendário` (20 s).
3. Clique na aba `Registrar`; veja `${RODADA} pendente A`.
4. Na linha do A, clique `Confirmar`. Espere o A sumir da lista.
5. Selecione o B pelo checkbox e clique `Descartar selecionados (1)` aceitando o `confirm` (`page.once('dialog', d => d.accept())`). Espere o B sumir.
6. Pelo admin, confira: A `confirmado`, B `descartado`.
7. `test.afterAll(limpar)` (limpa por título `${RODADA}%`).

- [ ] **Step 1: Escrever e rodar** `npm run test:e2e` (3 testes passam).
- [ ] **Step 2: Commit** `test(e2e): confirmar e descartar pendentes`.

## Ordem de execução

Task 1 → Tasks 2 e 3 em paralelo → Task 4. Depois (coordenador): testes completos, push e deploy (não há migração nova nesta fase).
