import { describe, expect, test } from 'vitest';
import { NOVO_ID, alertasDaMudanca, compararAlertas, simularMudanca, validar } from '../../../src/dominio/motor/validar';
import type { Alerta } from '../../../src/dominio/motor/tipos';
import { T, ctx, premissa, reg, tipos } from './fixtures';

const intervaloInstrutiva = premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 }, 'obrigatoria', 'p-int');
const domingo = premissa('dia_semana', T.instrutiva, { dias: [0] }, 'obrigatoria', 'p-dom');

describe('validar', () => {
  test('roda só premissas ativas e ignora modelo desconhecido', () => {
    const inativa = { ...domingo, id: 'p-ina', ativa: false };
    const estranha = { ...domingo, id: 'p-x', modelo: 'nao_existe' as never };
    const x = ctx([reg(T.instrutiva, '2027-03-06')], [domingo, inativa, estranha]);
    expect(validar(x).map((a) => a.premissaId)).toEqual(['p-dom']);
  });
  test('ordena por ordem da premissa', () => {
    const a = { ...domingo, ordem: 2 }; const b = { ...intervaloInstrutiva, ordem: 1 };
    const x = ctx([reg(T.instrutiva, '2027-03-07'), reg(T.instrutiva, '2027-04-24')], [a, b]);
    expect(validar(x).map((y) => y.premissaId)).toEqual(['p-int', 'p-dom']);
  });
});

describe('simularMudanca', () => {
  test('substitui pelo id e acrescenta novo', () => {
    const r = reg(T.instrutiva, '2027-03-07');
    const m = { id: r.id, tipo_id: T.instrutiva, data: '2027-03-14', hora: null, status: 'confirmado' as const };
    expect(simularMudanca([r], m)[0]).toMatchObject({ id: r.id, data: '2027-03-14' });
    const novos = simularMudanca([r], { ...m, id: null });
    expect(novos).toHaveLength(2);
    expect(novos[1]).toMatchObject({ id: NOVO_ID, data: '2027-03-14', tipo_id: T.instrutiva });
  });
});

describe('compararAlertas', () => {
  const al = (chave: string, ids: string[] = []): Alerta =>
    ({ chave, forca: 'obrigatoria', premissaId: 'p', registrosIds: ids, mensagem: chave });
  test('separa novos, resolvidos e os que continuam citando o registro', () => {
    const c = compararAlertas([al('a'), al('b', ['r1']), al('c')], [al('b', ['r1']), al('c'), al('d')], 'r1');
    expect(c.novos.map((x) => x.chave)).toEqual(['d']);
    expect(c.resolvidos.map((x) => x.chave)).toEqual(['a']);
    expect(c.continuam.map((x) => x.chave)).toEqual(['b']);
  });
});

describe('alertasDaMudanca (§6.4)', () => {
  test('nova Instrutiva a 49 dias da anterior gera alerta obrigatório', () => {
    const base = { premissas: [intervaloInstrutiva, domingo], tipos, registros: [reg(T.instrutiva, '2027-03-07')] };
    const c = alertasDaMudanca(base, { id: null, tipo_id: T.instrutiva, data: '2027-04-25', hora: null, status: 'confirmado' }, [2027]);
    expect(c.novos).toHaveLength(1);
    expect(c.novos[0].forca).toBe('obrigatoria');
    expect(c.novos[0].registrosIds).toContain(NOVO_ID);
  });
  test('mover para 70 dias resolve', () => {
    const a = reg(T.instrutiva, '2027-03-07'); const b = reg(T.instrutiva, '2027-04-25');
    const base = { premissas: [intervaloInstrutiva], tipos, registros: [a, b] };
    const c = alertasDaMudanca(base, { id: b.id, tipo_id: T.instrutiva, data: '2027-05-16', hora: null, status: 'confirmado' }, [2027]);
    expect(c.novos).toEqual([]);
    expect(c.resolvidos).toHaveLength(1);
  });
});

describe('premissa desejável', () => {
  test('não gera alerta, nem no validar nem na mudança de um registro', () => {
    const p = premissa('dia_semana', T.direcao, { dias: [6] }, 'desejavel');
    const regs = [reg(T.direcao, '2027-04-29')];
    expect(validar(ctx(regs, [p]))).toEqual([]);
    const m = alertasDaMudanca({ premissas: [p], tipos, registros: regs },
      { id: regs[0].id, tipo_id: T.direcao, data: '2027-04-28', hora: null, status: 'confirmado' }, [2027]);
    expect(m.novos).toEqual([]);
  });
});
