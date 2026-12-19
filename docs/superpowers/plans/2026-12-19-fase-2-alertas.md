# Fase 2 — Alertas: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O motor `validar` das premissas, as 13 premissas iniciais (§6.5) cadastradas no banco, o painel de alertas ao vivo no formulário de registro e a aba Premissas com os alertas do ano.

**Architecture:** O motor é TypeScript puro em `src/dominio/motor/`: um validador por modelo de regra (§6.2), todos com a mesma assinatura `(premissa, contexto) => Alerta[]`, e um `validar` que despacha pelas premissas ativas. A tabela `premissas` (só Edição lê/escreve) vem com as premissas do áudio já cadastradas. A tela simula a mudança no navegador e compara alertas antes/depois (§6.4); nada bloqueia salvar.

**Tech Stack:** React 19 + TypeScript, Vitest 5, Supabase (Postgres + RLS), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-calendario-mr-design.md` (§2.3, §5, §5.1, §6.1, §6.2, §6.4, §6.5, §8 Premissas, §10, §11 fase 2).

## Global Constraints

- Datas são `DataISO` (`'YYYY-MM-DD'`) com as funções de `src/dominio/datas.ts` (aritmética UTC). Nunca `new Date('YYYY-MM-DD')` local.
- Dia da semana: 0 = domingo … 6 = sábado (igual a `diaDaSemana`).
- Um evento **conta** para as premissas só com status `pendente` ou `confirmado`. Descartados e informações nunca contam.
- **Dia livre** (§2.3): nenhum evento de tipo `e_sessao` com status `pendente`/`confirmado` naquele dia (opcionalmente ignorando um registro).
- Alertas **não impedem** salvar. `obrigatoria` → 🔴, `preferencia` → 🟡.
- Textos da interface em português do Brasil.
- Testes de domínio em `tests/dominio/`, de integração em `tests/integracao/` (rodam contra o Supabase dev, `npm run test:integracao`), e2e em `tests/e2e/`.
- Comandos: `npm test`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:integracao`, `npm run test:e2e`.
- Commits terminam com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Não aplicar migrações em produção (o coordenador faz isso no fim).

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/dominio/motor/tipos.ts` | Tipos do motor e parâmetros de cada modelo |
| `src/dominio/motor/contexto.ts` | Funções de apoio: ocorrências, dia livre, n-ésimo dia da semana, formatação, criação de alerta |
| `src/dominio/motor/modelos/calendario.ts` | `recorrencia_mensal`, `data_fixa_anual`, `dia_semana`, `proximidade_alvo` |
| `src/dominio/motor/modelos/sequencia.ts` | `intervalo`, `janela_primeira`, `ordem_primeiras`, `excecao_limitada` |
| `src/dominio/motor/modelos/frequencia.ts` | `condicao_livre`, `frequencia_minima` |
| `src/dominio/motor/validar.ts` | `validar`, `simularMudanca`, `compararAlertas` |
| `supabase/migrations/20261219000005_premissas.sql` | Tabela, RLS, grants e as premissas iniciais |
| `src/dados/premissas.ts` | Ler premissas e ligar/desligar |
| `src/app/useContextoAnos.ts` | Carrega premissas, tipos e registros dos anos pedidos (±1 ano de margem) |
| `src/app/componentes/ListaAlertas.tsx` | Lista visual de alertas (usada no formulário e na aba Premissas) |
| `src/app/componentes/PainelAlertas.tsx` | Painel ao vivo do formulário (novos, resolvidos, continuam) |
| `src/app/paginas/Premissas.tsx` | Aba Premissas: alertas do ano + lista de premissas com ativar/desativar |

## Ordem de execução (no máximo 3 subagentes ao mesmo tempo)

1. Task 1.
2. Tasks 2, 3 e 4 em paralelo (arquivos separados).
3. Tasks 5 e 6 em paralelo.
4. Tasks 7 e 8 em paralelo.
5. Task 9.

---

### Task 1: Tipos e funções de apoio do motor

**Files:**
- Create: `src/dominio/motor/tipos.ts`, `src/dominio/motor/contexto.ts`
- Create: `tests/dominio/motor/fixtures.ts`
- Test: `tests/dominio/motor/contexto.test.ts`

**Interfaces:**
- Consumes: `DataISO`, `Registro`, `TipoRegistro` de `src/dominio/tipos.ts`; `deISO`, `paraISO`, `somarDias`, `diaDaSemana` de `src/dominio/datas.ts`.
- Produces: tudo abaixo, usado pelas Tasks 2–8.

- [ ] **Step 1: Criar `src/dominio/motor/tipos.ts`**

```ts
import type { Registro, TipoRegistro } from '../tipos';

export type Forca = 'obrigatoria' | 'preferencia';
export const MODELOS = [
  'recorrencia_mensal', 'data_fixa_anual', 'intervalo', 'dia_semana', 'condicao_livre',
  'frequencia_minima', 'janela_primeira', 'ordem_primeiras', 'proximidade_alvo', 'excecao_limitada',
] as const;
export type Modelo = (typeof MODELOS)[number];

export interface Premissa {
  id: string; modelo: Modelo; tipo_alvo_id: string | null;
  parametros: Record<string, unknown>; forca: Forca; ativa: boolean;
  descricao: string; ordem: number;
}

/** `chave` identifica o mesmo alerta antes e depois de uma mudança simulada. */
export interface Alerta {
  chave: string; forca: Forca; premissaId: string;
  registrosIds: string[]; mensagem: string; correcaoSugerida?: string;
}

/** `registros` pode trazer o ano anterior e o seguinte como margem; os alertas são só do `ano`. */
export interface ContextoAno {
  ano: number; premissas: Premissa[]; tipos: TipoRegistro[]; registros: Registro[];
}

export type Validador = (p: Premissa, ctx: ContextoAno) => Alerta[];

export interface ParamsRecorrenciaMensal {
  diaSemana: number; ocorrencias: number[]; meses?: number[];
  /** outros tipos que também cumprem a data (ex.: Transmissão no lugar da Escala) */
  tiposAceitos?: string[];
  /** só reserva datas na geração (fase 3); não gera alertas */
  apenasReservar?: boolean;
}
export interface ParamsDataFixaAnual { datas: { dia: number; mes: number; nome: string }[] }
export interface ParamsIntervalo { minimo?: number; maximo?: number }
export interface ParamsDiaSemana { dias: number[]; ocorrencias?: number[] }
export interface ParamsCondicaoLivre { exige: 'proprio_dia' | 'dia_anterior' | 'fim_de_semana' }
export interface ParamsFrequenciaMinima {
  quantidade: number; periodo: 'mes' | 'bimestre' | 'semestre' | 'ano';
  alvo?: 'tipo' | 'fim_de_semana_livre';
  /** pula o período se houver registro deste tipo fora dos sábados listados (ex.: Transmissão extra) */
  excetoSe?: { tipoId: string; naoNoSabado?: number[] };
}
export interface ParamsJanelaPrimeira { de: string; ate: string } // 'MM-DD'
export interface ParamsOrdemPrimeiras { sequencia: string[]; intervaloMin?: number; intervaloMax?: number }
export interface ParamsProximidadeAlvo { tipoOrigemId: string; dia: number; tolerancia: number; meses: number[] }
export interface ParamsExcecaoLimitada { tiposSituacao: string[]; maximoPorAno: number }
```

- [ ] **Step 2: Criar `tests/dominio/motor/fixtures.ts`**

```ts
import type { Registro, TipoRegistro } from '../../../src/dominio/tipos';
import type { ContextoAno, Forca, Modelo, Premissa } from '../../../src/dominio/motor/tipos';

export const T = {
  escala: 't-escala', transmissao: 't-transmissao', anual: 't-anual', casal: 't-casal',
  instrutiva: 't-instrutiva', ci: 't-ci', direcao: 't-direcao', quad: 't-quad',
  extra: 't-extra', casamento: 't-casamento', lua: 't-lua',
};
const ev = (id: string, nome: string, e_sessao = true): TipoRegistro =>
  ({ id, codigo: null, nome, categoria: 'evento', cor: '#000000', e_sessao });
export const tipos: TipoRegistro[] = [
  ev(T.escala, 'Sessão de Escala'), ev(T.transmissao, 'Transmissão da Assistência'),
  ev(T.anual, 'Sessão de Escala Anual'), ev(T.casal, 'Sessão de Casal'),
  ev(T.instrutiva, 'Sessão Instrutiva'), ev(T.ci, 'Sessão de Caráter Instrutivo'),
  ev(T.direcao, 'Sessão da Direção'), ev(T.quad, 'Sessão do Quadrimestre'),
  ev(T.extra, 'Sessão Extra (irmandade)'), ev(T.casamento, 'Casamento', false),
  { id: T.lua, codigo: 'lua', nome: 'Fase da Lua', categoria: 'informacao', cor: '#000000', e_sessao: false },
];

let seq = 0;
export function reg(tipo_id: string, data: string, extra: Partial<Registro> = {}): Registro {
  seq += 1;
  return {
    id: `r${seq}`, tipo_id, data, hora: null, titulo: 'x', descricao: null,
    status: tipo_id === T.lua ? null : 'confirmado', origem: 'manual',
    chave_geracao: null, atualizado_em: '', ...extra,
  };
}

export function premissa(modelo: Modelo, tipo_alvo_id: string | null, parametros: object,
  forca: Forca = 'obrigatoria', id = `p-${modelo}`): Premissa {
  return { id, modelo, tipo_alvo_id, parametros: parametros as Record<string, unknown>,
    forca, ativa: true, descricao: '', ordem: 0 };
}

export const ctx = (registros: Registro[], premissas: Premissa[] = [], ano = 2027): ContextoAno =>
  ({ ano, premissas, tipos, registros });
```

- [ ] **Step 3: Escrever o teste `tests/dominio/motor/contexto.test.ts`**

```ts
import { describe, expect, test } from 'vitest';
import {
  alerta, conta, diaLivre, fmt, nEsimoDiaSemana, nomeTipo, ocorrencias, ordemNoMes, sabadoDoFimDeSemana,
} from '../../../src/dominio/motor/contexto';
import { T, ctx, premissa, reg } from './fixtures';

