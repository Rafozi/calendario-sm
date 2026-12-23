/**
 * Mudar de dia pelo Calendário (pedido do dono, 23/12/2026): ao começar a arrastar, o app calcula para cada dia do mês o
 * que a mudança causaria. Dados fictícios.
 */
import { describe, expect, test } from 'vitest';
import { NOTA_DESCARTADO, NOTA_DIA_EVITADO, resultadoDoDia, resultadosDosDias } from '../../../src/dominio/motor/moverDia';
import { T, ctx, premissa, reg } from './fixtures';

const umaSessao = premissa('uma_sessao_por_dia', null, {});
const diasDe = (ano: number, mes: number) => Array.from({ length: 28 }, (_, i) =>
  `${ano}-${String(mes).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`);

describe('resultadosDosDias: o que acontece em cada dia do mês', () => {
  const a = reg(T.extra, '2027-03-10', { titulo: 'Extra' });
  const b = reg(T.direcao, '2027-03-12', { titulo: 'Direção' });
  const base = ctx([a, b], [umaSessao]);

  test('um resultado por dia: o dia de origem, os sem alerta novo e o que cria alerta obrigatório', () => {
    const m = resultadosDosDias(base, a, diasDe(2027, 3));
    expect(m.size).toBe(28);
    expect(m.get('2027-03-10')!.estado).toBe('origem');
    expect(m.get('2027-03-11')).toEqual({ data: '2027-03-11', estado: 'limpo', novos: [], resolvidos: [], avisos: [] });
    const r = m.get('2027-03-12')!;
    expect(r.estado).toBe('obrigatorio');
    expect(r.novos).toHaveLength(1);
    expect(r.novos[0].forca).toBe('obrigatoria');
    // só um dia do mês já tem outra sessão
    expect([...m.values()].filter((x) => x.estado === 'obrigatorio').map((x) => x.data)).toEqual(['2027-03-12']);
  });

  test('diz quais alertas a mudança resolve', () => {
    const c = ctx([a, { ...b, data: '2027-03-10' }], [umaSessao]);
    const r = resultadoDoDia(c, a, '2027-03-11');
    expect(r.estado).toBe('limpo');
    expect(r.resolvidos).toHaveLength(1);
  });

  test('obrigatórios primeiro; preferência sozinha é "preferencia"', () => {
    const pref = premissa('dia_semana', T.extra, { dias: [3] }, 'preferencia'); // quarta
    const c = ctx([a, b], [umaSessao, pref]);
    const m = resultadosDosDias(c, a, diasDe(2027, 3));
    expect(m.get('2027-03-17')!.estado).toBe('limpo'); // outra quarta
    expect(m.get('2027-03-11')!.estado).toBe('preferencia');
    const sexta = m.get('2027-03-12')!; // sexta, com a Direção: os dois
    expect(sexta.estado).toBe('obrigatorio');
    expect(sexta.novos.map((x) => x.forca)).toEqual(['obrigatoria', 'preferencia']);
  });

  test('dia evitado e dia com descartado do mesmo tipo NÃO bloqueiam (mudar à mão): só levam a nota; outro ano bloqueia', () => {
    const dez = reg(T.extra, '2027-12-20');
    const c = ctx([dez], [umaSessao]);
    const m = resultadosDosDias(c, dez, ['2027-12-25', '2027-12-31', '2028-01-03', '2027-12-22', '2027-12-23'],
      { descartadas: [{ tipo_id: T.extra, data: '2027-12-22' }, { tipo_id: T.direcao, data: '2027-12-23' }] });
    expect(m.get('2027-12-25')).toMatchObject({ estado: 'limpo', avisos: [NOTA_DIA_EVITADO] });
    expect(m.get('2027-12-31')).toMatchObject({ estado: 'limpo', avisos: [NOTA_DIA_EVITADO] });
    expect(m.get('2027-12-22')).toMatchObject({ estado: 'limpo', avisos: [NOTA_DESCARTADO] });
    // descartado de outro tipo: nem nota
    expect(m.get('2027-12-23')).toMatchObject({ estado: 'limpo', avisos: [] });
    expect(m.get('2028-01-03')!.estado).toBe('bloqueado');
    expect(m.get('2028-01-03')!.motivo).toMatch(/mesmo ano/);
  });

  test('a nota não esconde o alerta: dia evitado com outra sessão continua "obrigatorio"', () => {
    const dez = reg(T.extra, '2027-12-20');
    const c = ctx([dez, reg(T.direcao, '2027-12-25')], [umaSessao]);
    expect(resultadoDoDia(c, dez, '2027-12-25')).toMatchObject({ estado: 'obrigatorio', avisos: [NOTA_DIA_EVITADO] });
  });

  test('perto da virada confere também o ano vizinho', () => {
    // Instrutiva em 10/12 e a próxima em 23/01 do ano seguinte, com intervalo mínimo de 30 dias: ir para 28/12 cria o
    // alerta no ano seguinte (é lá que fica a segunda da dupla)
    const inst = reg(T.instrutiva, '2027-12-10');
    const seguinte = reg(T.instrutiva, '2028-01-23');
    const c = ctx([inst, seguinte], [premissa('intervalo', T.instrutiva, { minimo: 30 }, 'preferencia')]);
    const m = resultadosDosDias(c, inst, ['2027-12-01', '2027-12-28']);
    expect(m.get('2027-12-01')!.estado).toBe('limpo');
    const r = m.get('2027-12-28')!;
    expect(r.estado).toBe('preferencia');
    expect(r.novos[0].mensagem).toMatch(/\(em 2028\)$/);
  });

  test('registro que ainda não está no contexto entra na simulação', () => {
    const novo = reg(T.extra, '2027-03-05');
    const r = resultadoDoDia(base, novo, '2027-03-12');
    expect(r.estado).toBe('obrigatorio');
  });
});
