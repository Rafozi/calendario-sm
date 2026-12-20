import { describe, expect, test } from 'vitest';
import { nomeArquivo, registrosParaCsv } from '../../src/dominio/exportar';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';

const tipos: TipoRegistro[] = [
  { id: 't1', codigo: null, nome: 'Sessão', categoria: 'evento', cor: '#000', e_sessao: true },
  { id: 't2', codigo: 'lua', nome: 'Lua', categoria: 'informacao', cor: '#fff', e_sessao: false },
];

function reg(p: Partial<Registro>): Registro {
  return {
    id: 'r', tipo_id: 't1', data: '2027-03-10', hora: null, titulo: 'X', descricao: null,
    status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: '2026-01-01T00:00:00Z', ...p,
  };
}

const linhas = (csv: string) => csv.replace(/^\uFEFF/, '').split('\r\n');

describe('registrosParaCsv', () => {
  test('começa com BOM e tem o cabeçalho', () => {
    const csv = registrosParaCsv([], tipos);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(linhas(csv)[0]).toBe('Data;Dia;Hora;Tipo;Título;Situação;Origem;Descrição');
  });

  test('formata data, dia, hora, tipo e situação', () => {
    const csv = registrosParaCsv([reg({ hora: '19:30', titulo: 'Reunião', descricao: 'Sala 2' })], tipos);
    // 10/03/2027 é quarta
    expect(linhas(csv)[1]).toBe('10/03/2027;qua;19:30;Sessão;Reunião;confirmado;manual;Sala 2');
  });

  test('hora, situação e descrição vazias; tipo removido', () => {
    const csv = registrosParaCsv([reg({ tipo_id: 'sumiu', status: null, origem: 'calculado' })], tipos);
    expect(linhas(csv)[1]).toBe('10/03/2027;qua;;tipo removido;X;;calculado;');
  });

  test('põe entre aspas campos com ; " ou quebra de linha, dobrando as aspas', () => {
    const csv = registrosParaCsv([reg({ titulo: 'A; B', descricao: 'diz "oi"\nfim' })], tipos);
    expect(csv).toContain(';"A; B";');
    expect(csv).toContain(';"diz ""oi""\nfim"');
  });

  test('neutraliza fórmulas: = + - @ no começo ganham um apóstrofo', () => {
    const csv = registrosParaCsv([
      reg({ titulo: '=HYPERLINK("http://x")', descricao: '+1+1' }),
      reg({ titulo: '-2+3', descricao: '@SOMA(A1)', data: '2027-03-11' }),
      reg({ titulo: 'Normal - com hífen', descricao: '\tcom tab', data: '2027-03-12' }),
    ], tipos);
    const [, a, b, c] = linhas(csv);
    expect(a).toContain(';"\'=HYPERLINK(""http://x"")";');
    expect(a.endsWith(";'+1+1")).toBe(true);
    expect(b).toContain(";'-2+3;");
    expect(b.endsWith(";'@SOMA(A1)")).toBe(true);
    expect(c).toContain(';Normal - com hífen;');
    expect(c.endsWith(";'\tcom tab")).toBe(true);
  });

  test('ordena por data e hora, sem hora primeiro', () => {
    const csv = registrosParaCsv([
      reg({ titulo: 'c', data: '2027-03-11', hora: '08:00' }),
      reg({ titulo: 'b', data: '2027-03-10', hora: '20:00' }),
      reg({ titulo: 'a2', data: '2027-03-10', hora: '09:00' }),
      reg({ titulo: 'a1', data: '2027-03-10', hora: null }),
    ], tipos);
    expect(linhas(csv).slice(1).map((l) => l.split(';')[4])).toEqual(['a1', 'a2', 'b', 'c']);
  });

  test('não altera a lista recebida', () => {
    const lista = [reg({ titulo: 'b', data: '2027-03-11' }), reg({ titulo: 'a' })];
    registrosParaCsv(lista, tipos);
    expect(lista.map((r) => r.titulo)).toEqual(['b', 'a']);
  });
});

test('nomeArquivo', () => {
  expect(nomeArquivo('calendario-2027', '2026-12-19', 'csv')).toBe('calendario-2027-2026-12-19.csv');
});