describe('apoio do motor', () => {
  test('conta só pendente e confirmado', () => {
    expect(conta(reg(T.escala, '2027-01-02'))).toBe(true);
    expect(conta(reg(T.escala, '2027-01-02', { status: 'pendente' }))).toBe(true);
    expect(conta(reg(T.escala, '2027-01-02', { status: 'descartado' }))).toBe(false);
    expect(conta(reg(T.lua, '2027-01-02'))).toBe(false);
  });

  test('ocorrencias filtra tipo, status e ano e ordena por data', () => {
    const a = reg(T.escala, '2027-01-16'); const b = reg(T.escala, '2027-01-02');
    const c = reg(T.escala, '2026-12-19'); const d = reg(T.escala, '2027-01-09', { status: 'descartado' });
    const x = ctx([a, b, c, d, reg(T.casal, '2027-01-30')]);
    expect(ocorrencias(x, T.escala).map((r) => r.id)).toEqual([c.id, b.id, a.id]);
    expect(ocorrencias(x, T.escala, 2027).map((r) => r.id)).toEqual([b.id, a.id]);
  });

  test('diaLivre ignora informações, não-sessões, descartados e o registro indicado', () => {
    const esc = reg(T.escala, '2027-01-02');
    const x = ctx([esc, reg(T.lua, '2027-01-03'), reg(T.casamento, '2027-01-03'),
      reg(T.escala, '2027-01-09', { status: 'descartado' })]);
    expect(diaLivre(x, '2027-01-02')).toBe(false);
    expect(diaLivre(x, '2027-01-02', esc.id)).toBe(true);
    expect(diaLivre(x, '2027-01-03')).toBe(true);
    expect(diaLivre(x, '2027-01-09')).toBe(true);
  });

  test('n-ésimo dia da semana e ordem no mês', () => {
    expect(nEsimoDiaSemana(2027, 1, 6, 1)).toBe('2027-01-02');
    expect(nEsimoDiaSemana(2027, 1, 6, 3)).toBe('2027-01-16');
    expect(nEsimoDiaSemana(2027, 1, 6, 5)).toBe('2027-01-30');
    expect(nEsimoDiaSemana(2027, 2, 6, 5)).toBeNull();
    expect(ordemNoMes('2027-01-30')).toBe(5);
    expect(ordemNoMes('2027-01-02')).toBe(1);
  });

  test('sábado do fim de semana de sexta, sábado e domingo', () => {
    expect(sabadoDoFimDeSemana('2027-01-29')).toBe('2027-01-30');
    expect(sabadoDoFimDeSemana('2027-01-30')).toBe('2027-01-30');
    expect(sabadoDoFimDeSemana('2027-01-31')).toBe('2027-01-30');
  });

  test('formatação, nome de tipo e alerta', () => {
    expect(fmt('2027-03-07')).toBe('07/03');
    expect(nomeTipo(ctx([]), T.instrutiva)).toBe('Sessão Instrutiva');
    expect(nomeTipo(ctx([]), 'nao-existe')).toBe('tipo removido');
    const p = premissa('intervalo', T.instrutiva, {}, 'preferencia', 'p1');
    expect(alerta(p, 'a:b', ['a', 'b'], 'msg', 'faça X')).toEqual({
      chave: 'p1:a:b', forca: 'preferencia', premissaId: 'p1',
      registrosIds: ['a', 'b'], mensagem: 'msg', correcaoSugerida: 'faça X',
    });
  });
});
```

- [ ] **Step 4: Rodar e ver falhar**

Run: `npx vitest run tests/dominio/motor/contexto.test.ts`
Expected: FAIL (módulo `contexto` não existe).

- [ ] **Step 5: Criar `src/dominio/motor/contexto.ts`**

```ts
import { deISO, diaDaSemana, diasNoMes, paraISO, somarDias } from '../datas';
import type { DataISO, Registro } from '../tipos';
import type { Alerta, ContextoAno, Premissa } from './tipos';

export const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const NOMES_MESES_MIN = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Evento que conta para as premissas: pendente ou confirmado. */
export const conta = (r: Registro): boolean => r.status === 'pendente' || r.status === 'confirmado';

export const anoDe = (d: DataISO): number => deISO(d).ano;
export const mesDe = (d: DataISO): number => deISO(d).mes;

const porData = (a: Registro, b: Registro) =>
  a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? '') || a.id.localeCompare(b.id);

export function ocorrencias(ctx: ContextoAno, tipoId: string | null, ano?: number): Registro[] {
  return ctx.registros
    .filter((r) => r.tipo_id === tipoId && conta(r) && (ano === undefined || anoDe(r.data) === ano))
    .sort(porData);
}

export function sessoesNoDia(ctx: ContextoAno, data: DataISO, ignorarId?: string): Registro[] {
  const sessao = new Set(ctx.tipos.filter((t) => t.e_sessao).map((t) => t.id));
  return ctx.registros.filter((r) => r.data === data && r.id !== ignorarId && conta(r) && sessao.has(r.tipo_id));
}

export const diaLivre = (ctx: ContextoAno, data: DataISO, ignorarId?: string): boolean =>
  sessoesNoDia(ctx, data, ignorarId).length === 0;

export function nEsimoDiaSemana(ano: number, mes: number, diaSemana: number, n: number): DataISO | null {
  const primeiro = paraISO(ano, mes, 1);
  const desloc = (diaSemana - diaDaSemana(primeiro) + 7) % 7;
  const dia = 1 + desloc + (n - 1) * 7;
  return dia <= diasNoMes(ano, mes) ? paraISO(ano, mes, dia) : null;
}

export const ordemNoMes = (d: DataISO): number => Math.ceil(deISO(d).dia / 7);

/** Sábado do fim de semana: o próprio sábado, o dia anterior ao domingo, ou o próximo sábado nos outros dias. */
export function sabadoDoFimDeSemana(d: DataISO): DataISO {
  const ds = diaDaSemana(d);
  if (ds === 6) return d;
  if (ds === 0) return somarDias(d, -1);
  return somarDias(d, 6 - ds);
}

export function fmt(d: DataISO): string {
  const { dia, mes } = deISO(d);
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

export const nomeTipo = (ctx: ContextoAno, tipoId: string | null): string =>
  ctx.tipos.find((t) => t.id === tipoId)?.nome ?? 'tipo removido';

export function alerta(p: Premissa, detalhe: string, registrosIds: string[],
  mensagem: string, correcaoSugerida?: string): Alerta {
  return {
    chave: `${p.id}:${detalhe}`, forca: p.forca, premissaId: p.id, registrosIds, mensagem,
    ...(correcaoSugerida ? { correcaoSugerida } : {}),
  };
}
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run tests/dominio/motor/contexto.test.ts && npx tsc --noEmit -p tsconfig.app.json`
Expected: PASS, sem erros de tipo.

- [ ] **Step 7: Commit**

```bash
git add src/dominio/motor tests/dominio/motor
git commit -m "feat(motor): tipos e funções de apoio do motor de premissas"
```

---

### Task 2: Modelos de calendário (`recorrencia_mensal`, `data_fixa_anual`, `dia_semana`, `proximidade_alvo`)

**Files:**
- Create: `src/dominio/motor/modelos/calendario.ts`
- Test: `tests/dominio/motor/calendario.test.ts`

**Interfaces:**
- Consumes (Task 1): `ContextoAno`, `Premissa`, `Validador`, `ParamsRecorrenciaMensal`, `ParamsDataFixaAnual`, `ParamsDiaSemana`, `ParamsProximidadeAlvo`; `alerta`, `conta`, `ocorrencias`, `nEsimoDiaSemana`, `ordemNoMes`, `fmt`, `nomeTipo`, `NOMES_DIAS`, `NOMES_MESES_MIN`, `mesDe`; fixtures `T`, `reg`, `premissa`, `ctx`.
- Produces: `export const recorrenciaMensal: Validador`, `dataFixaAnual: Validador`, `diaSemana: Validador`, `proximidadeAlvo: Validador`.

Regras (só para o `ctx.ano`):
- `recorrencia_mensal`: com `apenasReservar`, nenhum alerta. Senão, para cada mês de `meses` (padrão 1–12) e cada `n` de `ocorrencias`, a data do n-ésimo `diaSemana` (se existir) precisa ter um registro que conta do tipo alvo ou de `tiposAceitos`. Falta → alerta `detalhe = data`, sem registros, mensagem `Falta ${nome} no ${n}º ${NOMES_DIAS[ds]} de ${mês} (${fmt})`, correção `Registrar ${nome} em ${fmt}`.
- `data_fixa_anual`: cada `{dia, mes, nome}` precisa de um registro que conta do tipo alvo naquela data. Falta → `detalhe = data`, mensagem `Falta ${nomeTipo} "${nome}" em ${fmt}`.
- `dia_semana`: cada ocorrência do ano precisa cair num dos `dias` e, se houver `ocorrencias`, na posição do mês (1º…5º). Falha → `detalhe = r.id`, registros `[r.id]`, mensagem `${nome} em ${fmt}: deveria ser em ${descrição}` (descrição: `sábado`, `sexta ou sábado`, `5º sábado`).
- `proximidade_alvo` (alvo = tipo resultante): para cada mês de `meses`, janela = dias `dia−tolerancia` a `dia+tolerancia` (limitada ao mês). Cada registro que conta de `tipoOrigemId` na janela → alerta `detalhe = ${mes}:${id}`, registros `[id]`, mensagem `A ${nomeOrigem} de ${fmt} está a até ${tolerancia} dias do dia ${dia}: deveria ser ${nomeResultante}`, correção `Trocar o tipo para ${nomeResultante}`. Se não há origem na janela e não há nenhum resultante no mês → `detalhe = ${mes}`, mensagem `Falta ${nomeResultante} em ${mês}`, correção `Criar uma ${nomeResultante} extra perto do dia ${dia}`.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, test } from 'vitest';
import { dataFixaAnual, diaSemana, proximidadeAlvo, recorrenciaMensal } from '../../../src/dominio/motor/modelos/calendario';
import { T, ctx, premissa, reg } from './fixtures';

describe('recorrencia_mensal', () => {
  const p = premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1, 3], meses: [1], tiposAceitos: [T.transmissao] });
  test('sem alertas quando 1º e 3º sábado têm Escala (ou Transmissão aceita)', () => {
    const x = ctx([reg(T.escala, '2027-01-02'), reg(T.transmissao, '2027-01-16')]);
    expect(recorrenciaMensal(p, x)).toEqual([]);
  });
  test('alerta a data que falta; descartado não conta', () => {
    const x = ctx([reg(T.escala, '2027-01-02'), reg(T.escala, '2027-01-16', { status: 'descartado' })]);
    const a = recorrenciaMensal(p, x);
    expect(a).toHaveLength(1);
    expect(a[0].chave).toBe(`${p.id}:2027-01-16`);
    expect(a[0].mensagem).toBe('Falta Sessão de Escala no 3º sábado de janeiro (16/01)');
    expect(a[0].correcaoSugerida).toBe('Registrar Sessão de Escala em 16/01');
  });
  test('sem meses usa o ano todo; apenasReservar não alerta', () => {
    const todos = premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1] });
    expect(recorrenciaMensal(todos, ctx([]))).toHaveLength(12);
    const reserva = premissa('recorrencia_mensal', T.casal, { diaSemana: 6, ocorrencias: [5], apenasReservar: true });
    expect(recorrenciaMensal(reserva, ctx([]))).toEqual([]);
  });
});

describe('data_fixa_anual', () => {
  const p = premissa('data_fixa_anual', T.anual, { datas: [{ dia: 6, mes: 1, nome: 'Reis' }, { dia: 24, mes: 12, nome: 'Natal' }] });
  test('alerta a data fixa sem registro', () => {
    const a = dataFixaAnual(p, ctx([reg(T.anual, '2027-01-06')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Falta Sessão de Escala Anual "Natal" em 24/12']);
  });
});

describe('dia_semana', () => {
  test('Instrutiva fora do domingo gera alerta com o registro', () => {
    const p = premissa('dia_semana', T.instrutiva, { dias: [0] });
    const ok = reg(T.instrutiva, '2027-03-07'); const errada = reg(T.instrutiva, '2027-03-20');
    const a = diaSemana(p, ctx([ok, errada]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([errada.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva em 20/03: deveria ser em domingo');
  });
  test('Casal precisa ser 5º sábado; vários dias aparecem com "ou"', () => {
    const casal = premissa('dia_semana', T.casal, { dias: [6], ocorrencias: [5] });
    expect(diaSemana(casal, ctx([reg(T.casal, '2027-01-30')]))).toEqual([]);
    expect(diaSemana(casal, ctx([reg(T.casal, '2027-01-23')]))[0].mensagem)
      .toBe('Sessão de Casal em 23/01: deveria ser em 5º sábado');
    const ci = premissa('dia_semana', T.ci, { dias: [5, 6] });
    expect(diaSemana(ci, ctx([reg(T.ci, '2027-01-31')]))[0].mensagem)
      .toBe('Sessão de Caráter Instrutivo em 31/01: deveria ser em sexta ou sábado');
  });
  test('ignora ocorrências de outros anos', () => {
    const p = premissa('dia_semana', T.instrutiva, { dias: [0] });
    expect(diaSemana(p, ctx([reg(T.instrutiva, '2026-12-26')]))).toEqual([]);
  });
});

describe('proximidade_alvo', () => {
  const p = premissa('proximidade_alvo', T.transmissao, { tipoOrigemId: T.escala, dia: 22, tolerancia: 3, meses: [1, 3] });
  test('Escala de 20/03 (±3 do dia 22) deveria ser Transmissão', () => {
    const esc = reg(T.escala, '2027-03-20');
    const a = proximidadeAlvo(p, ctx([esc, reg(T.transmissao, '2027-01-23')]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([esc.id]);
    expect(a[0].mensagem).toBe('A Sessão de Escala de 20/03 está a até 3 dias do dia 22: deveria ser Transmissão da Assistência');
    expect(a[0].correcaoSugerida).toBe('Trocar o tipo para Transmissão da Assistência');
  });
  test('mês sem Escala na janela e sem Transmissão pede extra', () => {
    const a = proximidadeAlvo(p, ctx([reg(T.escala, '2027-01-16'), reg(T.transmissao, '2027-03-20')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Falta Transmissão da Assistência em janeiro']);
    expect(a[0].correcaoSugerida).toBe('Criar uma Transmissão da Assistência extra perto do dia 22');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/dominio/motor/calendario.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/dominio/motor/modelos/calendario.ts`**

```ts
import { diaDaSemana, diasNoMes, paraISO } from '../../datas';
import {
  NOMES_DIAS, NOMES_MESES_MIN, alerta, conta, fmt, mesDe, nEsimoDiaSemana, nomeTipo, ocorrencias, ordemNoMes,
} from '../contexto';
import type {
  ParamsDataFixaAnual, ParamsDiaSemana, ParamsProximidadeAlvo, ParamsRecorrenciaMensal, Validador,
} from '../tipos';

const MESES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const listaOu = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ou ${xs[xs.length - 1]}`;

export const recorrenciaMensal: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsRecorrenciaMensal;
  if (pr.apenasReservar) return [];
  const aceitos = new Set([p.tipo_alvo_id, ...(pr.tiposAceitos ?? [])]);
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return (pr.meses ?? MESES).flatMap((mes) => pr.ocorrencias.flatMap((n) => {
    const data = nEsimoDiaSemana(ctx.ano, mes, pr.diaSemana, n);
    if (!data) return [];
    const tem = ctx.registros.some((r) => r.data === data && conta(r) && aceitos.has(r.tipo_id));
    return tem ? [] : [alerta(p, data, [],
      `Falta ${nome} no ${n}º ${NOMES_DIAS[pr.diaSemana]} de ${NOMES_MESES_MIN[mes - 1]} (${fmt(data)})`,
      `Registrar ${nome} em ${fmt(data)}`)];
  }));
};

