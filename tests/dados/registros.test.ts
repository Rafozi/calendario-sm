import { expect, test, vi } from 'vitest';
vi.mock('../../src/dados/supabase', () => ({ supabase: {} }));
import { paraLinhasInformacao } from '../../src/dados/registros';

test('paraLinhasInformacao mapeia código → tipo_id e marca origem calculado', () => {
  const tipos = [{ id: 'T-LUA', codigo: 'lua', nome: 'Fase da Lua', categoria: 'informacao' as const, cor: '#000000', e_sessao: false }];
  expect(paraLinhasInformacao(
    [{ codigoTipo: 'lua', data: '2027-01-07', titulo: 'Lua Nova', chave_geracao: 'lua:2027-01-07' }], tipos,
  )).toEqual([{ tipo_id: 'T-LUA', data: '2027-01-07', titulo: 'Lua Nova', origem: 'calculado', chave_geracao: 'lua:2027-01-07' }]);
});

test('paraLinhasInformacao falha se o tipo não existe', () => {
  expect(() => paraLinhasInformacao(
    [{ codigoTipo: 'feriado', data: '2027-01-01', titulo: 'x', chave_geracao: 'k' }], [],
  )).toThrow(/feriado/);
});
