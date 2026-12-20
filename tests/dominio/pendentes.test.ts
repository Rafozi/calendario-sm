import { expect, test } from 'vitest';
import { motivoSemTitulo } from '../../src/dominio/pendentes';

test('tira o título repetido do começo do motivo', () => {
  expect(motivoSemTitulo('Sessão de Escala', 'Sessão de Escala: 1º sábado de janeiro.')).toBe('1º sábado de janeiro.');
  expect(motivoSemTitulo('Sessão de Reis', 'Sessão de Escala Anual de data fixa: Sessão de Reis.')).toBe('Sessão de Escala Anual de data fixa: Sessão de Reis.');
  expect(motivoSemTitulo('Sessão do Quadro de Mestres', 'Sessão do Quadro de Mestres em qui, 07/01: quinta.'))
    .toBe('Sessão do Quadro de Mestres em qui, 07/01: quinta.');
  expect(motivoSemTitulo('X', null)).toBeNull();
  expect(motivoSemTitulo('Lua', 'Lua: ')).toBe('Lua: ');
});
