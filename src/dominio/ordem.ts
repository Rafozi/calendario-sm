import type { DataISO, Registro } from './tipos';

/**
 * Ordem dos registros dentro de um dia (pedido do dono, 22/12/2026): quando há mais de um registro no mesmo dia, o nível
 * quem edita escolhe qual aparece primeiro. A ordem escolhida fica gravada à parte (tabela `ordem_do_dia`: uma lista de ids
 * por dia) e vale para todos: lista do dia, chips e pontos do mês e a tela Lista.
 *
 * Ordem efetiva de um dia: primeiro os ids gravados que ainda existem e estão visíveis, na ordem gravada; depois os
 * outros na ordem de sempre (hora, depois título). Registro apagado some sem erro; registro novo entra depois dos ordenados.
 */
export type OrdemDoDia = ReadonlyMap<DataISO, readonly string[]>;
export const SEM_ORDEM: OrdemDoDia = new Map();

/** A ordem de sempre: hora (sem hora primeiro), depois título. */
export const compararPadrao = (a: Registro, b: Registro): number =>
  (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo, 'pt-BR');

/** Os registros de UM dia na ordem efetiva. Não muda a lista recebida. */
export function ordenarDia(regs: readonly Registro[], ids: readonly string[] | undefined): Registro[] {
  const padrao = [...regs].sort(compararPadrao);
  if (!ids?.length || regs.length < 2) return padrao;
  const posicao = new Map<string, number>();
  ids.forEach((id, i) => { if (!posicao.has(id)) posicao.set(id, i); });
  const gravados = padrao.filter((r) => posicao.has(r.id)).sort((a, b) => posicao.get(a.id)! - posicao.get(b.id)!);
  return [...gravados, ...padrao.filter((r) => !posicao.has(r.id))];
}

/** Agrupa por dia, cada dia na ordem efetiva. Substitui `registrosPorDia` de visual.ts quando há ordem gravada. */
export function registrosPorDiaOrdenados(regs: readonly Registro[], ordem: OrdemDoDia): Map<DataISO, Registro[]> {
  const m = new Map<DataISO, Registro[]>();
  for (const r of regs) {
    const lista = m.get(r.data);
    if (lista) lista.push(r); else m.set(r.data, [r]);
  }
  for (const [data, lista] of m) m.set(data, ordenarDia(lista, ordem.get(data)));
  return m;
}

/**
 * Para listas que já vêm agrupadas por data (a tela Lista, em ordem de data crescente ou decrescente): reordena cada
 * trecho do mesmo dia pela ordem efetiva, sem mexer na ordem dos dias.
 */
export function aplicarOrdemNaLista(regs: readonly Registro[], ordem: OrdemDoDia): Registro[] {
  const saida: Registro[] = [];
  for (let i = 0; i < regs.length;) {
    let j = i + 1;
    while (j < regs.length && regs[j].data === regs[i].data) j++;
    saida.push(...(j - i > 1 ? ordenarDia(regs.slice(i, j), ordem.get(regs[i].data)) : [regs[i]]));
    i = j;
  }
  return saida;
}

/** Move o item da posição `de` para a posição `para` (as duas contadas na lista original). */
export function mover<T>(lista: readonly T[], de: number, para: number): T[] {
  const copia = [...lista];
  if (de < 0 || de >= copia.length) return copia;
  const [item] = copia.splice(de, 1);
  copia.splice(Math.max(0, Math.min(para, copia.length)), 0, item);
  return copia;
}

/**
 * A lista de ids a gravar para o dia. `todos` é o dia inteiro na ordem efetiva (inclusive o que os filtros escondem) e
 * `visiveisNaNovaOrdem` é o que a pessoa arrumou na tela. Os escondidos ficam onde estavam; os visíveis ocupam as
 * próprias vagas na ordem nova. Assim, arrumar com um filtro ligado não bagunça os registros que não estão na tela.
 */
export function idsParaGravar(todos: readonly string[], visiveisNaNovaOrdem: readonly string[]): string[] {
  const visiveis = new Set(visiveisNaNovaOrdem);
  const fila = visiveisNaNovaOrdem.filter((id) => todos.includes(id));
  let k = 0;
  const saida = todos.map((id) => (visiveis.has(id) ? fila[k++] : id));
  // visível que não estava em `todos` (não deveria acontecer): vai para o fim
  for (const id of visiveisNaNovaOrdem) if (!saida.includes(id)) saida.push(id);
  return saida;
}
