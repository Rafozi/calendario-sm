import { describe, expect, test } from 'vitest';
import { escolhasDeCasal, motivoSemTitulo } from '../../src/dominio/pendentes';

test('tira o título repetido do começo do motivo', () => {
  expect(motivoSemTitulo('Sessão de Escala', 'Sessão de Escala: 1º sábado de janeiro.')).toBe('1º sábado de janeiro.');
  expect(motivoSemTitulo('Sessão de Reis', 'Sessão de Escala Anual de data fixa: Sessão de Reis.')).toBe('Sessão de Escala Anual de data fixa: Sessão de Reis.');
  expect(motivoSemTitulo('Sessão do Quadro de Mestres', 'Sessão do Quadro de Mestres em qui, 07/01: quinta.'))
    .toBe('Sessão do Quadro de Mestres em qui, 07/01: quinta.');
  expect(motivoSemTitulo('X', null)).toBeNull();
  expect(motivoSemTitulo('Lua', 'Lua: ')).toBe('Lua: ');
});

describe('escolhasDeCasal', () => {
  const tipos = [
    { id: 'casal', codigo: null, nome: 'Sessão de Casal', categoria: 'evento' as const, cor: '#000', e_sessao: true },
    { id: 'escala', codigo: null, nome: 'Sessão de Escala', categoria: 'evento' as const, cor: '#000', e_sessao: true },
  ];
  const r = (id: string, data: string, status: 'pendente' | 'confirmado' = 'pendente', tipo_id = 'casal') => ({
    id, tipo_id, data, hora: null, titulo: 'x', descricao: null, status, origem: 'motor' as const, chave_geracao: null, atualizado_em: '',
  });

  test('agrupa por ano e semestre; a reserva que sobrou sozinha também continua pedindo resposta', () => {
    const e = escolhasDeCasal([r('a', '2027-05-29'), r('b', '2027-01-30'), r('c', '2027-07-31'), r('d', '2027-06-05', 'pendente', 'escala')], tipos);
    expect(e).toEqual([
      { ano: 2027, semestre: 1, opcoes: [r('b', '2027-01-30'), r('a', '2027-05-29')] },
      { ano: 2027, semestre: 2, opcoes: [r('c', '2027-07-31')] },
    ]);
  });

  test('semestre que já tem Casal confirmada não entra', () => {
    const e = escolhasDeCasal([r('a', '2027-05-29'), r('b', '2027-01-30')], tipos, [r('x', '2027-03-27', 'confirmado')]);
    expect(e).toEqual([]);
  });
});
