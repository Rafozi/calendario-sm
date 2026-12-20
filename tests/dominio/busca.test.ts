import { expect, test } from 'vitest';
import { buscarPorNome, filtrarPorNome, normalizarBusca } from '../../src/dominio/busca';
import type { Registro } from '../../src/dominio/tipos';

const r = (id: string, titulo: string, data: string): Registro => ({
  id, tipo_id: 't1', data, hora: null, titulo, descricao: null,
  status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: '',
});
const regs = [
  r('a', 'Sessão de Escala', '2027-01-02'),
  r('b', 'Sessão de Reis', '2027-01-06'),
  r('c', 'Aniversário do Núcleo Samaúma', '2027-09-10'),
  r('d', 'Sessão de Escala', '2026-12-05'),
  r('e', 'Lua Nova', '2027-01-07'),
];

test('normaliza acentos, maiúsculas e espaços', () => {
  expect(normalizarBusca('  Sessão  ÚNICA ')).toBe('sessao unica');
});

test('ignora acentos e maiúsculas e exige todas as palavras', () => {
  expect(buscarPorNome(regs, 'samauma', '2026-12-19').map((x) => x.id)).toEqual(['c']);
  expect(buscarPorNome(regs, 'sessao escala', '2026-12-19').map((x) => x.id)).toEqual(['a', 'd']);
  expect(buscarPorNome(regs, 'escala reis', '2026-12-19')).toEqual([]);
});

test('próximos primeiro (do mais perto ao mais longe), depois os anteriores (do mais recente)', () => {
  expect(buscarPorNome(regs, 'sessão', '2027-01-03').map((x) => x.id)).toEqual(['b', 'a', 'd']);
});

test('termo vazio não devolve nada e há limite de resultados', () => {
  expect(buscarPorNome(regs, '   ', '2026-12-19')).toEqual([]);
  expect(buscarPorNome(regs, 'sessao', '2026-12-19', 2)).toHaveLength(2);
});

test('filtrarPorNome mantém a ordem e, sem termo, devolve tudo', () => {
  expect(filtrarPorNome(regs, 'SESSÃO de').map((x) => x.id)).toEqual(['a', 'b', 'd']);
  expect(filtrarPorNome(regs, ' ')).toBe(regs);
});
