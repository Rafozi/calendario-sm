import { describe, expect, test } from 'vitest';
import { escolhasDeCasal, fraseDoMotivo, motivoSemTitulo, tipoCasal } from '../../src/dominio/pendentes';

describe('motivoSemTitulo', () => {
  test('tira o título ou o tipo repetido antes do primeiro ": "', () => {
    expect(motivoSemTitulo('Sessão de Escala', 'Sessão de Escala: 1º sábado de janeiro.')).toBe('1º sábado de janeiro.');
    expect(motivoSemTitulo('Sessão do Quadro de Mestres', 'Sessão do Quadro de Mestres em qui, 07/01: quinta, atende todas as preferências.'))
      .toBe('Quinta, atende todas as preferências.');
    expect(motivoSemTitulo('Sessão da Direção', 'Sessão da Direção em sáb, 13/02: sábado, 91 dias depois da anterior.'))
      .toBe('Sábado, 91 dias depois da anterior.');
    // título "(reserva)": o tipo é que aparece no começo do motivo
    expect(motivoSemTitulo('Sessão de Casal (reserva)', 'Sessão de Casal: 5º sábado de jan (data reservada; escolha uma por período).', 'Sessão de Casal'))
      .toBe('5º sábado de jan (data reservada; escolha uma por período).');
    expect(motivoSemTitulo('Sessão de Escala', 'Sessão de Escala extra: nenhuma Escala a até 2 dias do dia 8 em jan.'))
      .toBe('Extra: nenhuma Escala a até 2 dias do dia 8 em jan.');
  });

  test('quando sobra só o título repetido, não mostra nada', () => {
    expect(motivoSemTitulo('Sessão de Reis', 'Sessão de Escala Anual de data fixa: Sessão de Reis.', 'Sessão de Escala Anual')).toBeNull();
  });

  test('motivo que não começa pelo título nem pelo tipo fica como está', () => {
    expect(motivoSemTitulo('Sessão de Reis', 'Data fixa: Sessão de Reis.', 'Sessão de Escala Anual')).toBe('Data fixa: Sessão de Reis.');
    expect(motivoSemTitulo('X', 'Sem dois-pontos aqui.')).toBe('Sem dois-pontos aqui.');
    expect(motivoSemTitulo('X', null)).toBeNull();
    expect(motivoSemTitulo('Lua', 'Lua: ')).toBe('Lua: ');
  });
});

test('fraseDoMotivo: o fragmento do motor vira frase', () => {
  expect(fraseDoMotivo('privilegiar a Sessão de Escala Anual de 06/01')).toBe('Para privilegiar a Sessão de Escala Anual de 06/01.');
  expect(fraseDoMotivo('já há Sessão de Casal confirmada no 1º semestre (27/03)')).toBe('Já há Sessão de Casal confirmada no 1º semestre (27/03).');
  expect(fraseDoMotivo('Já pronto.')).toBe('Já pronto.');
  expect(fraseDoMotivo(undefined)).toBeNull();
  expect(fraseDoMotivo('  ')).toBeNull();
});

describe('tipoCasal', () => {
  const p = (tipo_alvo_id: string | null, parametros: Record<string, unknown>, ativa = true, modelo = 'recorrencia_mensal') =>
    ({ modelo: modelo as never, tipo_alvo_id, parametros, ativa });

  test('é o tipo-alvo da recorrência mensal que só reserva, qualquer que seja o nome do tipo', () => {
    expect(tipoCasal([p('escala', { diaSemana: 6 }), p('casal-renomeado', { diaSemana: 6, apenasReservar: true })])).toBe('casal-renomeado');
  });
  test('prefere a premissa ativa; sem nenhuma que reserve, não há Casal', () => {
    expect(tipoCasal([p('velho', { apenasReservar: true }, false), p('novo', { apenasReservar: true })])).toBe('novo');
    expect(tipoCasal([p('velho', { apenasReservar: true }, false)])).toBe('velho');
    expect(tipoCasal([p('x', { apenasReservar: true }, true, 'data_fixa'), p('y', {})])).toBeUndefined();
  });
});

describe('escolhasDeCasal', () => {
  const r = (id: string, data: string, status: 'pendente' | 'confirmado' = 'pendente', tipo_id = 'casal') => ({
    id, tipo_id, data, hora: null, titulo: 'x', descricao: null, status, origem: 'motor' as const, chave_geracao: null, atualizado_em: '',
  });

  test('agrupa por ano e semestre; a reserva que sobrou sozinha também continua pedindo resposta', () => {
    const e = escolhasDeCasal([r('a', '2027-05-29'), r('b', '2027-01-30'), r('c', '2027-07-31'), r('d', '2027-06-05', 'pendente', 'escala')], 'casal');
    expect(e).toEqual([
      { ano: 2027, semestre: 1, opcoes: [r('b', '2027-01-30'), r('a', '2027-05-29')] },
      { ano: 2027, semestre: 2, opcoes: [r('c', '2027-07-31')] },
    ]);
  });

  test('semestre que já tem Casal confirmada não entra', () => {
    const e = escolhasDeCasal([r('a', '2027-05-29'), r('b', '2027-01-30')], 'casal', [r('x', '2027-03-27', 'confirmado')]);
    expect(e).toEqual([]);
  });

  test('sem tipo de Casal (nenhuma premissa que reserve), não há cartões', () => {
    expect(escolhasDeCasal([r('a', '2027-05-29')], undefined)).toEqual([]);
  });
});
