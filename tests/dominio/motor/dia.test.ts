import { describe, expect, test } from 'vitest';
import { validar } from '../../../src/dominio/motor/validar';
import { T, ctx, premissa, reg } from './fixtures';
import { premissasIniciais } from './premissasIniciais';

const unica = premissa('uma_sessao_por_dia', null, {});
const susp = premissa('suspensao_perto', T.escala, { tipoReferenciaId: T.anual, dias: 2 }, 'preferencia');
const proprioDia = (tipo: string) => premissa('condicao_livre', tipo, { exige: 'proprio_dia' }, 'obrigatoria', `p-livre-${tipo}`);

describe('uma sessão por dia', () => {
  test('Escala no dia da Escala Anual: obrigatório, com o botão de suspender a Escala', () => {
    const escala = reg(T.escala, '2027-03-27'); const anual = reg(T.anual, '2027-03-27');
    const [a, ...resto] = validar(ctx([escala, anual], [unica, susp]));
    expect(resto).toEqual([]);
    expect(a.forca).toBe('obrigatoria');
    expect(a.mensagem).toContain('suspenda a Sessão de Escala');
    expect(a.acao).toEqual({ tipo: 'suspender', registroId: escala.id, motivo: 'privilegiar a Sessão de Escala Anual de 27/03' });
  });

  test('Casal com Escala Anual ou Casal com Escala: choque obrigatório, sem ação', () => {
    for (const outro of [T.anual, T.escala]) {
      const as = validar(ctx([reg(T.casal, '2027-07-31'), reg(outro, '2027-07-31')], [unica, susp]));
      expect(as).toHaveLength(1);
      expect(as[0].forca).toBe('obrigatoria');
      expect(as[0].mensagem).toContain('duas sessões no mesmo dia');
      expect(as[0].acao).toBeUndefined();
    }
  });

  test('não repete o alerta de quem já tem "Dia livre: o próprio dia"', () => {
    const as = validar(ctx([reg(T.escala, '2027-06-05'), reg(T.direcao, '2027-06-05')], [unica, proprioDia(T.direcao)]));
    expect(as.map((a) => a.premissaId)).toEqual([`p-livre-${T.direcao}`]);
  });

  test('tipo que não é sessão (Casamento) e descartados não contam', () => {
    expect(validar(ctx([reg(T.escala, '2027-06-05'), reg(T.casamento, '2027-06-05')], [unica]))).toEqual([]);
    expect(validar(ctx([reg(T.escala, '2027-06-05'), reg(T.anual, '2027-06-05', { status: 'descartado' })], [unica]))).toEqual([]);
  });

  test('premissas iniciais: nenhum par de sessões no mesmo dia fica sem alerta obrigatório', () => {
    const sessoes = [T.escala, T.transmissao, T.anual, T.casal, T.instrutiva, T.ci, T.direcao, T.quad, T.extra];
    for (const a of sessoes) for (const b of sessoes) {
      const as = validar(ctx([reg(a, '2027-06-10'), reg(b, '2027-06-10')], premissasIniciais()));
      expect(as.some((x) => x.forca === 'obrigatoria' && x.registrosIds.length >= 2), `${a} + ${b}`).toBe(true);
    }
  });
});

describe('Escala pode ser suspensa perto da Escala Anual', () => {
  test('a 1 ou 2 dias: preferência com o botão de suspender; a 3 dias: nada', () => {
    const anual = reg(T.anual, '2027-01-06');
    for (const [data, espera] of [['2027-01-08', 2], ['2027-01-05', 1], ['2027-01-09', 0]] as const) {
      const escala = reg(T.escala, data);
      const as = validar(ctx([anual, escala], [susp]));
      if (espera === 0) { expect(as).toEqual([]); continue; }
      expect(as).toHaveLength(1);
      expect(as[0].forca).toBe('preferencia');
      expect(as[0].mensagem).toBe(`Sessão de Escala de ${data.slice(8)}/01/2027 a ${espera} ${espera === 1 ? 'dia' : 'dias'} da Sessão de Escala Anual de 06/01: pode ser suspensa.`);
      expect(as[0].acao).toEqual({ tipo: 'suspender', registroId: escala.id, motivo: 'privilegiar a Sessão de Escala Anual de 06/01' });
    }
  });

  test('Escala suspensa (descartada, fora da lista) perto da Escala Anual não vira "Falta Escala"', () => {
    // 2027-01-16 é o 3º sábado; uma Escala Anual de mentira em 14/01 deixa a Escala suspensível
    const rec = premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [3], meses: [1], tiposAceitos: [T.anual] });
    expect(validar(ctx([reg(T.anual, '2027-01-14')], [rec, susp]))).toEqual([]);
    expect(validar(ctx([reg(T.anual, '2027-01-14')], [rec]))).toHaveLength(1);
  });
});

describe('Casal: reservas que sobram no semestre', () => {
  test('com uma confirmada, as pendentes do mesmo semestre viram preferência com o botão de descartar', () => {
    const rec = premissa('recorrencia_mensal', T.casal, { diaSemana: 6, ocorrencias: [5], apenasReservar: true }, 'obrigatoria', 'p-rec');
    const freq = premissa('frequencia_minima', T.casal, { quantidade: 1, periodo: 'semestre' });
    const confirmada = reg(T.casal, '2027-01-30');
    const sobra = reg(T.casal, '2027-05-29', { status: 'pendente' });
    const outroSem = reg(T.casal, '2027-07-31', { status: 'pendente' });
    const as = validar(ctx([confirmada, sobra, outroSem], [rec, freq])).filter((a) => a.premissaId === 'p-rec');
    expect(as).toHaveLength(1);
    expect(as[0].forca).toBe('preferencia');
    expect(as[0].acao).toMatchObject({ tipo: 'suspender', registroId: sobra.id });
    expect(as[0].acao?.motivo).toMatch(/^já há Sessão de Casal confirmada no /);
  });

  test('duas Casais confirmadas no mesmo semestre: obrigatório na segunda, com o botão de suspender', () => {
    const rec = premissa('recorrencia_mensal', T.casal, { diaSemana: 6, ocorrencias: [5], apenasReservar: true }, 'obrigatoria', 'p-rec');
    const freq = premissa('frequencia_minima', T.casal, { quantidade: 1, periodo: 'semestre' });
    const confirmada = reg(T.casal, '2027-01-30');
    const segunda = reg(T.casal, '2027-05-29', { status: 'confirmado' });
    const as = validar(ctx([confirmada, segunda], [rec, freq])).filter((a) => a.premissaId === 'p-rec');
    expect(as).toHaveLength(1);
    expect(as[0].forca).toBe('obrigatoria');
    expect(as[0].mensagem).toMatch(/^Duas Sessão de Casal confirmadas no .*só pode haver uma\.$/);
    expect(as[0].acao).toMatchObject({ tipo: 'suspender', registroId: segunda.id });
  });
});
