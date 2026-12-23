import { describe, expect, test } from 'vitest';
import { diaDaSemana } from '../../../src/dominio/datas';
import { gerar } from '../../../src/dominio/motor/gerar';
import { alvosDoAlerta, janelaDaBusca, nomeDoRegistro, registroMovivel, sugerirDias } from '../../../src/dominio/motor/sugerirDia';
import type { Alerta, ContextoAno } from '../../../src/dominio/motor/tipos';
import { validar } from '../../../src/dominio/motor/validar';
import type { Registro, TipoRegistro } from '../../../src/dominio/tipos';
import { PREMISSAS, comoRegistros } from './bancoDeTeste';
import { T, ctx, premissa, reg, tipos } from './fixtures';

const REGIONAL: TipoRegistro = { id: 't-regional', codigo: 'regional', nome: 'Regional', categoria: 'evento', cor: '#000', e_sessao: false };
const SESSAO_REGIONAL: TipoRegistro = { id: 't-sreg', codigo: 'regional_sessao', nome: 'Sessão Regional', categoria: 'evento', cor: '#000', e_sessao: true };
const comRegional = (c: ContextoAno): ContextoAno => ({ ...c, tipos: [...tipos, REGIONAL, SESSAO_REGIONAL] });

const umaSessao = premissa('uma_sessao_por_dia', null, {});
const doAlerta = (c: ContextoAno, modelo: string) => validar(c).find((a) => a.premissaId === `p-${modelo}`)!;

/** Move de verdade e confere: o alerta some e não aparece obrigatório novo. */
function confere(c: ContextoAno, a: Alerta, registroId: string, data: string) {
  const antes = new Set(validar(c).map((x) => x.chave));
  const depois = validar({ ...c, registros: c.registros.map((r) => (r.id === registroId ? { ...r, data } : r)) });
  expect(depois.some((x) => x.chave === a.chave)).toBe(false);
  expect(depois.filter((x) => !antes.has(x.chave) && x.forca === 'obrigatoria')).toEqual([]);
}