export const dataFixaAnual: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsDataFixaAnual;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return pr.datas.flatMap(({ dia, mes, nome: n }) => {
    const data = paraISO(ctx.ano, mes, dia);
    const tem = ctx.registros.some((r) => r.data === data && conta(r) && r.tipo_id === p.tipo_alvo_id);
    return tem ? [] : [alerta(p, data, [], `Falta ${nome} "${n}" em ${fmt(data)}`, `Registrar ${nome} em ${fmt(data)}`)];
  });
};

export const diaSemana: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsDiaSemana;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  const dias = listaOu(pr.dias.map((d) => NOMES_DIAS[d]));
  const descricao = pr.ocorrencias ? `${listaOu(pr.ocorrencias.map((n) => `${n}º`))} ${dias}` : dias;
  return ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).flatMap((r) => {
    const ok = pr.dias.includes(diaDaSemana(r.data)) && (!pr.ocorrencias || pr.ocorrencias.includes(ordemNoMes(r.data)));
    return ok ? [] : [alerta(p, r.id, [r.id], `${nome} em ${fmt(r.data)}: deveria ser em ${descricao}`)];
  });
};

export const proximidadeAlvo: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsProximidadeAlvo;
  const nomeRes = nomeTipo(ctx, p.tipo_alvo_id);
  const nomeOri = nomeTipo(ctx, pr.tipoOrigemId);
  return pr.meses.flatMap((mes) => {
    const de = paraISO(ctx.ano, mes, Math.max(1, pr.dia - pr.tolerancia));
    const ate = paraISO(ctx.ano, mes, Math.min(diasNoMes(ctx.ano, mes), pr.dia + pr.tolerancia));
    const origens = ocorrencias(ctx, pr.tipoOrigemId, ctx.ano).filter((r) => r.data >= de && r.data <= ate);
    if (origens.length > 0) {
      return origens.map((o) => alerta(p, `${mes}:${o.id}`, [o.id],
        `A ${nomeOri} de ${fmt(o.data)} está a até ${pr.tolerancia} dias do dia ${pr.dia}: deveria ser ${nomeRes}`,
        `Trocar o tipo para ${nomeRes}`));
    }
    const temResultante = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).some((r) => mesDe(r.data) === mes);
    return temResultante ? [] : [alerta(p, `${mes}`, [], `Falta ${nomeRes} em ${NOMES_MESES_MIN[mes - 1]}`,
      `Criar uma ${nomeRes} extra perto do dia ${pr.dia}`)];
  });
};
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/dominio/motor/calendario.test.ts && npx tsc --noEmit -p tsconfig.app.json`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/dominio/motor/modelos/calendario.ts tests/dominio/motor/calendario.test.ts
git commit -m "feat(motor): modelos de calendário (recorrência, data fixa, dia da semana, proximidade)"
```

---

### Task 3: Modelos de sequência (`intervalo`, `janela_primeira`, `ordem_primeiras`, `excecao_limitada`)

**Files:**
- Create: `src/dominio/motor/modelos/sequencia.ts`
- Test: `tests/dominio/motor/sequencia.test.ts`

**Interfaces:**
- Consumes (Task 1): `Validador`, `ParamsIntervalo`, `ParamsJanelaPrimeira`, `ParamsOrdemPrimeiras`, `ParamsExcecaoLimitada`; `alerta`, `anoDe`, `conta`, `fmt`, `nomeTipo`, `ocorrencias`; `diferencaDias`, `somarDias` de `datas.ts`; fixtures.
- Produces: `export const intervalo: Validador`, `janelaPrimeira: Validador`, `ordemPrimeiras: Validador`, `excecaoLimitada: Validador`.

Regras:
- `intervalo`: ocorrências do tipo em **todo** o contexto (inclui margem), em ordem. Para cada par consecutivo `(a, b)` com `b` no `ctx.ano`: `d = diferencaDias(a.data, b.data)`. Se `d < minimo` ou `d > maximo` → `detalhe = ${a.id}:${b.id}`, registros `[a.id, b.id]`, mensagem `${nome}: ${fmt(a)} e ${fmt(b)} estão a ${d} dias (esperado ${faixa})`, onde `faixa` é `60–80`, `pelo menos 60` ou `até 80`. Correção: abaixo do mínimo → `Mover a de ${fmt(b)} para ${fmt(a+minimo)} ou depois`; acima do máximo → `Marcar uma ${nome} até ${fmt(a+maximo)}`.
- `janela_primeira`: primeira ocorrência do tipo no ano; sem ocorrência → nada. Fora de `${ano}-${de}` … `${ano}-${ate}` → `detalhe = 'primeira'`, registros `[id]`, mensagem `Primeira ${nome} do ano em ${fmt}: esperada entre ${fmt(de)} e ${fmt(ate)}`.
- `ordem_primeiras` (sem tipo alvo): primeira ocorrência no ano de cada tipo de `sequencia`. Para cada par vizinho da sequência em que os dois existem: se `b.data <= a.data` → `detalhe = ${i}`, registros `[a.id, b.id]`, mensagem `A primeira ${nomeB} (${fmt(b)}) deveria vir depois da primeira ${nomeA} (${fmt(a)})`. Senão, com `intervaloMin/Max` definidos e `d` fora da faixa → mensagem `A primeira ${nomeB} (${fmt(b)}) está a ${d} dias da primeira ${nomeA} (esperado ${faixa})`.
- `excecao_limitada`: ocorrências do tipo no ano cujo **dia anterior** tem registro que conta de algum `tiposSituacao`. Se passarem de `maximoPorAno` → um alerta `detalhe = 'ano'`, registros = essas ocorrências, mensagem `${nome} logo após ${nomesSituacao}: ${n} vezes no ano (máximo ${max}): ${datas}` (datas com `fmt`, separadas por `, `; nomes com ` ou `).

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, test } from 'vitest';
import { excecaoLimitada, intervalo, janelaPrimeira, ordemPrimeiras } from '../../../src/dominio/motor/modelos/sequencia';
import { T, ctx, premissa, reg } from './fixtures';

describe('intervalo', () => {
  const p = premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 });
  test('Instrutivas a 49 dias geram alerta com correção', () => {
    const a1 = reg(T.instrutiva, '2027-03-07'); const a2 = reg(T.instrutiva, '2027-04-25');
    const a = intervalo(p, ctx([a2, a1]));
    expect(a).toHaveLength(1);
    expect(a[0].chave).toBe(`${p.id}:${a1.id}:${a2.id}`);
    expect(a[0].registrosIds).toEqual([a1.id, a2.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva: 07/03 e 25/04 estão a 49 dias (esperado 60–80)');
    expect(a[0].correcaoSugerida).toBe('Mover a de 25/04 para 06/05 ou depois');
  });
  test('acima do máximo e par vindo do ano anterior', () => {
    const a = intervalo(p, ctx([reg(T.instrutiva, '2026-12-27'), reg(T.instrutiva, '2027-03-28')]));
    expect(a[0].mensagem).toBe('Sessão Instrutiva: 27/12 e 28/03 estão a 91 dias (esperado 60–80)');
    expect(a[0].correcaoSugerida).toBe('Marcar uma Sessão Instrutiva até 17/03');
  });
  test('par todo no ano anterior não alerta; descartado não conta', () => {
    expect(intervalo(p, ctx([reg(T.instrutiva, '2026-10-04'), reg(T.instrutiva, '2026-10-11')]))).toEqual([]);
    const x = ctx([reg(T.instrutiva, '2027-03-07'), reg(T.instrutiva, '2027-04-25', { status: 'descartado' }), reg(T.instrutiva, '2027-05-09')]);
    expect(intervalo(p, x)).toEqual([]);
  });
  test('só mínimo', () => {
    const so = premissa('intervalo', T.quad, { minimo: 45 });
    expect(intervalo(so, ctx([reg(T.quad, '2027-01-07'), reg(T.quad, '2027-02-04')]))[0].mensagem)
      .toBe('Sessão do Quadrimestre: 07/01 e 04/02 estão a 28 dias (esperado pelo menos 45)');
  });
});

