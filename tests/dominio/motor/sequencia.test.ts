import { describe, expect, test } from 'vitest';
import { excecaoLimitada, intervalo, janelaPrimeira, ordemPrimeiras } from '../../../src/dominio/motor/modelos/sequencia';
import { T, ctx, premissa, reg } from './fixtures';

describe('intervalo', () => {
  const p = premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 });
  test('Instrutivas a 49 dias geram alerta com correção', () => {
    const a1 = reg(T.instrutiva, '2027-03-07'); const a2 = reg(T.instrutiva, '2027-04-25');
    const a = intervalo(p, ctx([a2, a1]));
    expect(a).toHaveLength(1);
    expect(a[0].chave).toBe(`${p.id}:${a1.id}:${a2.id}`);
    expect(a[0].registrosIds).toEqual([a1.id, a2.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva: 07/03 e 25/04 estão a 49 dias (esperado 60–80)');
    expect(a[0].correcaoSugerida).toBe('Mover a de 25/04 para 06/05 ou depois');
  });
  test('acima do máximo e par vindo do ano anterior', () => {
    const a = intervalo(p, ctx([reg(T.instrutiva, '2026-12-27'), reg(T.instrutiva, '2027-03-28')]));
    expect(a[0].mensagem).toBe('Sessão Instrutiva: 27/12 e 28/03 estão a 91 dias (esperado 60–80)');
    expect(a[0].correcaoSugerida).toBe('Marcar uma Sessão Instrutiva até 17/03');
  });
  test('par todo no ano anterior não alerta; descartado não conta', () => {
    // par todo em 2026 não alerta o intervalo; o ano de 2027 sem nenhuma Instrutiva sim (rede de segurança)
    expect(intervalo(p, ctx([reg(T.instrutiva, '2026-10-04'), reg(T.instrutiva, '2026-10-11')])).map((a) => a.mensagem))
      .toEqual(['Nenhuma Sessão Instrutiva em 2027']);
    const x = ctx([reg(T.instrutiva, '2027-03-07'), reg(T.instrutiva, '2027-04-25', { status: 'descartado' }), reg(T.instrutiva, '2027-05-09')]);
    expect(intervalo(p, x)).toEqual([]);
  });
  test('só mínimo', () => {
    const so = premissa('intervalo', T.quad, { minimo: 45 });
    expect(intervalo(so, ctx([reg(T.quad, '2027-01-07'), reg(T.quad, '2027-02-04')]))[0].mensagem)
      .toBe('Sessão do Quadro de Mestres: 07/01 e 04/02 estão a 28 dias (esperado pelo menos 45)');
  });
});

describe('janela_primeira', () => {
  const p = premissa('janela_primeira', T.direcao, { de: '01-01', ate: '02-28' });
  test('primeira fora da janela', () => {
    const a = janelaPrimeira(p, ctx([reg(T.direcao, '2027-03-06'), reg(T.direcao, '2027-06-05')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Primeira Sessão da Direção do ano em 06/03: esperada entre 01/01 e 28/02']);
  });
  test('dentro da janela ou sem ocorrência: nada', () => {
    expect(janelaPrimeira(p, ctx([reg(T.direcao, '2027-02-06')]))).toEqual([]);
    expect(janelaPrimeira({ ...p, forca: 'preferencia' }, ctx([]))).toEqual([]);
  });
  test('janela obrigatória e nenhuma ocorrência no ano: avisa que o ano ficou sem o tipo', () => {
    const p = premissa('janela_primeira', T.direcao, { de: '01-01', ate: '02-28' });
    const a = janelaPrimeira(p, ctx([reg(T.direcao, '2026-12-29')]));
    expect(a).toHaveLength(1);
    expect(a[0].forca).toBe('obrigatoria');
    expect(a[0].mensagem).toBe('Nenhuma Sessão da Direção em 2027: a primeira deveria ser entre 01/01 e 28/02');
  });
});

describe('ordem_primeiras', () => {
  test('Quadro de Mestres → Direção → Caráter Instrutivo', () => {
    const p = premissa('ordem_primeiras', null, { sequencia: [T.quad, T.direcao, T.ci] });
    const q = reg(T.quad, '2027-01-07'); const d = reg(T.direcao, '2027-02-06'); const c = reg(T.ci, '2027-01-29');
    const a = ordemPrimeiras(p, ctx([q, d, c]));
    expect(a).toHaveLength(1);
    expect(a[0].registrosIds).toEqual([d.id, c.id]);
    expect(a[0].mensagem).toBe('A primeira Sessão de Caráter Instrutivo (29/01) deveria vir depois da primeira Sessão da Direção (06/02)');
  });
  test('intervalo entre primeiras e tipo ausente', () => {
    const p = premissa('ordem_primeiras', null, { sequencia: [T.ci, T.instrutiva], intervaloMin: 14, intervaloMax: 31 });
    const a = ordemPrimeiras(p, ctx([reg(T.ci, '2027-02-27'), reg(T.instrutiva, '2027-03-07')]));
    expect(a[0].mensagem).toBe('A primeira Sessão Instrutiva (07/03) está a 8 dias da primeira Sessão de Caráter Instrutivo (esperado 14–31)');
    expect(ordemPrimeiras({ ...p, forca: 'preferencia' }, ctx([reg(T.instrutiva, '2027-03-07')]))).toEqual([]);
  });
  test('ordem obrigatória com um tipo ausente no ano: avisa a falta', () => {
    const p = premissa('ordem_primeiras', null, { sequencia: [T.ci, T.instrutiva] });
    const a = ordemPrimeiras(p, ctx([reg(T.instrutiva, '2027-03-07')]));
    expect(a.map((x) => x.mensagem)).toEqual(['Nenhuma Sessão de Caráter Instrutivo em 2027']);
    // sequência inteira vazia também avisa (antes calava: o ano podia ficar sem nenhuma sem alerta)
    expect(ordemPrimeiras(p, ctx([])).map((x) => x.mensagem))
      .toEqual(['Nenhuma Sessão de Caráter Instrutivo em 2027', 'Nenhuma Sessão Instrutiva em 2027']);
  });
});

describe('excecao_limitada', () => {
  const p = premissa('excecao_limitada', T.instrutiva, { tiposSituacao: [T.escala], maximoPorAno: 1 }, 'preferencia');
  test('duas Instrutivas logo após Escala passam do limite', () => {
    const i1 = reg(T.instrutiva, '2027-01-03'); const i2 = reg(T.instrutiva, '2027-01-17');
    const x = ctx([reg(T.escala, '2027-01-02'), reg(T.escala, '2027-01-16'), i1, i2, reg(T.instrutiva, '2027-01-24')]);
    const a = excecaoLimitada(p, x);
    expect(a).toHaveLength(1);
    expect(a[0].forca).toBe('preferencia');
    expect(a[0].registrosIds).toEqual([i1.id, i2.id]);
    expect(a[0].mensagem).toBe('Sessão Instrutiva logo após Sessão de Escala: 2 vezes no ano (máximo 1): 03/01, 17/01');
  });
  test('uma vez só: nada', () => {
    expect(excecaoLimitada(p, ctx([reg(T.escala, '2027-01-02'), reg(T.instrutiva, '2027-01-03')]))).toEqual([]);
  });
});
