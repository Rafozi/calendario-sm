/**
 * Premissa "evento regional no mesmo dia de uma sessão do núcleo" (fase 5): o validador, e o Gerar evitando o dia.
 * Datas e títulos fictícios.
 */
import { describe, expect, it } from 'vitest';
import { gerar } from '../../../src/dominio/motor/gerar';
import { MODELO_INFO, MODELOS_SEM_EXCLUIR, MODELOS_UNICOS, rascunhoNovo, validarRascunho } from '../../../src/dominio/motor/formulario';
import { alertasDaMudanca, validar } from '../../../src/dominio/motor/validar';
import type { ContextoAno, Premissa } from '../../../src/dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../../../src/dominio/tipos';
import { T, premissa, reg, tipos as tiposBase } from './fixtures';

const REGIONAL = 't-regional';
const REGIONAL_INFO = 't-regional-info';
const REGIONAL_SESSAO = 't-regional-sessao';
const tipos: TipoRegistro[] = [
  ...tiposBase,
  { id: REGIONAL, codigo: 'regional', nome: 'Regional', categoria: 'evento', cor: '#7c3aed', e_sessao: false },
  { id: REGIONAL_INFO, codigo: 'regional_info', nome: 'Informação Regional', categoria: 'informacao', cor: '#7c3aed', e_sessao: false },
  { id: REGIONAL_SESSAO, codigo: 'regional_sessao', nome: 'Sessão Regional', categoria: 'evento', cor: '#5a1ea6', e_sessao: false },
];
const regra = premissa('evento_regional', null, {}, 'obrigatoria', 'p-regional');
const ctx = (registros: Registro[], premissas: Premissa[] = [regra], ano = 2027): ContextoAno => ({ ano, premissas, tipos, registros });

/** Evento regional importado (fictício). */
const evento = (data: string, extra: Partial<Registro> = {}) =>
  reg(REGIONAL, data, { origem: 'regional', titulo: 'Encontro de exemplo', ...extra });
/** Informação regional importada: sem status, como o banco grava. */
const informacao = (data: string) => reg(REGIONAL_INFO, data, { origem: 'regional', status: null, titulo: 'Aniversário do Núcleo Exemplo' });

