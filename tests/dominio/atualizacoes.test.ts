import { expect, test } from 'vitest';
import { aniversariosOrfaos, informacoesParaAtualizar } from '../../src/dominio/calculadoras/atualizacoes';

test('atualiza só as informações cuja data ou título mudou no cadastro', () => {
  const gravadas = [
    { id: 'a', chave_geracao: 'aniversario:m1:2027', data: '2027-03-12', titulo: 'Aniversário M. João' },
    { id: 'b', chave_geracao: 'feriado:2027-02-09:Carnaval', data: '2027-02-09', titulo: 'Carnaval' },
    { id: 'c', chave_geracao: 'feriado:2027-04-21:Tiradentes', data: '2027-04-21', titulo: 'Tiradentes' },
    { id: 'd', chave_geracao: 'aniversario:apagado:2027', data: '2027-06-01', titulo: 'Aniversário M. Ana' },
  ];
  const novas = [
    { chave_geracao: 'aniversario:m1:2027', data: '2027-03-13', titulo: 'Aniversário M. João' },
    { chave_geracao: 'feriado:2027-02-09:Carnaval', data: '2027-02-09', titulo: 'Carnaval (ponto facultativo)' },
    { chave_geracao: 'feriado:2027-04-21:Tiradentes', data: '2027-04-21', titulo: 'Tiradentes' },
  ];
  expect(informacoesParaAtualizar(gravadas, novas)).toEqual([
    { id: 'a', data: '2027-03-13', titulo: 'Aniversário M. João' },
    { id: 'b', data: '2027-02-09', titulo: 'Carnaval (ponto facultativo)' },
  ]);
});

test('aniversário de quem saiu do cadastro é apagado só no ano gerado', () => {
  const gravados = [
    { id: 'a', chave_geracao: 'aniversario:m1:2027' },
    { id: 'b', chave_geracao: 'aniversario:apagado:2027' },
    { id: 'c', chave_geracao: 'aniversario:apagado:2028' },
    { id: 'd', chave_geracao: 'feriado:2027-04-21:Tiradentes' },
  ];
  const novas = ['aniversario:m1:2027', 'feriado:2027-04-21:Tiradentes'];
  expect(aniversariosOrfaos(gravados, novas, 2027)).toEqual(['b']);
  expect(aniversariosOrfaos(gravados, [], 2027)).toEqual(['a', 'b']);
});