describe('sugerirDias: duas sessões no mesmo dia', () => {
  // sexta, 24/12/2027: o sábado seguinte (25/12) é dia evitado
  const a = reg(T.extra, '2027-12-24', { status: 'pendente', origem: 'motor', chave_geracao: 'x:1' });
  const b = reg(T.direcao, '2027-12-24');
  const base = ctx([a, b], [umaSessao]);

  test('resolve, sem criar obrigatório, e no máximo 3, as mais perto primeiro', () => {
    const al = doAlerta(base, 'uma_sessao_por_dia');
    const s = sugerirDias(base, al);
    expect(s).toHaveLength(3);
    // mexe na pendente (sugestão do Gerar) antes da confirmada
    expect(s.every((o) => o.registroId === a.id && o.deData === '2027-12-24')).toBe(true);
    expect(s.map((o) => o.data)).toEqual(['2027-12-23', '2027-12-22', '2027-12-26']);
    for (const o of s) { confere(base, al, o.registroId, o.data); expect(o.preferenciasNovas).toEqual([]); }
  });

  test('nunca 01/01, 25/12 ou 31/12', () => {
    const c = ctx([reg(T.extra, '2027-12-30'), reg(T.direcao, '2027-12-30')], [umaSessao]);
    const datas = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'), { maximo: 50 }).map((o) => o.data);
    expect(datas.length).toBeGreaterThan(10);
    for (const d of ['2027-12-25', '2027-12-31', '2027-01-01']) expect(datas).not.toContain(d);
  });

  test('nunca num dia com evento regional nem num dia que já tem outra sessão', () => {
    const regional = reg(REGIONAL.id, '2027-12-23', { origem: 'regional' });
    const outra = reg(T.quad, '2027-12-22');
    const c = comRegional(ctx([a, b, regional, outra], [umaSessao]));
    const datas = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia')).map((o) => o.data);
    expect(datas).toEqual(['2027-12-26', '2027-12-21', '2027-12-27']);
  });

  test('só no dia da semana que a premissa obrigatória do tipo pede', () => {
    const c = ctx([a, b], [umaSessao, premissa('dia_semana', T.extra, { dias: [6] })]);
    const s = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'));
    expect(s.map((o) => o.data)).toEqual(['2027-12-18', '2027-12-11', '2027-12-04']);
    expect(s.every((o) => diaDaSemana(o.data) === 6)).toBe(true);
  });

  test('dia da semana de preferência: a data limpa vem antes; a outra diz qual preferência fica', () => {
    const pref = premissa('dia_semana', T.extra, { dias: [5] }, 'preferencia');
    const c = ctx([a, b], [umaSessao, pref]);
    const s = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'));
    expect(s[0]).toMatchObject({ data: '2027-12-17', preferenciasNovas: [] });
    const todas = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'), { maximo: 100 });
    const comPref = todas.find((o) => o.preferenciasNovas.length > 0)!;
    expect(comPref.preferenciasNovas[0]).toMatch(/deveria ser em sexta/);
    expect(todas.indexOf(comPref)).toBeGreaterThan(todas.findLastIndex((o) => o.preferenciasNovas.length === 0));
  });

  test('sem opção: devolve vazio', () => {
    // a Extra só pode ir para sexta, e não há outra sexta a até 6 dias
    const c = ctx([a, b], [umaSessao, premissa('dia_semana', T.extra, { dias: [5] })]);
    expect(sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'), { janela: 6, somente: a.id })).toEqual([]);
  });

  test('não sai do ano do alerta', () => {
    const c = ctx([reg(T.extra, '2027-01-04'), reg(T.direcao, '2027-01-04')], [umaSessao]);
    expect(janelaDaBusca(c, '2027-01-04')).toEqual({ de: '2027-01-01', ate: '2027-02-18' });
    const datas = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'), { maximo: 100 }).map((o) => o.data);
    expect(datas.every((d) => d > '2027-01-01' && d <= '2027-02-18')).toBe(true);
  });

  test('`somente`: só o registro pedido', () => {
    const s = sugerirDias(base, doAlerta(base, 'uma_sessao_por_dia'), { somente: b.id });
    expect(s.length).toBe(3);
    expect(s.every((o) => o.registroId === b.id)).toBe(true);
  });
});

describe('descartados e ano vizinho', () => {
  const a = reg(T.extra, '2027-12-24', { status: 'pendente', origem: 'motor', chave_geracao: 'x:2' });
  const b = reg(T.direcao, '2027-12-24');

  test('nunca num dia em que o mesmo tipo foi descartado no ano', () => {
    const c = ctx([a, b], [umaSessao]);
    const al = doAlerta(c, 'uma_sessao_por_dia');
    const s = sugerirDias(c, al, { somente: a.id, descartadas: [{ tipo_id: T.extra, data: '2027-12-23' }, { tipo_id: T.quad, data: '2027-12-22' }] });
    expect(s.map((o) => o.data)).toEqual(['2027-12-22', '2027-12-26', '2027-12-21']);
  });

  // Instrutiva em 24/12, com a próxima já em 23/01 do ano seguinte (30 dias) e intervalo mínimo de 30 dias: ir para
  // depois de 24/12 cria o alerta lá em 2028, que a conferência só do ano do alerta não veria
  const inst = reg(T.instrutiva, '2027-12-24', { status: 'pendente', origem: 'motor', chave_geracao: 'x:3' });
  const seguinte = reg(T.instrutiva, '2028-01-23');
  const intervalo = (forca: 'obrigatoria' | 'preferencia') => premissa('intervalo', T.instrutiva, { minimo: 30 }, forca);

  test('obrigatório novo no ano seguinte: o dia não serve', () => {
    const c = ctx([inst, b, seguinte], [umaSessao, intervalo('obrigatoria')]);
    const al = doAlerta(c, 'uma_sessao_por_dia');
    const s = sugerirDias(c, al, { somente: inst.id });
    expect(s.map((o) => o.data)).toEqual(['2027-12-23', '2027-12-22', '2027-12-21']);
    const todas = sugerirDias(c, al, { somente: inst.id, maximo: 100 });
    expect(todas.length).toBeGreaterThan(10);
    expect(todas.every((o) => o.data < '2027-12-24')).toBe(true);
    for (const o of todas) {
      const movido = c.registros.map((r) => (r.id === inst.id ? { ...r, data: o.data } : r));
      const antes = new Set(validar({ ...c, ano: 2028 }).map((x) => x.chave));
      expect(validar({ ...c, ano: 2028, registros: movido }).filter((x) => !antes.has(x.chave) && x.forca === 'obrigatoria')).toEqual([]);
    }
  });

  test('preferência nova no ano seguinte: conta, com o ano no texto', () => {
    const c = ctx([inst, b, seguinte], [umaSessao, intervalo('preferencia')]);
    const todas = sugerirDias(c, doAlerta(c, 'uma_sessao_por_dia'), { somente: inst.id, maximo: 100 });
    const depois = todas.find((o) => o.data === '2027-12-26')!;
    expect(depois.preferenciasNovas).toHaveLength(1);
    expect(depois.preferenciasNovas[0]).toMatch(/^Sessão Instrutiva: 26\/12 e 23\/01 estão a 28 dias .*\(em 2028\)$/);
    // as limpas vêm antes
    expect(todas[0]).toMatchObject({ data: '2027-12-23', preferenciasNovas: [] });
    expect(todas.indexOf(depois)).toBeGreaterThan(todas.findLastIndex((o) => o.preferenciasNovas.length === 0));
  });
});

describe('quais registros mudam de dia', () => {
  const fixas = [
    premissa('data_fixa_anual', T.anual, { datas: [{ dia: 6, mes: 1, nome: 'Reis' }] }),
    premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1, 3] }),
    premissa('recorrencia_mensal', T.casal, { diaSemana: 6, ocorrencias: [5], apenasReservar: true }, 'obrigatoria', 'p-casal'),
  ];
  const c = comRegional(ctx([], fixas));
  const movivel = (r: Registro) => registroMovivel(c, r);

  test('sessões e eventos do núcleo, do Gerar ou à mão, pendentes ou confirmados', () => {
    expect(movivel(reg(T.instrutiva, '2027-03-07', { origem: 'motor', status: 'pendente' }))).toBe(true);
    expect(movivel(reg(T.instrutiva, '2027-03-07', { origem: 'motor', status: 'confirmado' }))).toBe(true);
    expect(movivel(reg(T.casamento, '2027-03-07'))).toBe(true);
    expect(movivel(reg(T.casal, '2027-01-30', { origem: 'motor', status: 'pendente' }))).toBe(true);
  });

  test('não: data fixa, recorrência, calculado, regional, descartado', () => {
    expect(movivel(reg(T.anual, '2027-01-06', { origem: 'motor' }))).toBe(false);
    expect(movivel(reg(T.escala, '2027-01-02', { origem: 'motor' }))).toBe(false);
    expect(movivel(reg(T.lua, '2027-01-02', { origem: 'calculado', status: null }))).toBe(false);
    expect(movivel(reg(REGIONAL.id, '2027-01-02', { origem: 'regional' }))).toBe(false);
    expect(movivel(reg(SESSAO_REGIONAL.id, '2027-01-02'))).toBe(false);
    expect(movivel(reg(T.instrutiva, '2027-01-02', { status: 'descartado' }))).toBe(false);
  });

  test('alerta só com registros que não mudam: sem alvo e sem sugestão', () => {
    const anual = reg(T.anual, '2027-01-02', { origem: 'motor' });
    const escala = reg(T.escala, '2027-01-02', { origem: 'motor' });
    const cc = ctx([anual, escala], [...fixas, umaSessao]);
    const al = doAlerta(cc, 'uma_sessao_por_dia');
    expect(al).toBeTruthy();
    expect(alvosDoAlerta(cc, al)).toEqual([]);
    expect(sugerirDias(cc, al)).toEqual([]);
  });

  test('nome no diálogo', () => {
    expect(nomeDoRegistro('Sessão da Direção')).toBe('a Sessão da Direção');
    expect(nomeDoRegistro('Casamento')).toBe('"Casamento"');
    expect(nomeDoRegistro('')).toBe('o registro');
  });
});