describe('validar: evento regional no mesmo dia de uma sessão', () => {
  it('acusa a sessão do núcleo no dia de um evento regional, com os dois registros', () => {
    const sessao = reg(T.instrutiva, '2027-03-07');
    const ev = evento('2027-03-07');
    const alertas = validar(ctx([sessao, ev]));
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ forca: 'obrigatoria', premissaId: 'p-regional', registrosIds: [sessao.id, ev.id] });
    expect(alertas[0].mensagem).toBe('Sessão Instrutiva em 07/03: mesmo dia do evento regional "Encontro de exemplo"');
  });

  it('um alerta por sessão; dois eventos no dia aparecem na mesma mensagem', () => {
    const a = reg(T.escala, '2027-03-06'); const b = reg(T.casal, '2027-03-06');
    const alertas = validar(ctx([a, b, evento('2027-03-06', { titulo: 'Um' }), evento('2027-03-06', { titulo: 'Dois' })]));
    expect(alertas).toHaveLength(2);
    expect(alertas[0].mensagem).toContain('mesmo dia de 2 eventos regionais ("Um", "Dois")');
  });

  it('informação regional nunca conta', () => {
    expect(validar(ctx([reg(T.escala, '2027-03-06'), informacao('2027-03-06')]))).toEqual([]);
  });

  it('evento que não é sessão (Casamento) no dia do evento regional não gera alerta', () => {
    expect(validar(ctx([reg(T.casamento, '2027-03-06'), evento('2027-03-06')]))).toEqual([]);
  });

  it('sessão descartada, evento descartado e dias diferentes não geram alerta', () => {
    expect(validar(ctx([reg(T.escala, '2027-03-06', { status: 'descartado' }), evento('2027-03-06')]))).toEqual([]);
    expect(validar(ctx([reg(T.escala, '2027-03-06'), evento('2027-03-06', { status: 'descartado' })]))).toEqual([]);
    expect(validar(ctx([reg(T.escala, '2027-03-06'), evento('2027-03-07')]))).toEqual([]);
  });

  it('o tipo "Regional" lançado à mão também conta; só as sessões do ano pedido aparecem', () => {
    const manual = reg(REGIONAL, '2027-03-06', { origem: 'manual' });
    expect(validar(ctx([reg(T.escala, '2027-03-06'), manual]))).toHaveLength(1);
    expect(validar(ctx([reg(T.escala, '2028-03-04'), evento('2028-03-04')], [regra], 2027))).toEqual([]);
  });

  it('a "Sessão Regional" vale como evento regional, importada ou lançada à mão, e não é sessão do núcleo', () => {
    const importada = reg(REGIONAL_SESSAO, '2027-03-06', { origem: 'regional', titulo: 'Sessão regional de exemplo' });
    const aMao = reg(REGIONAL_SESSAO, '2027-03-13', { origem: 'manual', titulo: 'Sessão regional à mão' });
    const alertas = validar(ctx([reg(T.escala, '2027-03-06'), importada, reg(T.instrutiva, '2027-03-13'), aMao]));
    expect(alertas.map((a) => a.mensagem)).toEqual([
      'Sessão de Escala em 06/03: mesmo dia do evento regional "Sessão regional de exemplo"',
      'Sessão Instrutiva em 13/03: mesmo dia do evento regional "Sessão regional à mão"']);
    // duas sessões regionais no mesmo dia, ou sessão regional com evento regional: nenhuma é sessão do núcleo, não há alerta
    const umaPorDia = premissa('uma_sessao_por_dia', null, {}, 'obrigatoria', 'p-uma');
    expect(validar(ctx([importada, reg(REGIONAL_SESSAO, '2027-03-06', { origem: 'manual' }), evento('2027-03-06')], [regra, umaPorDia]))).toEqual([]);
  });

  it('desligada não gera alerta; como preferência vira aviso', () => {
    const registros = [reg(T.escala, '2027-03-06'), evento('2027-03-06')];
    expect(validar(ctx(registros, [{ ...regra, ativa: false }]))).toEqual([]);
    expect(validar(ctx(registros, [{ ...regra, forca: 'preferencia' }]))[0].forca).toBe('preferencia');
  });

  it('criar uma sessão no dia do evento, ou mover o evento para o dia de uma sessão, é alerta novo', () => {
    const ev = evento('2027-03-07');
    const base = { premissas: [regra], tipos, registros: [ev, reg(T.escala, '2027-03-20')] };
    const criar = alertasDaMudanca(base, { id: null, tipo_id: T.instrutiva, data: '2027-03-07', hora: null, status: 'confirmado' }, [2027]);
    expect(criar.novos).toHaveLength(1);
    const mover = alertasDaMudanca(base, { id: ev.id, tipo_id: REGIONAL, data: '2027-03-20', hora: null, status: 'confirmado' }, [2027]);
    expect(mover.novos).toHaveLength(1);
    expect(mover.novos[0].mensagem).toContain('Sessão de Escala em 20/03');
  });
});

describe('formulário da premissa', () => {
  it('o modelo não pede tipo nem campos, não aparece em "Nova premissa" e não pode ser excluído', () => {
    expect(MODELO_INFO.evento_regional.campos).toEqual([]);
    expect(validarRascunho({ ...rascunhoNovo('evento_regional'), descricao: 'Evento regional no mesmo dia de uma sessão do núcleo' }, [])).toEqual([]);
    expect(MODELOS_UNICOS.has('evento_regional')).toBe(true);
    expect(MODELOS_SEM_EXCLUIR.has('evento_regional')).toBe(true);
    expect(MODELOS_SEM_EXCLUIR.has('uma_sessao_por_dia')).toBe(true);
  });
});

