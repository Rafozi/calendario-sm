import { describe, expect, it } from 'vitest';
import { aplicarOrdemNaLista, idsParaGravar, mover, ordenarDia, registrosPorDiaOrdenados } from '../../src/dominio/ordem';
import type { Registro } from '../../src/dominio/tipos';

const reg = (id: string, data: string, titulo: string, hora: string | null = null): Registro => ({
  id, tipo_id: 't', data, hora, titulo, descricao: null, status: 'confirmado', origem: 'manual', chave_geracao: null,
  atualizado_em: '2031-01-01T00:00:00Z',
} as Registro);

const D = '2031-03-12';
const a = reg('a', D, 'Alfa', '20:00');
const b = reg('b', D, 'Beta');
const c = reg('c', D, 'Gama', '09:00');
const ids = (rs: Registro[]) => rs.map((r) => r.id);

describe('ordem efetiva de um dia', () => {
  it('sem ordem gravada: a de sempre (sem hora primeiro, depois hora, depois título)', () => {
    expect(ids(ordenarDia([a, b, c], undefined))).toEqual(['b', 'c', 'a']);
    expect(ids(ordenarDia([a, b, c], []))).toEqual(['b', 'c', 'a']);
  });
  it('com ordem gravada: os gravados na ordem gravada', () => {
    expect(ids(ordenarDia([a, b, c], ['a', 'c', 'b']))).toEqual(['a', 'c', 'b']);
  });
  it('id de registro apagado (ou escondido) some sem erro', () => {
    expect(ids(ordenarDia([a, c], ['x', 'a', 'b', 'c']))).toEqual(['a', 'c']);
  });
  it('registro novo, que não está na ordem gravada, vem depois, na ordem de sempre', () => {
    const d = reg('d', D, 'Delta', '07:00');
    expect(ids(ordenarDia([a, b, c, d], ['a', 'b']))).toEqual(['a', 'b', 'd', 'c']);
  });
  it('id repetido na lista gravada vale a primeira posição', () => {
    expect(ids(ordenarDia([a, b], ['b', 'a', 'b']))).toEqual(['b', 'a']);
  });
  it('não muda a lista recebida', () => {
    const lista = [a, b, c];
    ordenarDia(lista, ['c', 'b', 'a']);
    expect(ids(lista)).toEqual(['a', 'b', 'c']);
  });
});

describe('agrupar e aplicar em listas', () => {
  const outro = reg('o', '2031-03-13', 'Outro dia');
  it('por dia: cada dia com a sua ordem', () => {
    const m = registrosPorDiaOrdenados([a, b, c, outro], new Map([[D, ['a', 'b', 'c']]]));
    expect(ids(m.get(D)!)).toEqual(['a', 'b', 'c']);
    expect(ids(m.get('2031-03-13')!)).toEqual(['o']);
  });
  it('na tela Lista: reordena só dentro de cada dia, sem mexer na ordem dos dias', () => {
    const lista = [outro, b, c, a]; // dias em ordem decrescente (Anteriores)
    expect(ids(aplicarOrdemNaLista(lista, new Map([[D, ['a', 'c', 'b']]])))).toEqual(['o', 'a', 'c', 'b']);
  });
});

describe('mover e gravar', () => {
  it('mover troca a posição', () => {
    expect(mover(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(mover(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(mover(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c']);
    expect(mover(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });
  it('com filtro ligado, o que está escondido fica no lugar', () => {
    // dia inteiro: a, x (escondido), b, c; a pessoa vê a, b, c e põe c primeiro
    expect(idsParaGravar(['a', 'x', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'x', 'a', 'b']);
  });
  it('sem filtro, grava exatamente a ordem da tela', () => {
    expect(idsParaGravar(['a', 'b', 'c'], ['b', 'c', 'a'])).toEqual(['b', 'c', 'a']);
  });
});
