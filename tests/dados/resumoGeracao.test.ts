import { expect, test, vi } from 'vitest';
vi.mock('../../src/dados/supabase', () => ({ supabase: {} }));
import { resumirGeracao } from '../../src/dados/geracao';

const TIPO = '0b5c1f0e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';

// Auditoria 7: o diálogo "Excluir ano" contava pela data do registro e apagava pelo ano da chave.
test('o resumo do ano conta pelo ano da chave, como o Excluir ano apaga', () => {
  const linhas = [
    { origem: 'motor', status: 'confirmado', chave_geracao: `${TIPO}:2027-01-02` },
    { origem: 'motor', status: 'pendente', chave_geracao: `${TIPO}:2027:3` }, // movida para 2028: continua de 2027
    { origem: 'motor', status: 'descartado', chave_geracao: `${TIPO}:2027:mes3:1` },
    { origem: 'motor', status: 'confirmado', chave_geracao: `${TIPO}:2028:1` }, // de 2028, movida para 2027: não conta
    { origem: 'calculado', status: null, chave_geracao: 'lua:2027-01-07' },
    { origem: 'calculado', status: null, chave_geracao: `aniversario:${TIPO}:2027` },
    { origem: 'calculado', status: null, chave_geracao: 'aniversario:2027aaaa:2028' }, // o `like` do banco traz; não é de 2027
  ];
  expect(resumirGeracao(linhas, 2027)).toEqual({ sessoes: 2, confirmadas: 1, informacoes: 2 });
  expect(resumirGeracao(linhas, 2028)).toEqual({ sessoes: 1, confirmadas: 1, informacoes: 1 });
  expect(resumirGeracao([], 2027)).toEqual({ sessoes: 0, confirmadas: 0, informacoes: 0 });
});