describe('janela_primeira', () => {
  const p = premissa('janela_primeira', T.direcao, { de: '01-01', ate: '02-28' });
  test('primeira fora da janela', () => {
    const a = janelaPrimeira(p, ctx([reg(T.direcao, '2027-03-06'), reg(T.direcao, '2027-06-05')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Primeira Sessão da Direção do ano em 06/03: esperada entre 01/01 e 28/02']);
  });
  test('dentro da janela ou sem ocorrência: nada', () => {
    expect(janelaPrimeira(p, ctx([reg(T.direcao, '2027-02-06')]))).toEqual([]);
    expect(janelaPrimeira(p, ctx([]))).toEqual([]);
  });
});

describe('ordem_primeiras', () => {
  test('Quadrimestre → Direção → Caráter Instrutivo', () => {
    const p = premissa('ordem_primeiras', null, { sequencia: [T.quad, T.direcao, T.ci] });
    const q = reg(T.quad, '2027-01-07'); const d = reg(T.direcao, '2027-02-06'); const c = reg(T.ci, '2027-01-29');
    const a = ordemPrimeiras(p, ctx([q, d, c]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([d.id, c.id]);
    expect(a[0].mensagem).toBe('A primeira Sessão de Caráter Instrutivo (29/01) deveria vir depois da primeira Sessão da Direção (06/02)');
  });
  test('intervalo entre primeiras e tipo ausente', () => {
    const p = premissa('ordem_primeiras', null, { sequencia: [T.ci, T.instrutiva], intervaloMin: 14, intervaloMax: 31 });
    const a = ordemPrimeiras(p, ctx([reg(T.ci, '2027-02-27'), reg(T.instrutiva, '2027-03-07')]));
    expect(a[0].mensagem).toBe('A primeira Sessão Instrutiva (07/03) está a 8 dias da primeira Sessão de Caráter Instrutivo (esperado 14–31)');
    expect(ordemPrimeiras(p, ctx([reg(T.instrutiva, '2027-03-07')]))).toEqual([]);
  });
});

describe('excecao_limitada', () => {
  const p = premissa('excecao_limitada', T.instrutiva, { tiposSituacao: [T.escala], maximoPorAno: 1 }, 'preferencia');
  test('duas Instrutivas logo após Escala passam do limite', () => {
    const i1 = reg(T.instrutiva, '2027-01-03'); const i2 = reg(T.instrutiva, '2027-01-17');
    const x = ctx([reg(T.escala, '2027-01-02'), reg(T.escala, '2027-01-16'), i1, i2, reg(T.instrutiva, '2027-01-24')]);
    const a = excecaoLimitada(p, x);
    expect(a).toHaveLength(1);
    expect(a[0].forca).toBe('preferencia');
    expect(a[0].registrosIds).toEqual([i1.id, i2.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva logo após Sessão de Escala: 2 vezes no ano (máximo 1): 03/01, 17/01');
  });
  test('uma vez só: nada', () => {
    expect(excecaoLimitada(p, ctx([reg(T.escala, '2027-01-02'), reg(T.instrutiva, '2027-01-03')]))).toEqual([]);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/dominio/motor/sequencia.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/dominio/motor/modelos/sequencia.ts`**

```ts
import { diferencaDias, somarDias } from '../../datas';
import { alerta, anoDe, conta, fmt, nomeTipo, ocorrencias } from '../contexto';
import type {
  ParamsExcecaoLimitada, ParamsIntervalo, ParamsJanelaPrimeira, ParamsOrdemPrimeiras, Validador,
} from '../tipos';

function faixa(min?: number, max?: number): string {
  if (min != null && max != null) return `${min}–${max}`;
  return min != null ? `pelo menos ${min}` : `até ${max}`;
}
const fora = (d: number, min?: number, max?: number) => (min != null && d < min) || (max != null && d > max);

export const intervalo: Validador = (p, ctx) => {
  const { minimo, maximo } = p.parametros as unknown as ParamsIntervalo;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  const occ = ocorrencias(ctx, p.tipo_alvo_id);
  return occ.slice(1).flatMap((b, i) => {
    const a = occ[i];
    if (anoDe(b.data) !== ctx.ano) return [];
    const d = diferencaDias(a.data, b.data);
    if (!fora(d, minimo, maximo)) return [];
    const correcao = minimo != null && d < minimo
      ? `Mover a de ${fmt(b.data)} para ${fmt(somarDias(a.data, minimo))} ou depois`
      : `Marcar uma ${nome} até ${fmt(somarDias(a.data, maximo!))}`;
    return [alerta(p, `${a.id}:${b.id}`, [a.id, b.id],
      `${nome}: ${fmt(a.data)} e ${fmt(b.data)} estão a ${d} dias (esperado ${faixa(minimo, maximo)})`, correcao)];
  });
};

export const janelaPrimeira: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsJanelaPrimeira;
  const primeira = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano)[0];
  if (!primeira) return [];
  const de = `${ctx.ano}-${pr.de}`; const ate = `${ctx.ano}-${pr.ate}`;
  if (primeira.data >= de && primeira.data <= ate) return [];
  return [alerta(p, 'primeira', [primeira.id],
    `Primeira ${nomeTipo(ctx, p.tipo_alvo_id)} do ano em ${fmt(primeira.data)}: esperada entre ${fmt(de)} e ${fmt(ate)}`)];
};

export const ordemPrimeiras: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsOrdemPrimeiras;
  const primeiras = pr.sequencia.map((t) => ocorrencias(ctx, t, ctx.ano)[0]);
  return pr.sequencia.slice(1).flatMap((tb, i) => {
    const a = primeiras[i]; const b = primeiras[i + 1];
    if (!a || !b) return [];
    const nomeA = nomeTipo(ctx, pr.sequencia[i]); const nomeB = nomeTipo(ctx, tb);
    if (b.data <= a.data) {
      return [alerta(p, `${i}`, [a.id, b.id],
        `A primeira ${nomeB} (${fmt(b.data)}) deveria vir depois da primeira ${nomeA} (${fmt(a.data)})`)];
    }
    const d = diferencaDias(a.data, b.data);
    if (pr.intervaloMin == null && pr.intervaloMax == null) return [];
    if (!fora(d, pr.intervaloMin, pr.intervaloMax)) return [];
    return [alerta(p, `${i}`, [a.id, b.id],
      `A primeira ${nomeB} (${fmt(b.data)}) está a ${d} dias da primeira ${nomeA} (esperado ${faixa(pr.intervaloMin, pr.intervaloMax)})`)];
  });
};

export const excecaoLimitada: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsExcecaoLimitada;
  const situacao = new Set(pr.tiposSituacao);
  const apos = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).filter((r) => {
    const antes = somarDias(r.data, -1);
    return ctx.registros.some((x) => x.data === antes && conta(x) && situacao.has(x.tipo_id));
  });
  if (apos.length <= pr.maximoPorAno) return [];
  const nomes = pr.tiposSituacao.map((t) => nomeTipo(ctx, t)).join(' ou ');
  return [alerta(p, 'ano', apos.map((r) => r.id),
    `${nomeTipo(ctx, p.tipo_alvo_id)} logo após ${nomes}: ${apos.length} vezes no ano (máximo ${pr.maximoPorAno}): ${apos.map((r) => fmt(r.data)).join(', ')}`)];
};
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/dominio/motor/sequencia.test.ts && npx tsc --noEmit -p tsconfig.app.json`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/dominio/motor/modelos/sequencia.ts tests/dominio/motor/sequencia.test.ts
git commit -m "feat(motor): modelos de sequência (intervalo, janela, ordem das primeiras, exceção limitada)"
```

---

### Task 4: Modelos de frequência (`condicao_livre`, `frequencia_minima`)

**Files:**
- Create: `src/dominio/motor/modelos/frequencia.ts`
- Test: `tests/dominio/motor/frequencia.test.ts`

**Interfaces:**
- Consumes (Task 1): `Validador`, `ParamsCondicaoLivre`, `ParamsFrequenciaMinima`; `alerta`, `diaLivre`, `sessoesNoDia`, `sabadoDoFimDeSemana`, `ocorrencias`, `ordemNoMes`, `mesDe`, `fmt`, `nomeTipo`, `NOMES_MESES_MIN`; `somarDias`, `diaDaSemana`, `paraISO`, `diasNoMes` de `datas.ts`; fixtures.
- Produces: `export const condicaoLivre: Validador`, `frequenciaMinima: Validador`.

Regras:
- `condicao_livre`: para cada ocorrência do tipo no ano, os dias a checar são: `proprio_dia` → `[data]`; `dia_anterior` → `[data−1]`; `fim_de_semana` → `[sábado, domingo]` de `sabadoDoFimDeSemana(data)`. Algum dia com sessão (ignorando a própria ocorrência) → `detalhe = r.id`, registros `[r.id, ...ids das sessões que ocupam]`, mensagens:
  - `proprio_dia`: `${nome} em ${fmt}: o dia tem outra sessão`
  - `dia_anterior`: `${nome} em ${fmt}: o dia anterior (${fmt}) não está livre`
  - `fim_de_semana`: `${nome} em ${fmt}: o fim de semana ${fmt(sáb)}–${fmt(dom)} não está livre`
- `frequencia_minima`: períodos do ano — `mes` (12, nome `janeiro`…), `bimestre` (6: meses 1–2, 3–4…, nome `jan–fev`), `semestre` (2, nome `1º semestre`/`2º semestre`), `ano` (1, nome `${ano}`). Para cada período:
  - com `excetoSe`: se existir registro que conta de `excetoSe.tipoId` no período **fora** dos sábados de posição `naoNoSabado` (ex.: Transmissão que não está no 1º/3º sábado = extra), pula o período;
  - `alvo: 'fim_de_semana_livre'`: conta os sábados do período (pelo mês do sábado) com sábado e domingo livres;
  - senão conta as ocorrências do tipo alvo com data no período.
  - Se a contagem < `quantidade` → `detalhe = nome do período`, sem registros. Mensagens: fim de semana → `Nenhum fim de semana livre em ${periodo}` quando `quantidade = 1`, senão `${periodo}: ${n} fins de semana livres (mínimo ${q})`; tipo → `${periodo}: ${n} ${nome} (mínimo ${q})`.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, test } from 'vitest';
import { condicaoLivre, frequenciaMinima } from '../../../src/dominio/motor/modelos/frequencia';
import { T, ctx, premissa, reg } from './fixtures';

describe('condicao_livre', () => {
  test('Instrutiva com sábado anterior ocupado', () => {
    const p = premissa('condicao_livre', T.instrutiva, { exige: 'dia_anterior' }, 'preferencia');
    const esc = reg(T.escala, '2027-01-02'); const i = reg(T.instrutiva, '2027-01-03');
    const a = condicaoLivre(p, ctx([esc, i, reg(T.instrutiva, '2027-01-10')]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([i.id, esc.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva em 03/01: o dia anterior (02/01) não está livre');
  });
  test('Caráter Instrutivo numa sexta exige o fim de semana seguinte livre', () => {
    const p = premissa('condicao_livre', T.ci, { exige: 'fim_de_semana' });
    const ci = reg(T.ci, '2027-01-29');
    expect(condicaoLivre(p, ctx([ci, reg(T.casamento, '2027-01-30'), reg(T.lua, '2027-01-31')]))).toEqual([]);
    expect(condicaoLivre(p, ctx([ci, reg(T.casal, '2027-01-30')]))[0].mensagem)
      .toBe('Sessão de Caráter Instrutivo em 29/01: o fim de semana 30/01–31/01 não está livre');
  });
  test('Direção no próprio dia: só ela não ocupa', () => {
    const p = premissa('condicao_livre', T.direcao, { exige: 'proprio_dia' });
    expect(condicaoLivre(p, ctx([reg(T.direcao, '2027-02-13')]))).toEqual([]);
    expect(condicaoLivre(p, ctx([reg(T.direcao, '2027-02-06'), reg(T.escala, '2027-02-06')]))[0].mensagem)
      .toBe('Sessão da Direção em 06/02: o dia tem outra sessão');
  });
});

describe('frequencia_minima', () => {
  test('fim de semana livre por mês', () => {
    const p = premissa('frequencia_minima', null, { quantidade: 1, periodo: 'mes', alvo: 'fim_de_semana_livre' });
    // janeiro: sábados 02, 09, 16, 23, 30 todos ocupados
    const jan = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30'].map((d) => reg(T.escala, d));
    const a = frequenciaMinima(p, ctx(jan));
    expect(a.map((x) => x.mensagem)).toEqual(['Nenhum fim de semana livre em janeiro']);
    expect(a[0].chave).toBe(`${p.id}:janeiro`);
  });
  test('domingo ocupado também tira o fim de semana', () => {
    const p = premissa('frequencia_minima', null, { quantidade: 1, periodo: 'mes', alvo: 'fim_de_semana_livre' });
    const regs = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23'].map((d) => reg(T.escala, d));
    expect(frequenciaMinima(p, ctx([...regs, reg(T.instrutiva, '2027-01-31')])).map((x) => x.mensagem))
      .toEqual(['Nenhum fim de semana livre em janeiro']);
    expect(frequenciaMinima(p, ctx(regs))).toEqual([]);
  });
  test('Casal 1 por semestre', () => {
    const p = premissa('frequencia_minima', T.casal, { quantidade: 1, periodo: 'semestre' });
    expect(frequenciaMinima(p, ctx([reg(T.casal, '2027-01-30')])).map((x) => x.mensagem))
      .toEqual(['2º semestre: 0 Sessão de Casal (mínimo 1)']);
  });
  test('Extra por bimestre, exceto com Transmissão extra', () => {
    const p = premissa('frequencia_minima', T.extra,
      { quantidade: 1, periodo: 'bimestre', excetoSe: { tipoId: T.transmissao, naoNoSabado: [1, 3] } }, 'preferencia');
    const regs = [
      reg(T.extra, '2027-01-07'),          // jan–fev ok
      reg(T.transmissao, '2027-03-20'),    // 3º sábado: não é extra
      reg(T.transmissao, '2027-05-22'),    // 4º sábado: extra → pula mai–jun
      reg(T.extra, '2027-07-08'), reg(T.extra, '2027-09-09'), reg(T.extra, '2027-11-04'),
    ];
    expect(frequenciaMinima(p, ctx(regs)).map((x) => x.mensagem)).toEqual(['mar–abr: 0 Sessão Extra (irmandade) (mínimo 1)']);
  });
  test('Caráter Instrutivo pelo menos 1 no ano', () => {
    const p = premissa('frequencia_minima', T.ci, { quantidade: 1, periodo: 'ano' });
    expect(frequenciaMinima(p, ctx([])).map((x) => x.mensagem)).toEqual(['2027: 0 Sessão de Caráter Instrutivo (mínimo 1)']);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/dominio/motor/frequencia.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/dominio/motor/modelos/frequencia.ts`**

```ts
import { diaDaSemana, diasNoMes, paraISO, somarDias } from '../../datas';
import type { DataISO } from '../../tipos';
import {
  NOMES_MESES_MIN, alerta, fmt, mesDe, nomeTipo, ocorrencias, ordemNoMes, sabadoDoFimDeSemana, sessoesNoDia,
} from '../contexto';
import type { ContextoAno, ParamsCondicaoLivre, ParamsFrequenciaMinima, Validador } from '../tipos';

export const condicaoLivre: Validador = (p, ctx) => {
  const { exige } = p.parametros as unknown as ParamsCondicaoLivre;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).flatMap((r) => {
    let dias: DataISO[];
    let mensagem: string;
    if (exige === 'proprio_dia') {
      dias = [r.data]; mensagem = `${nome} em ${fmt(r.data)}: o dia tem outra sessão`;
    } else if (exige === 'dia_anterior') {
      const antes = somarDias(r.data, -1);
      dias = [antes]; mensagem = `${nome} em ${fmt(r.data)}: o dia anterior (${fmt(antes)}) não está livre`;
    } else {
      const sab = sabadoDoFimDeSemana(r.data); const dom = somarDias(sab, 1);
      dias = [sab, dom]; mensagem = `${nome} em ${fmt(r.data)}: o fim de semana ${fmt(sab)}–${fmt(dom)} não está livre`;
    }
    const ocupando = dias.flatMap((d) => sessoesNoDia(ctx, d, r.id));
    return ocupando.length === 0 ? [] : [alerta(p, r.id, [r.id, ...ocupando.map((o) => o.id)], mensagem)];
  });
};

const ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function periodos(ano: number, periodo: ParamsFrequenciaMinima['periodo']): { nome: string; meses: number[] }[] {
  if (periodo === 'mes') return NOMES_MESES_MIN.map((nome, i) => ({ nome, meses: [i + 1] }));
  if (periodo === 'bimestre') return [1, 3, 5, 7, 9, 11].map((m) => ({ nome: `${ABREV[m - 1]}–${ABREV[m]}`, meses: [m, m + 1] }));
  if (periodo === 'semestre') return [
    { nome: '1º semestre', meses: [1, 2, 3, 4, 5, 6] }, { nome: '2º semestre', meses: [7, 8, 9, 10, 11, 12] }];
  return [{ nome: String(ano), meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }];
}

function sabadosDoMes(ano: number, mes: number): DataISO[] {
  const out: DataISO[] = [];
  for (let dia = 1; dia <= diasNoMes(ano, mes); dia++) {
    const d = paraISO(ano, mes, dia);
    if (diaDaSemana(d) === 6) out.push(d);
  }
  return out;
}

const livre = (ctx: ContextoAno, d: DataISO) => sessoesNoDia(ctx, d).length === 0;

export const frequenciaMinima: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsFrequenciaMinima;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  return periodos(ctx.ano, pr.periodo).flatMap(({ nome: periodo, meses }) => {
    const noPeriodo = (d: DataISO) => d.startsWith(`${ctx.ano}-`) && meses.includes(mesDe(d));
    if (pr.excetoSe) {
      const { tipoId, naoNoSabado = [] } = pr.excetoSe;
      const excecao = ocorrencias(ctx, tipoId, ctx.ano).some((r) => noPeriodo(r.data)
        && !(diaDaSemana(r.data) === 6 && naoNoSabado.includes(ordemNoMes(r.data))));
      if (excecao) return [];
    }
    if (pr.alvo === 'fim_de_semana_livre') {
      const n = meses.flatMap((m) => sabadosDoMes(ctx.ano, m))
        .filter((sab) => livre(ctx, sab) && livre(ctx, somarDias(sab, 1))).length;
      if (n >= pr.quantidade) return [];
      return [alerta(p, periodo, [], pr.quantidade === 1
        ? `Nenhum fim de semana livre em ${periodo}`
        : `${periodo}: ${n} fins de semana livres (mínimo ${pr.quantidade})`)];
    }
    const n = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).filter((r) => noPeriodo(r.data)).length;
    return n >= pr.quantidade ? [] : [alerta(p, periodo, [], `${periodo}: ${n} ${nome} (mínimo ${pr.quantidade})`)];
  });
};
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/dominio/motor/frequencia.test.ts && npx tsc --noEmit -p tsconfig.app.json`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/dominio/motor/modelos/frequencia.ts tests/dominio/motor/frequencia.test.ts
git commit -m "feat(motor): modelos de frequência (condição livre, frequência mínima)"
```

---

### Task 5: `validar`, simulação e comparação de alertas

**Files:**
- Create: `src/dominio/motor/validar.ts`
- Test: `tests/dominio/motor/validar.test.ts`

**Interfaces:**
- Consumes: os 10 validadores das Tasks 2–4; tipos da Task 1; `Registro`, `Status`, `DataISO` de `src/dominio/tipos.ts`.
- Produces:
  - `validar(ctx: ContextoAno): Alerta[]` — premissas ativas em ordem de `ordem`; modelo desconhecido é ignorado.
  - `NOVO_ID = '__novo__'`
  - `interface Mudanca { id: string | null; tipo_id: string; data: DataISO; hora: string | null; status: Status | null }`
  - `simularMudanca(registros: Registro[], m: Mudanca): Registro[]` — com `id` existente substitui tipo/data/hora/status; sem `id` (ou id ausente) acrescenta um registro com `id = NOVO_ID`.
  - `interface Comparacao { novos: Alerta[]; resolvidos: Alerta[]; continuam: Alerta[] }`
  - `compararAlertas(antes: Alerta[], depois: Alerta[], registroId: string): Comparacao` — por `chave`: `novos` = em `depois` e não em `antes`; `resolvidos` = em `antes` e não em `depois`; `continuam` = em ambos **e** que citam `registroId`.
  - `alertasDaMudanca(base: Omit<ContextoAno, 'ano'>, m: Mudanca, anos: number[]): Comparacao` — para cada ano, compara `validar` do estado atual com o simulado e junta os resultados.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, test } from 'vitest';
import { NOVO_ID, alertasDaMudanca, compararAlertas, simularMudanca, validar } from '../../../src/dominio/motor/validar';
import type { Alerta } from '../../../src/dominio/motor/tipos';
import { T, ctx, premissa, reg, tipos } from './fixtures';

const intervaloInstrutiva = premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 }, 'obrigatoria', 'p-int');
const domingo = premissa('dia_semana', T.instrutiva, { dias: [0] }, 'obrigatoria', 'p-dom');

describe('validar', () => {
  test('roda só premissas ativas e ignora modelo desconhecido', () => {
    const inativa = { ...domingo, id: 'p-ina', ativa: false };
    const estranha = { ...domingo, id: 'p-x', modelo: 'nao_existe' as never };
    const x = ctx([reg(T.instrutiva, '2027-03-06')], [domingo, inativa, estranha]);
    expect(validar(x).map((a) => a.premissaId)).toEqual(['p-dom']);
  });
  test('ordena por ordem da premissa', () => {
    const a = { ...domingo, ordem: 2 }; const b = { ...intervaloInstrutiva, ordem: 1 };
    const x = ctx([reg(T.instrutiva, '2027-03-07'), reg(T.instrutiva, '2027-04-24')], [a, b]);
    expect(validar(x).map((y) => y.premissaId)).toEqual(['p-int', 'p-dom']);
  });
});

describe('simularMudanca', () => {
  test('substitui pelo id e acrescenta novo', () => {
    const r = reg(T.instrutiva, '2027-03-07');
    const m = { id: r.id, tipo_id: T.instrutiva, data: '2027-03-14', hora: null, status: 'confirmado' as const };
    expect(simularMudanca([r], m)[0]).toMatchObject({ id: r.id, data: '2027-03-14' });
    const novos = simularMudanca([r], { ...m, id: null });
    expect(novos).toHaveLength(2);
    expect(novos[1]).toMatchObject({ id: NOVO_ID, data: '2027-03-14', tipo_id: T.instrutiva });
  });
});

describe('compararAlertas', () => {
  const al = (chave: string, ids: string[] = []): Alerta =>
    ({ chave, forca: 'obrigatoria', premissaId: 'p', registrosIds: ids, mensagem: chave });
  test('separa novos, resolvidos e os que continuam citando o registro', () => {
    const c = compararAlertas([al('a'), al('b', ['r1']), al('c')], [al('b', ['r1']), al('c'), al('d')], 'r1');
    expect(c.novos.map((x) => x.chave)).toEqual(['d']);
    expect(c.resolvidos.map((x) => x.chave)).toEqual(['a']);
    expect(c.continuam.map((x) => x.chave)).toEqual(['b']);
  });
});

describe('alertasDaMudanca (§6.4)', () => {
  test('nova Instrutiva a 49 dias da anterior gera alerta obrigatório', () => {
    const base = { premissas: [intervaloInstrutiva, domingo], tipos, registros: [reg(T.instrutiva, '2027-03-07')] };
    const c = alertasDaMudanca(base, { id: null, tipo_id: T.instrutiva, data: '2027-04-25', hora: null, status: 'confirmado' }, [2027]);
    expect(c.novos).toHaveLength(1);
    expect(c.novos[0].forca).toBe('obrigatoria');
    expect(c.novos[0].registrosIds).toContain(NOVO_ID);
  });
  test('mover para 70 dias resolve', () => {
    const a = reg(T.instrutiva, '2027-03-07'); const b = reg(T.instrutiva, '2027-04-25');
    const base = { premissas: [intervaloInstrutiva], tipos, registros: [a, b] };
    const c = alertasDaMudanca(base, { id: b.id, tipo_id: T.instrutiva, data: '2027-05-16', hora: null, status: 'confirmado' }, [2027]);
    expect(c.novos).toEqual([]);
    expect(c.resolvidos).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/dominio/motor/validar.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/dominio/motor/validar.ts`**

```ts
import type { DataISO, Registro, Status } from '../tipos';
import { dataFixaAnual, diaSemana, proximidadeAlvo, recorrenciaMensal } from './modelos/calendario';
import { condicaoLivre, frequenciaMinima } from './modelos/frequencia';
import { excecaoLimitada, intervalo, janelaPrimeira, ordemPrimeiras } from './modelos/sequencia';
import type { Alerta, ContextoAno, Modelo, Validador } from './tipos';

const VALIDADORES: Record<Modelo, Validador> = {
  recorrencia_mensal: recorrenciaMensal, data_fixa_anual: dataFixaAnual, dia_semana: diaSemana,
  proximidade_alvo: proximidadeAlvo, intervalo, janela_primeira: janelaPrimeira,
  ordem_primeiras: ordemPrimeiras, excecao_limitada: excecaoLimitada,
  condicao_livre: condicaoLivre, frequencia_minima: frequenciaMinima,
};

export function validar(ctx: ContextoAno): Alerta[] {
  return ctx.premissas
    .filter((p) => p.ativa && VALIDADORES[p.modelo])
    .sort((a, b) => a.ordem - b.ordem)
    .flatMap((p) => VALIDADORES[p.modelo](p, ctx));
}

export const NOVO_ID = '__novo__';
export interface Mudanca { id: string | null; tipo_id: string; data: DataISO; hora: string | null; status: Status | null }

export function simularMudanca(registros: Registro[], m: Mudanca): Registro[] {
  const campos = { tipo_id: m.tipo_id, data: m.data, hora: m.hora, status: m.status };
  if (m.id && registros.some((r) => r.id === m.id)) {
    return registros.map((r) => (r.id === m.id ? { ...r, ...campos } : r));
  }
  return [...registros, {
    id: NOVO_ID, ...campos, titulo: '', descricao: null, origem: 'manual', chave_geracao: null, atualizado_em: '',
  }];
}

export interface Comparacao { novos: Alerta[]; resolvidos: Alerta[]; continuam: Alerta[] }

export function compararAlertas(antes: Alerta[], depois: Alerta[], registroId: string): Comparacao {
  const chavesAntes = new Set(antes.map((a) => a.chave));
  const chavesDepois = new Set(depois.map((a) => a.chave));
  return {
    novos: depois.filter((a) => !chavesAntes.has(a.chave)),
    resolvidos: antes.filter((a) => !chavesDepois.has(a.chave)),
    continuam: depois.filter((a) => chavesAntes.has(a.chave) && a.registrosIds.includes(registroId)),
  };
}

export function alertasDaMudanca(base: Omit<ContextoAno, 'ano'>, m: Mudanca, anos: number[]): Comparacao {
  const simulados = simularMudanca(base.registros, m);
  const idAlvo = m.id && base.registros.some((r) => r.id === m.id) ? m.id : NOVO_ID;
  const partes = [...new Set(anos)].map((ano) => compararAlertas(
    validar({ ...base, ano }), validar({ ...base, ano, registros: simulados }), idAlvo));
  return {
    novos: partes.flatMap((x) => x.novos),
    resolvidos: partes.flatMap((x) => x.resolvidos),
    continuam: partes.flatMap((x) => x.continuam),
  };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npx tsc --noEmit -p tsconfig.app.json`
Expected: todos os testes passam.

- [ ] **Step 5: Commit**

```bash
git add src/dominio/motor/validar.ts tests/dominio/motor/validar.test.ts
git commit -m "feat(motor): validar, simulação de mudança e comparação de alertas"
```

---

### Task 6: Tabela de premissas, premissas iniciais, dados e componentes compartilhados

**Files:**
- Create: `supabase/migrations/20261219000005_premissas.sql`
- Create: `src/dados/premissas.ts`, `src/app/useContextoAnos.ts`, `src/app/componentes/ListaAlertas.tsx`
- Modify: `src/app/estilo.css` (acrescentar no fim)
- Test: `tests/integracao/premissas.test.ts`

**Interfaces:**
- Consumes: `Premissa` (Task 1); `validar` (Task 5, só no teste de integração); `listarTipos` de `src/dados/cadastros.ts`; `listarRegistros` de `src/dados/registros.ts`; `admin`, `cadastrar`, `limpar` de `tests/integracao/ambiente.ts`.
- Produces:
  - `listarPremissas(): Promise<Premissa[]>` (ordenadas por `ordem`), `definirAtiva(id: string, ativa: boolean): Promise<void>`.
  - `useContextoAnos(anos: number[]): { premissas: Premissa[]; tipos: TipoRegistro[]; registros: Registro[]; carregando: boolean; erro: string; recarregar: () => Promise<void> }` — carrega registros de `${min(anos)−1}-01-01` a `${max(anos)+1}-12-31`.
  - `<ListaAlertas alertas={Alerta[]} riscado?={boolean} />` — um item por alerta: ícone 🔴 (`obrigatoria`) ou 🟡 (`preferencia`) — ou ✅ quando `riscado` —, mensagem, correção sugerida em texto menor; registros do alerta (exceto `__novo__`) viram links `Abrir` para `/registrar/:id`.

- [ ] **Step 1: Criar a migração `supabase/migrations/20261219000005_premissas.sql`**

```sql
create type forca_premissa as enum ('obrigatoria', 'preferencia');

create table premissas (
  id uuid primary key default gen_random_uuid(),
  modelo text not null check (modelo in ('recorrencia_mensal', 'data_fixa_anual', 'intervalo', 'dia_semana',
    'condicao_livre', 'frequencia_minima', 'janela_primeira', 'ordem_primeiras', 'proximidade_alvo', 'excecao_limitada')),
  tipo_alvo_id uuid references tipos_registro(id) on delete cascade,
  parametros jsonb not null default '{}'::jsonb,
  forca forca_premissa not null,
  ativa boolean not null default true,
  descricao text not null check (length(trim(descricao)) > 0),
  ordem int not null default 0
);

alter table registros add constraint registros_premissa_fk
  foreign key (premissa_id) references premissas(id) on delete set null;

alter table premissas enable row level security;
create policy premissas_editor on premissas for all to authenticated using (sou_editor()) with check (sou_editor());
grant select, insert, update, delete on premissas to authenticated;
grant all on premissas to service_role;
revoke all on premissas from anon;

-- Premissas iniciais (spec §6.5). Força e parâmetros são ajustáveis depois.
with t as (
  select
    (select id from tipos_registro where nome = 'Sessão de Escala') escala,
    (select id from tipos_registro where nome = 'Transmissão da Assistência') transmissao,
    (select id from tipos_registro where nome = 'Sessão de Escala Anual') anual,
    (select id from tipos_registro where nome = 'Sessão de Casal') casal,
    (select id from tipos_registro where nome = 'Sessão Instrutiva') instrutiva,
    (select id from tipos_registro where nome = 'Sessão de Caráter Instrutivo') ci,
    (select id from tipos_registro where nome = 'Sessão da Direção') direcao,
    (select id from tipos_registro where nome = 'Sessão do Quadrimestre') quad,
    (select id from tipos_registro where nome = 'Sessão Extra (irmandade)') extra
)
insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select v.ordem, v.modelo, v.tipo_alvo_id, v.parametros, v.forca::forca_premissa, v.descricao
from t, lateral (values
  (10, 'recorrencia_mensal', t.escala,
    jsonb_build_object('diaSemana', 6, 'ocorrencias', jsonb_build_array(1, 3), 'tiposAceitos', jsonb_build_array(t.transmissao)),
    'obrigatoria', 'Escala: 1º e 3º sábado de cada mês.'),
  (20, 'proximidade_alvo', t.transmissao,
    jsonb_build_object('tipoOrigemId', t.escala, 'dia', 22, 'tolerancia', 3, 'meses', jsonb_build_array(1, 3, 5, 7, 9, 11)),
    'obrigatoria', 'Transmissão da Assistência: nos meses ímpares, a Escala a até 3 dias do dia 22 vira Transmissão; sem Escala na janela, cria-se uma Transmissão extra.'),
  (30, 'data_fixa_anual', t.anual,
    jsonb_build_object('datas', jsonb_build_array(
      jsonb_build_object('dia', 6, 'mes', 1, 'nome', 'Escala Anual de 06/01'),
      jsonb_build_object('dia', 10, 'mes', 2, 'nome', 'Escala Anual de 10/02'),
      jsonb_build_object('dia', 27, 'mes', 3, 'nome', 'Escala Anual de 27/03'),
      jsonb_build_object('dia', 23, 'mes', 6, 'nome', 'Escala Anual de 23/06'),
      jsonb_build_object('dia', 22, 'mes', 7, 'nome', 'Escala Anual de 22/07'),
      jsonb_build_object('dia', 10, 'mes', 9, 'nome', 'Escala Anual de 10/09'),
      jsonb_build_object('dia', 1, 'mes', 11, 'nome', 'Escala Anual de 01/11'),
      jsonb_build_object('dia', 24, 'mes', 12, 'nome', 'Escala Anual de 24/12'))),
    'obrigatoria', 'Escalas Anuais: 06/01, 10/02, 27/03, 23/06, 22/07, 10/09, 01/11 e 24/12.'),
  (40, 'recorrencia_mensal', t.casal,
    jsonb_build_object('diaSemana', 6, 'ocorrencias', jsonb_build_array(5), 'apenasReservar', true),
    'obrigatoria', 'Casal: todos os 5º sábados ficam reservados (pendentes) na geração do ano.'),
  (41, 'dia_semana', t.casal, jsonb_build_object('dias', jsonb_build_array(6), 'ocorrencias', jsonb_build_array(5)),
    'obrigatoria', 'Casal: sempre num 5º sábado.'),
  (42, 'frequencia_minima', t.casal, jsonb_build_object('quantidade', 1, 'periodo', 'semestre'),
    'obrigatoria', 'Casal: 1 por semestre.'),
  (50, 'frequencia_minima', t.extra,
    jsonb_build_object('quantidade', 1, 'periodo', 'bimestre',
      'excetoSe', jsonb_build_object('tipoId', t.transmissao, 'naoNoSabado', jsonb_build_array(1, 3))),
    'preferencia', 'Extra irmandade: 1 a cada 2 meses, exceto quando houver Transmissão extra no período.'),
  (51, 'dia_semana', t.extra, jsonb_build_object('dias', jsonb_build_array(4)),
    'preferencia', 'Extra irmandade: numa quinta-feira.'),
  (60, 'frequencia_minima', t.ci, jsonb_build_object('quantidade', 1, 'periodo', 'ano'),
    'obrigatoria', 'Caráter Instrutivo: pelo menos 1 por ano.'),
  (61, 'janela_primeira', t.ci, jsonb_build_object('de', '01-01', 'ate', '06-30'),
    'preferencia', 'Caráter Instrutivo: de preferência no 1º semestre.'),
  (62, 'dia_semana', t.ci, jsonb_build_object('dias', jsonb_build_array(5, 6)),
    'preferencia', 'Caráter Instrutivo: numa sexta ou sábado.'),
  (63, 'condicao_livre', t.ci, jsonb_build_object('exige', 'fim_de_semana'),
    'preferencia', 'Caráter Instrutivo: num fim de semana livre.'),
  (70, 'janela_primeira', t.instrutiva, jsonb_build_object('de', '02-20', 'ate', '03-10'),
    'preferencia', 'Instrutiva: a primeira do ano entre o fim de fevereiro e o começo de março.'),
  (71, 'ordem_primeiras', null,
    jsonb_build_object('sequencia', jsonb_build_array(t.ci, t.instrutiva), 'intervaloMin', 14, 'intervaloMax', 31),
    'preferencia', 'Instrutiva: a primeira do ano de 2 semanas a 1 mês depois do Caráter Instrutivo.'),
  (80, 'intervalo', t.instrutiva, jsonb_build_object('minimo', 60, 'maximo', 80),
    'obrigatoria', 'Instrutiva: de 60 a 80 dias entre uma e outra.'),
  (81, 'intervalo', t.instrutiva, jsonb_build_object('minimo', 60, 'maximo', 75),
    'preferencia', 'Instrutiva: intervalo ideal de 60 a 75 dias.'),
  (90, 'dia_semana', t.instrutiva, jsonb_build_object('dias', jsonb_build_array(0)),
    'obrigatoria', 'Instrutiva: sempre num domingo.'),
  (91, 'condicao_livre', t.instrutiva, jsonb_build_object('exige', 'dia_anterior'),
    'preferencia', 'Instrutiva: com o sábado anterior livre.'),
  (92, 'excecao_limitada', t.instrutiva,
    jsonb_build_object('tiposSituacao', jsonb_build_array(t.escala), 'maximoPorAno', 1),
    'preferencia', 'Instrutiva: logo depois de uma Escala, no máximo 1 vez por ano.'),
  (100, 'janela_primeira', t.direcao, jsonb_build_object('de', '01-01', 'ate', '02-28'),
    'obrigatoria', 'Direção: a primeira do ano entre janeiro e fevereiro.'),
  (101, 'janela_primeira', t.direcao, jsonb_build_object('de', '02-01', 'ate', '02-15'),
    'preferencia', 'Direção: a primeira de preferência no começo de fevereiro.'),
  (102, 'intervalo', t.direcao, jsonb_build_object('minimo', 75, 'maximo', 105),
    'preferencia', 'Direção: a cada cerca de 3 meses.'),
  (103, 'dia_semana', t.direcao, jsonb_build_object('dias', jsonb_build_array(6)),
    'preferencia', 'Direção: num sábado.'),
  (104, 'condicao_livre', t.direcao, jsonb_build_object('exige', 'proprio_dia'),
    'preferencia', 'Direção: num sábado livre.'),
  (110, 'dia_semana', t.quad, jsonb_build_object('dias', jsonb_build_array(4)),
    'obrigatoria', 'Quadrimestre: numa quinta-feira.'),
  (111, 'janela_primeira', t.quad, jsonb_build_object('de', '01-01', 'ate', '02-15'),
    'preferencia', 'Quadrimestre: o primeiro em janeiro ou no começo de fevereiro.'),
  (112, 'intervalo', t.quad, jsonb_build_object('minimo', 45, 'maximo', 75),
    'preferencia', 'Quadrimestre: cerca de 1 a cada 2 meses.'),
  (120, 'ordem_primeiras', null,
    jsonb_build_object('sequencia', jsonb_build_array(t.quad, t.direcao, t.ci)),
    'obrigatoria', 'Ordem das primeiras do ano: Quadrimestre → Direção → Caráter Instrutivo.'),
  (130, 'frequencia_minima', null,
    jsonb_build_object('quantidade', 1, 'periodo', 'mes', 'alvo', 'fim_de_semana_livre'),
    'obrigatoria', 'Fim de semana livre: pelo menos 1 sábado e domingo livres por mês.')
) as v(ordem, modelo, tipo_alvo_id, parametros, forca, descricao);
```

- [ ] **Step 2: Escrever o teste de integração `tests/integracao/premissas.test.ts`**

```ts
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validar } from '../../src/dominio/motor/validar';
import type { Premissa } from '../../src/dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';
import { cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, total: SupabaseClient;
beforeAll(async () => { [editor, total] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente); });
afterAll(limpar);

describe('premissas', () => {
  test('Edição lê as 29 premissas iniciais; Visualização não lê nem escreve', async () => {
    const { data, error } = await editor.from('premissas').select('*');
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThanOrEqual(29);
    const v = await total.from('premissas').select('*');
    expect(v.data).toEqual([]);
    const ins = await total.from('premissas').insert({ modelo: 'intervalo', forca: 'preferencia', descricao: 'x' });
    expect(ins.error).not.toBeNull();
  });

  test('premissas cadastradas: Instrutiva a 49 dias da anterior gera alerta obrigatório', async () => {
    const premissas = (await editor.from('premissas').select('*')).data as Premissa[];
    const tipos = (await editor.from('tipos_registro').select('*')).data as TipoRegistro[];
    const instrutiva = tipos.find((t) => t.nome === 'Sessão Instrutiva')!.id;
    const r = (id: string, data: string): Registro => ({ id, tipo_id: instrutiva, data, hora: null, titulo: 'x',
      descricao: null, status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: '' });
    const alertas = validar({ ano: 2027, premissas, tipos, registros: [r('a', '2027-03-07'), r('b', '2027-04-25')] });
    const doPar = alertas.filter((a) => a.registrosIds.includes('a') && a.registrosIds.includes('b'));
    expect(doPar.some((a) => a.forca === 'obrigatoria' && a.mensagem.includes('49 dias'))).toBe(true);
  });
});
```

- [ ] **Step 3: Aplicar a migração no projeto dev e rodar**

Run:
```bash
supabase db push --remote --yes
npm run test:integracao
```
Expected: migração `20261219000005_premissas.sql` aplicada (a CLI já está ligada ao projeto **dev** `quosleasvyebjqafxrja`; confira a linha `Target:` antes); todos os testes de integração passam (15).

- [ ] **Step 4: Criar `src/dados/premissas.ts`**

```ts
import type { Premissa } from '../dominio/motor/tipos';
import { supabase } from './supabase';

export async function listarPremissas(): Promise<Premissa[]> {
  const { data, error } = await supabase.from('premissas').select('*').order('ordem');
  if (error) throw error;
  return data as Premissa[];
}

export async function definirAtiva(id: string, ativa: boolean): Promise<void> {
  const { error } = await supabase.from('premissas').update({ ativa }).eq('id', id);
  if (error) throw error;
}
```

- [ ] **Step 5: Criar `src/app/useContextoAnos.ts`**

```ts
import { useCallback, useEffect, useState } from 'react';
import { listarTipos } from '../dados/cadastros';
import { listarPremissas } from '../dados/premissas';
import { listarRegistros } from '../dados/registros';
import type { Premissa } from '../dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../dominio/tipos';

/** Premissas, tipos e registros para validar os anos pedidos (com 1 ano de margem de cada lado). */
export function useContextoAnos(anos: number[]) {
  const [premissas, setPremissas] = useState<Premissa[]>([]);
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const validos = anos.filter((a) => Number.isFinite(a));
  const de = validos.length ? `${Math.min(...validos) - 1}-01-01` : '';
  const ate = validos.length ? `${Math.max(...validos) + 1}-12-31` : '';

  const recarregar = useCallback(async () => {
    if (!de) return;
    setCarregando(true); setErro('');
    try {
      const [p, t, r] = await Promise.all([listarPremissas(), listarTipos(), listarRegistros(de, ate)]);
      setPremissas(p); setTipos(t); setRegistros(r);
    } catch {
      setErro('Não foi possível carregar as premissas.');
    } finally {
      setCarregando(false);
    }
  }, [de, ate]);

  useEffect(() => { recarregar(); }, [recarregar]);
  return { premissas, tipos, registros, carregando, erro, recarregar };
}
```

- [ ] **Step 6: Criar `src/app/componentes/ListaAlertas.tsx`**

```tsx
import { Link } from 'react-router-dom';
import type { Alerta } from '../../dominio/motor/tipos';
import { NOVO_ID } from '../../dominio/motor/validar';

export default function ListaAlertas({ alertas, riscado = false }: { alertas: Alerta[]; riscado?: boolean }) {
  return (
    <ul className="alertas">
      {alertas.map((a) => (
        <li key={a.chave} className={`alerta ${a.forca}${riscado ? ' resolvido' : ''}`}>
          <span aria-hidden>{riscado ? '✅' : a.forca === 'obrigatoria' ? '🔴' : '🟡'}</span>{' '}
          <span className="mensagem">{a.mensagem}</span>
          {!riscado && a.correcaoSugerida && <small className="correcao">{a.correcaoSugerida}</small>}
          {!riscado && a.registrosIds.filter((id) => id !== NOVO_ID).map((id) => (
            <Link key={id} className="abrir" to={`/registrar/${id}`}>Abrir</Link>
          ))}
        </li>
      ))}
    </ul>
  );
}
```

- [ ] **Step 7: Acrescentar ao fim de `src/app/estilo.css`**

```css
.alertas { list-style: none; padding: 0; margin: .5rem 0; display: grid; gap: .35rem; }
.alerta { padding: .45rem .6rem; border-radius: 8px; background: #fff; border-left: 4px solid; font-size: .9rem; }
.alerta.obrigatoria { border-color: #dc2626; } .alerta.preferencia { border-color: #f59e0b; }
.alerta.resolvido { border-color: #16a34a; } .alerta.resolvido .mensagem { text-decoration: line-through; color: #6b7280; }
.alerta .correcao { display: block; color: #4b5563; margin-top: .15rem; }
.alerta .abrir { margin-left: .5rem; font-size: .8rem; }
.painel-alertas { background: #f3f4f6; border-radius: 10px; padding: .6rem .8rem; margin: .8rem 0; }
.painel-alertas h2 { font-size: 1rem; margin: 0 0 .3rem; }
.premissa { display: flex; gap: .6rem; align-items: flex-start; padding: .45rem 0; border-bottom: 1px solid #e5e7eb; }
.premissa.inativa { opacity: .5; }
.forca { font-size: .7rem; padding: 0 .4rem; border-radius: 999px; white-space: nowrap; }
.forca.obrigatoria { background: #fee2e2; color: #991b1b; } .forca.preferencia { background: #fef3c7; color: #92400e; }
```

- [ ] **Step 8: Conferir tipos, testes e commit**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test`
Expected: sem erros.

```bash
git add supabase/migrations/20261219000005_premissas.sql src/dados/premissas.ts src/app/useContextoAnos.ts src/app/componentes/ListaAlertas.tsx src/app/estilo.css tests/integracao/premissas.test.ts
git commit -m "feat(premissas): tabela, RLS, premissas iniciais e dados para os alertas"
```

---

### Task 7: Painel de alertas ao vivo no formulário de registro

**Files:**
- Create: `src/app/componentes/PainelAlertas.tsx`
- Modify: `src/app/paginas/Registrar.tsx`

**Interfaces:**
- Consumes: `useContextoAnos` e `ListaAlertas` (Task 6); `alertasDaMudanca`, `Comparacao`, `Mudanca` (Task 5); `deISO` de `datas.ts`.
- Produces: `<PainelAlertas comparacao={Comparacao | null} carregando={boolean} erro={string} />`.

Comportamento:
- O formulário guarda a data **original** do registro (ao editar) para validar também o ano antigo quando a data muda de ano.
- Enquanto `tipo_id` estiver vazio ou a data inválida, não calcula (comparação `null`).
- `anos` = ano da data atual e, se houver, ano da data original.
- Calcula com `useMemo(() => alertasDaMudanca({ premissas, tipos, registros }, { id: id ?? null, tipo_id, data, hora, status }, anos), [...])`.
- O painel fica logo acima do botão Salvar e nunca o desabilita.
- Textos: título `Alertas das premissas`; carregando `Verificando premissas…`; sem nada para mostrar `Nenhum alerta novo.`; seções `Novos` (lista), `Resolvidos com esta mudança` (lista `riscado`), `Ainda valem para este registro` (lista).

- [ ] **Step 1: Criar `src/app/componentes/PainelAlertas.tsx`**

```tsx
import type { Comparacao } from '../../dominio/motor/validar';
import ListaAlertas from './ListaAlertas';

export default function PainelAlertas({ comparacao, carregando, erro }:
  { comparacao: Comparacao | null; carregando: boolean; erro: string }) {
  if (!comparacao && !carregando && !erro) return null;
  const vazio = comparacao && !comparacao.novos.length && !comparacao.resolvidos.length && !comparacao.continuam.length;
  return (
    <section className="painel-alertas" aria-live="polite">
      <h2>Alertas das premissas</h2>
      {erro && <p className="erro">{erro}</p>}
      {carregando && <p>Verificando premissas…</p>}
      {!carregando && vazio && <p>Nenhum alerta novo.</p>}
      {!carregando && comparacao && comparacao.novos.length > 0 && (<><h3>Novos</h3><ListaAlertas alertas={comparacao.novos} /></>)}
      {!carregando && comparacao && comparacao.resolvidos.length > 0 && (<><h3>Resolvidos com esta mudança</h3><ListaAlertas alertas={comparacao.resolvidos} riscado /></>)}
      {!carregando && comparacao && comparacao.continuam.length > 0 && (<><h3>Ainda valem para este registro</h3><ListaAlertas alertas={comparacao.continuam} /></>)}
    </section>
  );
}
```

- [ ] **Step 2: Integrar em `src/app/paginas/Registrar.tsx`**

Acrescente os imports:

```tsx
import { useMemo } from 'react';
import PainelAlertas from '../componentes/PainelAlertas';
import { useContextoAnos } from '../useContextoAnos';
import { alertasDaMudanca } from '../../dominio/motor/validar';
import { deISO } from '../../dominio/datas';
```

(junte `useMemo` ao import existente de `react` em vez de duplicar a linha.)

Dentro de `Formulario`, junto aos outros estados:

```tsx
const [dataOriginal, setDataOriginal] = useState<string | null>(null);
```

No `buscarRegistro(id).then((r) => { ... })`, acrescente `setDataOriginal(r.data);`.

Depois de `const mudar = ...`:

```tsx
const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(d.data);
const anos = useMemo(() => {
  if (!dataValida) return [];
  const a = [deISO(d.data).ano];
  if (dataOriginal) a.push(deISO(dataOriginal).ano);
  return [...new Set(a)];
}, [d.data, dataOriginal, dataValida]);
const contexto = useContextoAnos(anos);
const comparacao = useMemo(() => {
  if (!d.tipo_id || !dataValida || contexto.carregando || contexto.erro) return null;
  return alertasDaMudanca(
    { premissas: contexto.premissas, tipos: contexto.tipos, registros: contexto.registros },
    { id: id ?? null, tipo_id: d.tipo_id, data: d.data, hora: d.hora, status: tipo?.categoria === 'informacao' ? null : (d.status ?? 'confirmado') },
    anos,
  );
}, [d.tipo_id, d.data, d.hora, d.status, tipo, id, anos, dataValida,
  contexto.carregando, contexto.erro, contexto.premissas, contexto.tipos, contexto.registros]);
```

No JSX, logo antes de `<button disabled={salvando}>`:

```tsx
{d.tipo_id && <PainelAlertas comparacao={comparacao} carregando={contexto.carregando} erro={contexto.erro} />}
```

- [ ] **Step 3: Conferir**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test && npm run build`
(Para o build: `VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build`.)
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add src/app/componentes/PainelAlertas.tsx src/app/paginas/Registrar.tsx
git commit -m "feat(registrar): painel de alertas das premissas ao criar ou editar"
```

---

### Task 8: Aba Premissas (alertas do ano e ativar/desativar)

**Files:**
- Create: `src/app/paginas/Premissas.tsx`
- Modify: `src/app/App.tsx` (rota), `src/app/componentes/Navegacao.tsx` (aba)

**Interfaces:**
- Consumes: `useContextoAnos`, `ListaAlertas` (Task 6); `definirAtiva` (Task 6); `validar` (Task 5); `hojeBrasil`, `deISO` de `datas.ts`; `useSessao`.
- Produces: rota `/premissas` (só Edição) e aba `Premissas` entre `Registrar` e `Mais`.

Comportamento:
- Título `Premissas`. Seletor de ano: botões `◀` e `▶` em volta de `Ano {ano}`; começa no ano de hoje.
- Seção `Alertas de {ano}`: resumo `{n} obrigatórios · {m} preferências` (ou `Nenhum alerta em {ano}.`), depois os alertas agrupados por premissa, na ordem das premissas: subtítulo = descrição da premissa, conteúdo = `<ListaAlertas>`.
- Seção `Premissas cadastradas`: uma linha por premissa (classe `premissa`, mais `inativa` quando desligada) com checkbox `Ativa` (aria-label = descrição), selo de força (`Obrigatória` / `Preferência`, classe `forca obrigatoria|preferencia`) e a descrição. Mudar o checkbox chama `definirAtiva` e `recarregar`; em erro mostra `Não foi possível salvar. Tente de novo.`
- Nota no fim: `Criar e editar premissas chega numa próxima versão.`

- [ ] **Step 1: Criar `src/app/paginas/Premissas.tsx`**

```tsx
import { useMemo, useState } from 'react';
import { definirAtiva } from '../../dados/premissas';
import { deISO, hojeBrasil } from '../../dominio/datas';
import { validar } from '../../dominio/motor/validar';
import ListaAlertas from '../componentes/ListaAlertas';
import { useContextoAnos } from '../useContextoAnos';

export default function Premissas() {
  const [ano, setAno] = useState(() => deISO(hojeBrasil()).ano);
  const anos = useMemo(() => [ano], [ano]);
  const { premissas, tipos, registros, carregando, erro, recarregar } = useContextoAnos(anos);
  const [erroSalvar, setErroSalvar] = useState('');

  const alertas = useMemo(() => validar({ ano, premissas, tipos, registros }), [ano, premissas, tipos, registros]);
  const obrig = alertas.filter((a) => a.forca === 'obrigatoria').length;
  const grupos = premissas
    .map((p) => ({ p, lista: alertas.filter((a) => a.premissaId === p.id) }))
    .filter((g) => g.lista.length > 0);

  async function alternar(id: string, ativa: boolean) {
    setErroSalvar('');
    try { await definirAtiva(id, ativa); await recarregar(); } catch { setErroSalvar('Não foi possível salvar. Tente de novo.'); }
  }

  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Premissas</h1>
      <p>
        <button className="secundario" onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior">◀</button>
        {' '}<strong>Ano {ano}</strong>{' '}
        <button className="secundario" onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano">▶</button>
      </p>
      {erro && <p className="erro">{erro}</p>}
      {carregando ? <p className="carregando">Carregando…</p> : (
        <>
          <h2 style={{ fontSize: '1.1rem' }}>Alertas de {ano}</h2>
          {alertas.length === 0
            ? <p>Nenhum alerta em {ano}.</p>
            : <p>{obrig} obrigatórios · {alertas.length - obrig} preferências</p>}
          {grupos.map(({ p, lista }) => (
            <div key={p.id}>
              <h3 style={{ fontSize: '.95rem', marginBottom: 0 }}>{p.descricao}</h3>
              <ListaAlertas alertas={lista} />
            </div>
          ))}
          <h2 style={{ fontSize: '1.1rem' }}>Premissas cadastradas</h2>
          {erroSalvar && <p className="erro">{erroSalvar}</p>}
          {premissas.map((p) => (
            <div key={p.id} className={`premissa${p.ativa ? '' : ' inativa'}`}>
              <input type="checkbox" checked={p.ativa} aria-label={p.descricao}
                onChange={(e) => alternar(p.id, e.target.checked)} />
              <span className={`forca ${p.forca}`}>{p.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'}</span>
              <span>{p.descricao}</span>
            </div>
          ))}
          <p style={{ color: '#6b7280' }}>Criar e editar premissas chega numa próxima versão.</p>
        </>
      )}
    </section>
  );
}
```

- [ ] **Step 2: Rota em `src/app/App.tsx`**

Import `import Premissas from './paginas/Premissas';` e, depois da rota `/registrar/:id`:

```tsx
<Route path="/premissas" element={ed(<Premissas />)} />
```

- [ ] **Step 3: Aba em `src/app/componentes/Navegacao.tsx`**

Na lista de abas do editor, entre Registrar e Mais:

```tsx
{ para: '/premissas', rotulo: 'Premissas' },
```

- [ ] **Step 4: Conferir**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test && VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add src/app/paginas/Premissas.tsx src/app/App.tsx src/app/componentes/Navegacao.tsx
git commit -m "feat(premissas): aba com alertas do ano e ativar/desativar premissas"
```

---

### Task 9: E2E — registro com alerta

**Files:**
- Create: `tests/e2e/alertas.spec.ts`

**Interfaces:**
- Consumes: o fluxo de cadastro por convite já usado em `tests/e2e/convite.spec.ts` (leia esse arquivo e reaproveite a mesma forma de criar convite com o cliente admin, cadastrar pelo formulário e limpar no fim). Rótulos da tela: `Tipo`, `Data`, `Título`, painel `Alertas das premissas`.

Cenário:
1. Pelo cliente admin (service role), crie um convite de nível 1 (Edição) e um registro `Sessão Instrutiva` em `2027-03-07` com título `${RODADA} instrutiva base`.
2. Abra `#/convite/<token>`, cadastre-se e espere a aba `Calendário` (timeout 20 s, como no teste existente).
3. Vá para `#/registrar/novo?data=2027-04-25`, escolha o tipo `Sessão Instrutiva`, preencha o título.
4. Espere ver no painel o texto `estão a 49 dias (esperado 60–80)` e um item com a classe `alerta obrigatoria`.
5. **Não** salve. Limpe: apague o registro base e o usuário criado (mesmo padrão de limpeza do `convite.spec.ts`).

- [ ] **Step 1: Escrever `tests/e2e/alertas.spec.ts` seguindo o cenário**
- [ ] **Step 2: Rodar**

Run: `npm run test:e2e`
Expected: os 2 testes e2e passam.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/alertas.spec.ts
git commit -m "test(e2e): registro com alerta de premissa"
```

---

## Depois das tasks (coordenador)

- `npm test`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:integracao`, `npm run test:e2e`.
- Aplicar a migração 5 na produção (`supabase link` no ref de produção, `db push --remote --yes`, religar ao dev).
- `git push` (deploy automático) e conferir o site.
