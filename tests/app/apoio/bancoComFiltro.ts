/**
 * Cliente falso que APLICA filtros e gravações em algumas tabelas, para os testes de premissas: o `supabaseFalso`
 * devolve sempre a tabela inteira e ignora update/delete, e aqui interessa justamente o que foi gravado, com que
 * filtro (a versão), e a recusa quando a versão mudou.
 *
 * Nas tabelas de `COM_FILTRO`: `eq`, `in`, `like` e `not(coluna, 'is', null)` filtram; `update`, `delete`, `insert` e `upsert` mudam `banco.tabelas`
 * e avançam `atualizado_em` (como o gatilho do banco). Os outros métodos (order, range, gte, or, like…) são
 * aceitos e ignorados. As demais tabelas vão para o `supabaseFalso`.
 */
import { banco, supabaseFalso } from './supabaseFalso';

type Linha = Record<string, unknown>;
export interface Gravacao {
  tabela: string; operacao: 'update' | 'delete' | 'insert' | 'upsert';
  linha?: Linha | Linha[]; filtros: Record<string, unknown>;
  /** ids das linhas que a gravação alcançou */
  ids: unknown[];
}

const COM_FILTRO = new Set(['premissas', 'registros']);

export const gravacoes: Gravacao[] = [];
/** Consultas presas: enquanto houver uma função aqui para a tabela, toda leitura dela espera a promessa. */
export const esperas: Record<string, (() => Promise<void>) | undefined> = {};
/** Gravações que devem falhar: (tabela, operação) → erro. */
export const falhasDeGravacao: Record<string, unknown> = {};
let relogio = 0;
export const novaVersao = (): string => new Date(Date.UTC(2030, 0, 1) + ++relogio * 1000).toISOString();

export function reiniciarFiltro(): void {
  gravacoes.length = 0;
  for (const k of Object.keys(esperas)) delete esperas[k];
  for (const k of Object.keys(falhasDeGravacao)) delete falhasDeGravacao[k];
}

/** Como se outra pessoa gravasse direto no banco: muda a linha e a versão. */
export function outraPessoaAltera(tabela: string, id: string, mudanca: Linha): void {
  const linha = banco.tabelas[tabela].find((l) => l.id === id);
  if (!linha) throw new Error(`não há ${id} em ${tabela}`);
  Object.assign(linha, mudanca, { atualizado_em: novaVersao() });
}

function consulta(tabela: string): unknown {
  banco.consultas[tabela] = (banco.consultas[tabela] ?? 0) + 1;
  let operacao: 'select' | Gravacao['operacao'] = 'select';
  let dados: Linha | Linha[] | undefined;
  let umaLinha = false;
  const iguais: Record<string, unknown> = {};
  const dentro: Record<string, unknown[]> = {};
  const parecidos: [string, RegExp][] = [];
  const naoNulos: string[] = [];
  const casa = (l: Linha) => Object.entries(iguais).every(([c, v]) => l[c] === v)
    && Object.entries(dentro).every(([c, vs]) => vs.includes(l[c]))
    && parecidos.every(([c, re]) => typeof l[c] === 'string' && re.test(l[c] as string))
    && naoNulos.every((c) => l[c] !== null && l[c] !== undefined);

  const executar = async () => {
    if (operacao === 'select') await esperas[tabela]?.();
    const falha = banco.falhas[tabela] ?? (operacao === 'select' ? undefined : falhasDeGravacao[`${tabela}:${operacao}`]);
    if (falha) return { data: null, error: falha, count: null };
    const linhas = banco.tabelas[tabela] ?? (banco.tabelas[tabela] = []);
    let resultado: Linha[];
    if (operacao === 'select') resultado = linhas.filter(casa);
    else if (operacao === 'update') {
      resultado = linhas.filter(casa);
      for (const l of resultado) Object.assign(l, dados, { atualizado_em: novaVersao() });
    } else if (operacao === 'delete') {
      resultado = linhas.filter(casa);
      banco.tabelas[tabela] = linhas.filter((l) => !resultado.includes(l));
    } else {
      const novas = (Array.isArray(dados) ? dados : [dados!])
        // upsert com ignoreDuplicates: o que já existe pela chave de geração fica como está
        .filter((n) => operacao === 'insert' || !linhas.some((l) => l.chave_geracao === n.chave_geracao));
      resultado = novas.map((n) => ({ id: `novo-${++relogio}`, descricao: null, hora: null, ...n, atualizado_em: novaVersao() }));
      linhas.push(...resultado);
    }
    if (operacao !== 'select') {
      gravacoes.push({ tabela, operacao, linha: dados, filtros: { ...iguais, ...dentro }, ids: resultado.map((l) => l.id) });
    }
    // cópias: o app não pode mudar o "banco" mexendo no que recebeu
    const copia = resultado.map((l) => ({ ...l }));
    return { data: umaLinha ? (copia[0] ?? null) : copia, error: null, count: copia.length };
  };

  const construtor: unknown = new Proxy({}, {
    get(_alvo, nome) {
      if (nome === 'then') {
        return (ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) => executar().then(ok, falha);
      }
      if (typeof nome !== 'string') return undefined;
      return (...args: unknown[]) => {
        if (nome === 'update' || nome === 'insert' || nome === 'upsert') { operacao = nome; dados = args[0] as Linha | Linha[]; }
        else if (nome === 'delete') operacao = 'delete';
        else if (nome === 'eq') iguais[args[0] as string] = args[1];
        else if (nome === 'in') dentro[args[0] as string] = args[1] as unknown[];
        else if (nome === 'like') {
          const padrao = (args[1] as string).split('%').map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
          parecidos.push([args[0] as string, new RegExp(`^${padrao}$`)]);
        } else if (nome === 'not' && args[1] === 'is' && args[2] === null) naoNulos.push(args[0] as string);
        else if (nome === 'single' || nome === 'maybeSingle') umaLinha = true;
        return construtor;
      };
    },
  });
  return construtor;
}

export const supabaseComFiltro = {
  ...supabaseFalso,
  from: (tabela: string) => (COM_FILTRO.has(tabela) ? consulta(tabela) : supabaseFalso.from(tabela)),
};
