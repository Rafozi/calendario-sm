import { anoDaChave } from '../../../src/dominio/chaves';
import { aplicarConversoes, gerar, type Sugestao } from '../../../src/dominio/motor/gerar';
import type { Premissa } from '../../../src/dominio/motor/tipos';
import type { DataISO, Registro } from '../../../src/dominio/tipos';
import { ctx } from './fixtures';
import { premissasIniciais } from './premissasIniciais';

/** Apoio dos testes de propriedade: um "banco" em memória e o Gerar chamado como a tela chama. */

export const PREMISSAS = premissasIniciais();
export const conta = (r: Registro) => r.status === 'pendente' || r.status === 'confirmado';
export const anoDe = (d: DataISO) => Number(d.slice(0, 4));

/** mulberry32: gerador pseudoaleatório pequeno e determinístico. */
export function sorteador(semente: number) {
  let a = semente >>> 0;
  const proximo = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { proximo, inteiro: (n: number) => Math.floor(proximo() * n), item: <X>(xs: X[]) => xs[Math.floor(proximo() * xs.length)] };
}

export const comoRegistros = (s: Sugestao[]): Registro[] => s.map((x) => ({
  id: `db:${x.chaveGeracao}`, tipo_id: x.tipoId, data: x.data, hora: null, titulo: x.titulo, descricao: x.motivo,
  status: x.status, origem: 'motor', chave_geracao: x.chaveGeracao, atualizado_em: '',
}));

export const manual = (tipo_id: string, data: DataISO, status: 'confirmado' | 'pendente' = 'confirmado'): Registro => ({
  id: `m:${tipo_id}:${data}`, tipo_id, data, hora: null, titulo: 'manual', descricao: null, status,
  origem: 'manual', chave_geracao: null, atualizado_em: '',
});

/**
 * Como o app (`gerarAno` em Premissas.tsx): o Gerar de um ano vê os registros de ano−1 a ano+1 sem os descartados e as
 * chaves já gravadas do ano (com a data, inclusive de descartados); depois aplica as conversões (Escala que vira
 * Transmissão) e grava as sugestões. `banco` devolvido é o banco inteiro depois de gravar.
 */
export function gerarComoApp(ano: number, banco: Registro[], premissas: Premissa[] = PREMISSAS) {
  const registros = banco.filter((r) => Math.abs(anoDe(r.data) - ano) <= 1 && r.status !== 'descartado');
  const chaves = new Map(banco.filter((r) => r.chave_geracao && anoDaChave(r.chave_geracao) === ano)
    .map((r) => [r.chave_geracao!, r.data]));
  const res = gerar(ctx(registros, premissas, ano), chaves);
  const novos = comoRegistros(res.sugestoes);
  const conversoes = res.conversoes ?? [];
  return {
    res, novos,
    /** o que a tela do ano mostra depois de gravar */
    final: [...aplicarConversoes(registros, conversoes), ...novos],
    banco: [...aplicarConversoes(banco, conversoes), ...novos],
  };
}

/** Banco com os anos `de` a `ate` gerados em sequência, como no uso real. */
export function cadeia(de: number, ate: number): Registro[] {
  let banco: Registro[] = [];
  for (let ano = de; ano <= ate; ano++) banco = gerarComoApp(ano, banco).banco;
  return banco;
}
