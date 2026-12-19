import { expect, test } from 'vitest';
import { aniversariosDoAno } from '../../src/dominio/calculadoras/aniversarios';
import { informacoesDoAno } from '../../src/dominio/calculadoras/informacoesDoAno';

const anivs = [
  { id: 'a1', nome: 'M. João Marcelo', dia: 14, mes: 1 },
  { id: 'a2', nome: 'Fulano', dia: 29, mes: 2 },
];

test('aniversariosDoAno trata 29/02', () => {
  expect(aniversariosDoAno(2027, anivs)).toEqual([
    { codigoTipo: 'aniversario', data: '2027-01-14', titulo: 'Aniversário M. João Marcelo', chave_geracao: 'aniversario:a1:2027' },
    { codigoTipo: 'aniversario', data: '2027-02-28', titulo: 'Aniversário Fulano', chave_geracao: 'aniversario:a2:2027' },
  ]);
  expect(aniversariosDoAno(2028, anivs)[1].data).toBe('2028-02-29');
});

test('informacoesDoAno junta tudo, ordena e tem chaves únicas', () => {
  const infos = informacoesDoAno(2027, anivs);
  expect(infos).toHaveLength(49 + 13 + 3 + 2);
  const chaves = infos.map((i) => i.chave_geracao);
  expect(new Set(chaves).size).toBe(chaves.length);
  expect(infos.map((i) => i.data)).toEqual([...infos.map((i) => i.data)].sort());
  expect(infos.find((i) => i.chave_geracao === 'lua:2027-01-07')?.titulo).toBe('Lua Nova');
  expect(infos.some((i) => i.codigoTipo === 'feriado' && i.data === '2027-04-21')).toBe(true);
});