describe('Gerar: evita o dia de um evento regional', () => {
  // Extra irmandade: 1 por ano, em qualquer dia. Sem nada no caminho, o Gerar escolhe 02/01 (01/01 é dia evitado).
  const extra = premissa('frequencia_minima', T.extra, { quantidade: 1, periodo: 'ano' }, 'obrigatoria', 'p-extra');
  const dataDaExtra = (registros: Registro[], premissas: Premissa[]) =>
    gerar(ctx(registros, premissas)).sugestoes.find((s) => s.tipoId === T.extra)?.data;

  it('sem evento regional a sessão sai em 02/01; com evento em 02/01 ela vai para 03/01', () => {
    expect(dataDaExtra([], [extra, regra])).toBe('2027-01-02');
    expect(dataDaExtra([evento('2027-01-02')], [extra, regra])).toBe('2027-01-03');
  });

  it('sessão regional no dia, importada ou lançada à mão, também empurra a sugestão', () => {
    expect(dataDaExtra([reg(REGIONAL_SESSAO, '2027-01-02', { origem: 'regional' })], [extra, regra])).toBe('2027-01-03');
    expect(dataDaExtra([reg(REGIONAL_SESSAO, '2027-01-02', { origem: 'manual' })], [extra, regra])).toBe('2027-01-03');
  });

  it('informação regional não muda a data; com a premissa desligada o evento também não', () => {
    expect(dataDaExtra([informacao('2027-01-02')], [extra, regra])).toBe('2027-01-02');
    expect(dataDaExtra([evento('2027-01-02')], [extra, { ...regra, ativa: false }])).toBe('2027-01-02');
    expect(dataDaExtra([evento('2027-01-02')], [extra])).toBe('2027-01-02');
  });

  it('a sugestão que escapa do evento não nasce com alerta da premissa', () => {
    const r = gerar(ctx([evento('2027-01-02')], [extra, regra]));
    expect(r.alertas.filter((a) => a.premissaId === 'p-regional')).toEqual([]);
    expect(r.naoSugeridas).toEqual([]);
  });

  it('Escala (1º sábado) e Escala Anual (data fixa) nascem no dia do evento e ganham o alerta', () => {
    const escala = premissa('recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1], meses: [2] }, 'obrigatoria', 'p-escala');
    const anual = premissa('data_fixa_anual', T.anual, { datas: [{ dia: 10, mes: 2, nome: 'Data fixa de exemplo' }] }, 'obrigatoria', 'p-anual');
    const r = gerar(ctx([evento('2027-02-06'), evento('2027-02-10')], [escala, anual, regra]));
    expect(r.sugestoes.map((s) => `${s.tipoId}:${s.data}:${s.status}`).sort())
      .toEqual([`${T.anual}:2027-02-10:confirmado`, `${T.escala}:2027-02-06:confirmado`]);
    const doRegional = r.alertas.filter((a) => a.premissaId === 'p-regional');
    expect(doRegional).toHaveLength(2);
    expect(doRegional.map((a) => a.mensagem).join(' | ')).toMatch(/Sessão de Escala em 06\/02.*Sessão de Escala Anual em 10\/02/);
  });

  it('cadeia de intervalos (Instrutiva aos domingos): o domingo com evento regional é pulado', () => {
    const premissas = [
      premissa('janela_primeira', T.instrutiva, { de: '03-01', ate: '03-14' }, 'obrigatoria', 'p-janela'),
      premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 }, 'obrigatoria', 'p-intervalo'),
      premissa('dia_semana', T.instrutiva, { dias: [0] }, 'obrigatoria', 'p-domingo'),
    ];
    const sem = gerar(ctx([], [...premissas, regra])).sugestoes.filter((s) => s.tipoId === T.instrutiva).map((s) => s.data);
    expect(sem.length).toBeGreaterThan(1);
    const com = gerar(ctx([evento(sem[0])], [...premissas, regra]));
    const datas = com.sugestoes.filter((s) => s.tipoId === T.instrutiva).map((s) => s.data);
    expect(datas).not.toContain(sem[0]);
    expect(datas.length).toBeGreaterThan(1);
    expect(com.alertas.filter((a) => a.premissaId === 'p-regional')).toEqual([]);
  });
});