describe('ano gerado do zero com as premissas iniciais', () => {
  const gerado = comoRegistros(gerar(ctx([], PREMISSAS, 2027)).sugestoes);
  // a 2ª Instrutiva puxada para o começo do ano: alertas de intervalo e de primeira do ano
  const inst = gerado.filter((r) => r.tipo_id === T.instrutiva).sort((x, y) => x.data.localeCompare(y.data));
  const c = ctx(gerado.map((r) => (r.id === inst[1].id ? { ...r, data: '2027-01-03' } : r)), PREMISSAS, 2027);

  test('o alerta obrigatório de intervalo ganha um dia que resolve sem obrigatório novo', () => {
    const al = validar(c).find((a) => a.forca === 'obrigatoria' && /56 dias/.test(a.mensagem))!;
    const s = sugerirDias(c, al);
    expect(s.length).toBeGreaterThan(0);
    for (const o of s) { confere(c, al, o.registroId, o.data); expect(diaDaSemana(o.data)).toBe(0); }
  });

  test('desempenho: menos de 300 ms por alerta', () => {
    const alertas = validar(c);
    expect(alertas.length).toBeGreaterThan(3);
    let pior = 0;
    for (const a of alertas) {
      const t = performance.now();
      sugerirDias(c, a);
      pior = Math.max(pior, performance.now() - t);
    }
    // eslint-disable-next-line no-console
    console.info(`sugerirDias: pior alerta em ${pior.toFixed(1)} ms`);
    expect(pior).toBeLessThan(300);
  });

  test('desempenho no pior caso: tipo sem dia da semana obrigatório (91 dias testados)', () => {
    const extra = reg(T.extra, '2027-06-10');
    const outra = reg(T.direcao, '2027-06-10');
    const cc = ctx([...gerado, extra, outra], PREMISSAS, 2027);
    const al = validar(cc).find((a) => a.registrosIds.includes(extra.id) && a.forca === 'obrigatoria')!;
    const t = performance.now();
    const s = sugerirDias(cc, al);
    const ms = performance.now() - t;
    // eslint-disable-next-line no-console
    console.info(`sugerirDias: 91 dias em ${ms.toFixed(1)} ms`);
    expect(s.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(300);
  });
});
