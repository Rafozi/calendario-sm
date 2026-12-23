import { describe, expect, test } from 'vitest';
import { diaDaSemana, diferencaDias, somarDias } from '../../../src/dominio/datas';
import { aplicarConversoes, gerar, type Sugestao } from '../../../src/dominio/motor/gerar';
import type { Registro } from '../../../src/dominio/tipos';
import { T, ctx, premissa, reg } from './fixtures';
import { premissasIniciais } from './premissasIniciais';

const comoRegistros = (s: Sugestao[]): Registro[] => s.map((x) => ({
  id: `db:${x.chaveGeracao}`, tipo_id: x.tipoId, data: x.data, hora: null, titulo: x.titulo, descricao: x.motivo,
  status: 'pendente', origem: 'motor', chave_geracao: x.chaveGeracao, atualizado_em: '',
}));
const r2027 = gerar(ctx([], premissasIniciais()));
const doTipo = (tipo: string) => r2027.sugestoes.filter((s) => s.tipoId === tipo).map((s) => s.data).sort();

describe('gerar 2027 do zero com as premissas iniciais', () => {
  test('nenhum alerta obrigatório na conferência final e nada deixou de ser sugerido', () => {
    expect(r2027.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
    expect(r2027.naoSugeridas).toEqual([]);
  });

  test('Escala em todo 1º e 3º sábado, inclusive no dia da Transmissão', () => {
    const escalas = doTipo(T.escala);
    expect(escalas).toHaveLength(24);
    expect(escalas.every((d) => diaDaSemana(d) === 6)).toBe(true);
    expect(escalas).toContain('2027-01-02');
    expect(escalas).toContain('2027-03-20');
  });

  test('Transmissão nos meses ímpares: fica com a Escala de 20/03 e cria extra em 23/01', () => {
    expect(doTipo(T.transmissao)).toEqual(['2027-01-23', '2027-03-20', '2027-05-22', '2027-07-24', '2027-09-25', '2027-11-20']);
    const jan = r2027.sugestoes.find((s) => s.tipoId === T.transmissao && s.data === '2027-01-23')!;
    expect(jan.motivo).toContain('extra');
  });

  test('no dia de Escala ficam as duas: a Escala confirmada e a Transmissão a confirmar; a extra nasce confirmada', () => {
    const doDia = (data: string) => r2027.sugestoes.filter((s) => s.data === data).map((s) => [s.tipoId, s.titulo, s.status]);
    for (const data of ['2027-03-20', '2027-11-20']) {
      expect(doDia(data).sort()).toEqual([
        [T.escala, 'Sessão de Escala', 'confirmado'], [T.transmissao, 'Transmissão da Assistência', 'pendente']]);
    }
    for (const data of ['2027-01-23', '2027-05-22', '2027-07-24', '2027-09-25']) {
      expect(doDia(data)).toEqual([[T.transmissao, 'Transmissão da Assistência', 'confirmado']]);
    }
    expect(r2027.conversoes).toEqual([]);
    // as duas no mesmo dia não são um alerta
    expect(r2027.alertas.filter((a) => /20\/03|20\/11/.test(a.mensagem))).toEqual([]);
  });

  test('Escalas Anuais com nome e Casal reservado em todo 5º sábado', () => {
    const reis = r2027.sugestoes.find((s) => s.tipoId === T.anual && s.data === '2027-01-06')!;
    expect(reis.titulo).toBe('Sessão de Reis');
    expect(doTipo(T.anual)).toHaveLength(8);
    expect(doTipo(T.casal)).toEqual(['2027-01-30', '2027-05-29', '2027-07-31', '2027-10-30']);
    expect(r2027.sugestoes.filter((s) => s.tipoId === T.casal).every((s) => s.titulo.endsWith('(reserva)'))).toBe(true);
  });

  test('Escalas, Escalas Anuais e Transmissões nascem confirmadas; reservas e flexíveis ficam pendentes', () => {
    const status = (tipo: string) => new Set(r2027.sugestoes.filter((s) => s.tipoId === tipo).map((s) => s.status));
    expect(status(T.escala)).toEqual(new Set(['confirmado']));
    expect(status(T.anual)).toEqual(new Set(['confirmado']));
    expect(status(T.casal)).toEqual(new Set(['pendente']));
    expect(status(T.transmissao)).toEqual(new Set(['confirmado', 'pendente'])); // pendente só no dia de Escala
    expect(status(T.instrutiva)).toEqual(new Set(['pendente']));
  });

  test('Instrutivas aos domingos, de 60 a 80 dias entre uma e outra', () => {
    const inst = doTipo(T.instrutiva);
    expect(inst.length).toBeGreaterThanOrEqual(4);
    expect(inst.every((d) => diaDaSemana(d) === 0)).toBe(true);
    for (let i = 1; i < inst.length; i++) {
      const d = diferencaDias(inst[i - 1], inst[i]);
      expect(d).toBeGreaterThanOrEqual(60);
      expect(d).toBeLessThanOrEqual(80);
    }
  });

  test('primeiras do ano na ordem Quadro de Mestres → Direção → Caráter Instrutivo', () => {
    const [q] = doTipo(T.quad); const [d] = doTipo(T.direcao); const [c] = doTipo(T.ci);
    expect(q < d && d < c).toBe(true);
    expect(d <= '2027-02-28').toBe(true);
  });

  test('toda sugestão traz chave, premissa e motivo legível', () => {
    for (const s of r2027.sugestoes) {
      expect(s.chaveGeracao).toBeTruthy();
      expect(s.premissaId).toMatch(/^seed-/);
      expect(s.motivo.length).toBeGreaterThan(10);
    }
    const inst = r2027.sugestoes.find((s) => s.tipoId === T.instrutiva && s.data === doTipo(T.instrutiva)[1])!;
    expect(inst.motivo).toMatch(/^Sessão Instrutiva em dom, \d{2}\/\d{2}: domingo, \d+ dias da anterior/);
  });
});

describe('gerar de novo', () => {
  test('com as sugestões já gravadas não sugere nada', () => {
    expect(gerar(ctx(comoRegistros(r2027.sugestoes), premissasIniciais())).sugestoes).toEqual([]);
  });

  test('chave já usada (ex.: registro descartado) não é sugerida de novo', () => {
    const chave = r2027.sugestoes.find((s) => s.tipoId === T.escala && s.data === '2027-01-02')!.chaveGeracao;
    const r = gerar(ctx([], premissasIniciais()), new Set([chave]));
    expect(r.sugestoes.some((s) => s.chaveGeracao === chave)).toBe(false);
    expect(r.sugestoes.filter((s) => s.tipoId === T.escala)).toHaveLength(23);
  });

  test('respeita uma Instrutiva movida e calcula a próxima a partir dela', () => {
    const regs = comoRegistros(r2027.sugestoes.filter((s) => s.tipoId !== T.instrutiva));
    const primeira = r2027.sugestoes.find((s) => s.tipoId === T.instrutiva)!;
    regs.push({ ...comoRegistros([primeira])[0], data: '2027-03-28', status: 'confirmado' });
    const r = gerar(ctx(regs, premissasIniciais()));
    const novas = r.sugestoes.filter((s) => s.tipoId === T.instrutiva);
    expect(novas.some((s) => s.chaveGeracao === primeira.chaveGeracao)).toBe(false);
    expect(diferencaDias('2027-03-28', novas[0].data)).toBeGreaterThanOrEqual(60);
  });

  test('não duplica sessão manual já existente na data fixa', () => {
    const r = gerar(ctx([reg(T.escala, '2027-01-02')], premissasIniciais()));
    expect(r.sugestoes.some((s) => s.tipoId === T.escala && s.data === '2027-01-02')).toBe(false);
  });
});

describe('Escala Anual num sábado de Escala', () => {
  test.each([[2029, '2029-01-06'], [2031, '2031-11-01']])('em %i fica só a Escala Anual de %s', (ano, data) => {
    const r = gerar(ctx([], premissasIniciais(), ano));
    const noDia = r.sugestoes.filter((s) => s.data === data);
    expect(noDia.map((s) => s.tipoId)).toEqual([T.anual]);
    expect(noDia[0].status).toBe('confirmado');
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
  });

  test('de 2026 a 2032 nenhuma Escala cai no dia de uma Escala Anual', () => {
    for (let ano = 2026; ano <= 2032; ano++) {
      const s = gerar(ctx([], premissasIniciais(), ano)).sugestoes;
      const anuais = new Set(s.filter((x) => x.tipoId === T.anual).map((x) => x.data));
      expect(s.filter((x) => x.tipoId === T.escala && anuais.has(x.data))).toEqual([]);
    }
  });
});

describe('Quadro de Mestres no dia de uma Escala Anual', () => {
  test('de 2026 a 2032 o Quadro de Mestres muda de dia e continua numa quinta', () => {
    for (let ano = 2026; ano <= 2032; ano++) {
      const r = gerar(ctx([], premissasIniciais(), ano));
      const anuais = new Set(r.sugestoes.filter((x) => x.tipoId === T.anual).map((x) => x.data));
      const quad = r.sugestoes.filter((x) => x.tipoId === T.quad);
      expect(quad.length).toBeGreaterThan(0);
      expect(quad.filter((x) => anuais.has(x.data))).toEqual([]);
      expect(quad.every((x) => diaDaSemana(x.data) === 4)).toBe(true);
      expect(r.naoSugeridas.filter((a) => a.mensagem.includes('Quadro'))).toEqual([]);
    }
  });
});

describe('Transmissão no dia de uma Escala Anual', () => {
  test('em julho de 2028 a Transmissão sai de 22/07 e fica com a Escala de 15/07', () => {
    const r = gerar(ctx([], premissasIniciais(), 2028));
    const julho = r.sugestoes.filter((s) => s.data.startsWith('2028-07'));
    expect(julho.filter((s) => s.tipoId === T.transmissao).map((s) => s.data)).toEqual(['2028-07-15']);
    expect(julho.filter((s) => s.tipoId === T.escala).map((s) => s.data)).toEqual(['2028-07-01', '2028-07-15']);
    expect(julho.filter((s) => s.data === '2028-07-22').map((s) => s.tipoId)).toEqual([T.anual]);
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria' && /julho|Transmiss|Escala/.test(a.mensagem))).toEqual([]);
  });

  test('sem a premissa de dia livre da Transmissão, ela fica em 22/07/2028 junto com a Escala Anual', () => {
    const premissas = premissasIniciais().filter((p) => !(p.modelo === 'condicao_livre' && p.tipo_alvo_id === T.transmissao));
    const s = gerar(ctx([], premissas, 2028)).sugestoes.filter((x) => x.data === '2028-07-22');
    expect(s.map((x) => x.tipoId).sort()).toEqual([T.anual, T.transmissao].sort());
  });

  test('de 2026 a 2032 nenhuma Transmissão cai no dia de uma Escala Anual e todo mês ímpar tem uma', () => {
    for (let ano = 2026; ano <= 2032; ano++) {
      const s = gerar(ctx([], premissasIniciais(), ano)).sugestoes;
      const anuais = new Set(s.filter((x) => x.tipoId === T.anual).map((x) => x.data));
      const trans = s.filter((x) => x.tipoId === T.transmissao);
      expect(trans.filter((x) => anuais.has(x.data))).toEqual([]);
      expect(new Set(trans.map((x) => Number(x.data.slice(5, 7))))).toEqual(new Set([1, 3, 5, 7, 9, 11]));
    }
  });
});

describe('Instrutiva no dia de uma Escala Anual', () => {
  test('de 2026 a 2032 a Instrutiva muda de dia, continua no domingo e nada deixa de ser sugerido', () => {
    for (let ano = 2026; ano <= 2032; ano++) {
      const r = gerar(ctx([], premissasIniciais(), ano));
      const anuais = new Set(r.sugestoes.filter((x) => x.tipoId === T.anual).map((x) => x.data));
      const inst = r.sugestoes.filter((x) => x.tipoId === T.instrutiva);
      expect(inst.length).toBeGreaterThan(0);
      expect(inst.filter((x) => anuais.has(x.data))).toEqual([]);
      expect(inst.every((x) => diaDaSemana(x.data) === 0)).toBe(true);
      expect(r.naoSugeridas.filter((a) => a.mensagem.includes('Instrutiva'))).toEqual([]);
    }
  });
});

describe('premissa desejável no Gerar', () => {
  const p = (forca: 'preferencia' | 'desejavel') => [
    premissa('frequencia_minima', T.extra, { quantidade: 1, periodo: 'ano' }, 'obrigatoria', 'freq'),
    premissa('dia_semana', T.extra, { dias: [4] }, forca, 'dia'),
  ];
  test('serve de desempate: escolhe a quinta, sem ressalva no motivo e sem alerta', () => {
    const r = gerar(ctx([], p('desejavel')));
    expect(r.sugestoes.map((s) => s.data)).toEqual(['2027-01-07']);
    expect(r.sugestoes[0].motivo).toContain('atende todas as preferências');
    expect(r.alertas).toEqual([]);
  });
  test('quando não dá para atender, não aparece como alerta', () => {
    const regs = Array.from({ length: 53 }, (_, i) => reg(T.escala, somarDias('2027-01-07', 7 * i)))
      .filter((x) => x.data.startsWith('2027'));
    const r = gerar(ctx(regs, [...p('desejavel'), premissa('condicao_livre', T.extra, { exige: 'proprio_dia' }, 'obrigatoria', 'livre')]));
    expect(r.sugestoes).toHaveLength(1);
    expect(diaDaSemana(r.sugestoes[0].data)).not.toBe(4);
    expect(r.alertas).toEqual([]);
  });
});

describe('decisões de 20/12/2026 e casos que faltavam na auditoria', () => {
  test('Transmissão extra (sem Escala na janela) nasce confirmada; no dia de Escala, a confirmar', () => {
    const r = gerar(ctx([], premissasIniciais(), 2028));
    const transmissoes = r.sugestoes.filter((s) => s.tipoId === T.transmissao);
    expect(transmissoes.length).toBeGreaterThan(0);
    expect(transmissoes.some((s) => s.motivo.includes('extra'))).toBe(true);
    for (const s of transmissoes) expect(s.status, s.data).toBe(s.motivo.includes('extra') ? 'confirmado' : 'pendente');
  });

  test('data fixa em 29/02: 28/02 em ano não bissexto, 29/02 em ano bissexto, sem quebrar o Gerar', () => {
    const p = [premissa('data_fixa_anual', T.anual, { datas: [{ dia: 29, mes: 2, nome: 'Bissexta' }] })];
    const em = (ano: number) => gerar(ctx([], p, ano));
    expect(em(2027).sugestoes.map((s) => s.data)).toEqual(['2027-02-28']);
    expect(em(2028).sugestoes.map((s) => s.data)).toEqual(['2028-02-29']);
    expect(em(2027).alertas).toEqual([]);
    expect(em(2028).alertas).toEqual([]);
  });

  test('descartado no ano não volta no mesmo ano; no ano seguinte é sugerido de novo', () => {
    const p = [premissa('data_fixa_anual', T.anual, { datas: [{ dia: 6, mes: 1, nome: 'Sessão de Reis' }] }, 'preferencia')];
    const primeira = gerar(ctx([], p, 2027)).sugestoes[0];
    const descartado = reg(T.anual, primeira.data, { status: 'descartado', origem: 'motor', chave_geracao: primeira.chaveGeracao });
    const chaves = new Set([primeira.chaveGeracao]);
    expect(gerar(ctx([descartado], p, 2027), chaves).sugestoes).toEqual([]);
    expect(gerar(ctx([descartado], p, 2028), chaves).sugestoes.map((s) => s.data)).toEqual(['2028-01-06']);
  });

  test('intervalo atravessando o ano: a primeira Instrutiva do ano respeita a distância da de dezembro', () => {
    const p = [
      premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 }, 'obrigatoria', 'int'),
      premissa('dia_semana', T.instrutiva, { dias: [0] }, 'obrigatoria', 'dom'),
    ];
    const dezembro = reg(T.instrutiva, '2027-12-19');
    const r = gerar(ctx([dezembro], p, 2028));
    const datas = r.sugestoes.map((s) => s.data).sort();
    expect(datas.length).toBeGreaterThan(0);
    const d = diferencaDias('2027-12-19', datas[0]);
    expect(d).toBeGreaterThanOrEqual(60);
    expect(d).toBeLessThanOrEqual(80);
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
  });

  test('premissa com parâmetros malformados não derruba o Gerar nem o validar: vira aviso', () => {
    const quebrada = premissa('recorrencia_mensal', T.escala, { diaSemana: 6 }, 'obrigatoria', 'quebrada'); // sem ocorrencias
    const intervaloQuebrado = premissa('intervalo', T.instrutiva, { minimo: 'x' }, 'obrigatoria', 'int-quebrado');
    const boa = premissa('data_fixa_anual', T.anual, { datas: [{ dia: 6, mes: 1, nome: 'Reis' }] }, 'obrigatoria', 'boa');
    const r = gerar(ctx([], [quebrada, intervaloQuebrado, boa]));
    expect(r.sugestoes.map((s) => s.data)).toContain('2027-01-06');
    expect(r.naoSugeridas.some((a) => a.premissaId === 'quebrada' && a.mensagem.includes('problema'))).toBe(true);
    expect(r.alertas.some((a) => a.premissaId === 'quebrada' && a.forca === 'obrigatoria')).toBe(true);
  });

  test('premissa de um tipo apagado: não sugere registro com tipo inexistente', () => {
    const orfa = premissa('data_fixa_anual', 't-apagado', { datas: [{ dia: 6, mes: 1, nome: 'X' }] }, 'obrigatoria', 'orfa');
    const r = gerar(ctx([], [orfa]));
    expect(r.sugestoes).toEqual([]);
    expect(r.naoSugeridas.map((a) => a.premissaId)).toEqual(['orfa']);
  });
});

describe('Gerar ano após ano (auditoria 2)', () => {
  // como no app: cada ano é gerado com os registros do ano anterior e do seguinte (useContextoAnos) e as sugestões
  // são gravadas antes de gerar o próximo ano
  const banco: Registro[] = [];
  const porAno = new Map<number, ReturnType<typeof gerar>>();
  for (let ano = 2026; ano <= 2045; ano++) {
    const registros = banco.filter((r) => r.data >= `${ano - 1}-01-01` && r.data <= `${ano + 1}-12-31`);
    const r = gerar(ctx(registros, premissasIniciais(), ano), new Set(banco.map((x) => x.chave_geracao!)));
    porAno.set(ano, r);
    banco.push(...comoRegistros(r.sugestoes));
  }
  const sessoes = new Set([T.escala, T.transmissao, T.anual, T.casal, T.instrutiva, T.ci, T.direcao, T.quad, T.extra]);

  test('todo ano de 2026 a 2045 tem de 4 a 5 Direções, sempre numa sexta ou sábado', () => {
    for (let ano = 2026; ano <= 2045; ano++) {
      const direcoes = banco.filter((r) => r.tipo_id === T.direcao && r.data.startsWith(`${ano}-`));
      expect(direcoes.length, `Direções em ${ano}`).toBeGreaterThanOrEqual(4);
      expect(direcoes.length, `Direções em ${ano}`).toBeLessThanOrEqual(5);
      for (const d of direcoes) expect([5, 6], d.data).toContain(diaDaSemana(d.data));
    }
  });

  test('nada deixa de ser sugerido e nenhum dia tem duas sessões, fora a Escala com a Transmissão a confirmar', () => {
    for (const [ano, r] of porAno) expect(r.naoSugeridas, `não sugeridas em ${ano}`).toEqual([]);
    const porDia = new Map<string, string[]>();
    for (const r of banco.filter((x) => sessoes.has(x.tipo_id))) porDia.set(r.data, [...(porDia.get(r.data) ?? []), r.tipo_id]);
    expect([...porDia].filter(([, tipos]) => tipos.length > 1 && tipos.slice().sort().join() !== [T.escala, T.transmissao].sort().join())).toEqual([]);
  });

  test('a primeira Direção do ano pode ficar a menos de 75 dias da última do ano anterior', () => {
    const p = premissasIniciais();
    const r = gerar(ctx([reg(T.quad, '2029-01-04'), reg(T.direcao, '2028-12-29')], p, 2029));
    const primeira = r.sugestoes.filter((s) => s.tipoId === T.direcao).map((s) => s.data).sort()[0];
    expect(primeira >= '2029-01-01' && primeira <= '2029-02-28').toBe(true);
    expect(r.naoSugeridas).toEqual([]);
  });

  test('intervalo de preferência não bloqueia; o de obrigatória também não esvazia o ano: fica a data menos ruim, com o alerta', () => {
    const p = (forca: 'obrigatoria' | 'preferencia') => [
      premissa('janela_primeira', T.direcao, { de: '01-01', ate: '02-28' }, 'obrigatoria', 'jan'),
      premissa('intervalo', T.direcao, { minimo: 75, maximo: 105 }, forca, 'int'),
    ];
    const dezembro = reg(T.direcao, '2028-12-29');
    const pref = gerar(ctx([dezembro], p('preferencia'), 2029));
    expect(pref.sugestoes.length).toBeGreaterThan(0);
    expect(pref.sugestoes[0].data <= '2029-02-28').toBe(true);
    // janela até 28/02 e intervalo de 75 dias depois de 29/12 (14/03) não cabem juntos. Antes (até a auditoria 6) o ano
    // saía sem nenhuma Direção; agora sai a menos ruim (errar a janela pesa menos que errar o intervalo) e a cadeia segue
    const obrig = gerar(ctx([dezembro], p('obrigatoria'), 2029));
    expect(obrig.sugestoes.map((s) => s.data)).toEqual(['2029-03-14', '2029-05-28', '2029-08-11', '2029-10-25']);
    expect(obrig.sugestoes[0].motivo).toMatch(/nenhuma data sem alerta obrigatório/);
    expect(obrig.alertas.filter((a) => a.forca === 'obrigatoria').map((a) => a.mensagem))
      .toEqual([expect.stringMatching(/^Primeira Sessão da Direção do ano em 14\/03/)]);
  });

  test('"Não foi possível sugerir" tem a força da premissa que pedia a ocorrência', () => {
    const cheio = Array.from({ length: 365 }, (_, i) => reg(T.anual, somarDias('2027-01-01', i)));
    const p = [
      premissa('frequencia_minima', T.extra, { quantidade: 1, periodo: 'ano' }, 'preferencia', 'freq'),
      premissa('condicao_livre', T.extra, { exige: 'proprio_dia' }, 'obrigatoria', 'livre'),
    ];
    const r = gerar(ctx(cheio, p));
    expect(r.naoSugeridas.map((a) => [a.premissaId, a.forca])).toEqual([['freq', 'preferencia']]);
  });
});

describe('auditoria 3: descartar é definitivo e Casal por semestre', () => {
  // ano após ano até 2050, gravando tudo; depois descarta a última ocorrência de cada tipo de intervalo e gera de novo
  const banco: Registro[] = [];
  for (let ano = 2026; ano <= 2050; ano++) {
    const registros = banco.filter((r) => r.data >= `${ano - 1}-01-01` && r.data <= `${ano + 1}-12-31`);
    banco.push(...comoRegistros(gerar(ctx(registros, premissasIniciais(), ano),
      new Map(banco.map((x) => [x.chave_geracao!, x.data]))).sugestoes));
  }

  test.each([T.direcao, T.quad, T.instrutiva])('descartar a última do ano de %s não faz o Gerar sugerir outra (2026–2050)', (tipo) => {
    for (let ano = 2026; ano <= 2050; ano++) {
      const doAno = banco.filter((r) => r.tipo_id === tipo && r.data.startsWith(`${ano}-`)).sort((a, b) => a.data.localeCompare(b.data));
      const ultima = doAno[doAno.length - 1];
      if (!ultima) continue;
      const registros = banco.filter((r) => r.id !== ultima.id && r.data >= `${ano - 1}-01-01` && r.data <= `${ano + 1}-12-31`);
      const r = gerar(ctx(registros, premissasIniciais(), ano), new Map(banco.map((x) => [x.chave_geracao!, x.data])));
      expect(r.sugestoes.filter((s) => s.tipoId === tipo), `${ano} ${ultima.data}`).toEqual([]);
    }
  });

  test('sem a data das chaves (Set antigo) o descarte da última ainda reaparecia: o Map resolve', () => {
    const ano = 2027;
    const direcoes = banco.filter((r) => r.tipo_id === T.direcao && r.data.startsWith(`${ano}-`)).sort((a, b) => a.data.localeCompare(b.data));
    const ultima = direcoes[direcoes.length - 1];
    const registros = banco.filter((r) => r.id !== ultima.id && r.data >= '2026-01-01' && r.data <= '2028-12-31');
    const comSet = gerar(ctx(registros, premissasIniciais(), ano), new Set(banco.map((x) => x.chave_geracao!)));
    const comMap = gerar(ctx(registros, premissasIniciais(), ano), new Map(banco.map((x) => [x.chave_geracao!, x.data])));
    expect(comSet.sugestoes.some((s) => s.tipoId === T.direcao && s.data === ultima.data)).toBe(true);
    expect(comMap.sugestoes.filter((s) => s.tipoId === T.direcao)).toEqual([]);
  });

  test('semestre com um só 5º sábado: Casal nasce confirmada; com vários: todas reservadas, pendentes', () => {
    // 2026: 5º sábado só em 1º sem. = jan 31 e mai 30; 2º sem. = ago 29 e out 31 → 2 e 2
    // 2028: 1º sem. = jan 29 e abr 29 → 2; 2º sem. = jul 29 e set 30 e dez 30 → 3
    // 2030: 1º sem. = mar 30 e jun 29 → 2; 2º sem. = ago 31 e nov 30 → 2
    for (let ano = 2026; ano <= 2050; ano++) {
      const casais = banco.filter((r) => r.tipo_id === T.casal && r.data.startsWith(`${ano}-`));
      for (const sem of [1, 2]) {
        const doSem = casais.filter((r) => (Number(r.data.slice(5, 7)) <= 6 ? 1 : 2) === sem);
        expect(doSem.length, `${ano}/${sem}`).toBeGreaterThanOrEqual(1);
      }
    }
    const r = gerar(ctx([], premissasIniciais(), 2027));
    const casal = r.sugestoes.filter((s) => s.tipoId === T.casal);
    expect(casal.every((s) => s.status === 'pendente' && s.titulo.endsWith('(reserva)'))).toBe(true);
  });

  test('único 5º sábado do semestre: confirmada e sem "(reserva)"', () => {
    // procura um semestre com um só mês de 5 sábados
    let achou = false;
    for (let ano = 2026; ano <= 2050 && !achou; ano++) {
      const r = gerar(ctx([], premissasIniciais(), ano));
      const casal = r.sugestoes.filter((s) => s.tipoId === T.casal);
      for (const sem of [1, 2]) {
        const doSem = casal.filter((s) => (Number(s.data.slice(5, 7)) <= 6 ? 1 : 2) === sem);
        if (doSem.length === 1) {
          achou = true;
          expect(doSem[0].status).toBe('confirmado');
          expect(doSem[0].titulo).toBe('Sessão de Casal');
        } else {
          expect(doSem.every((s) => s.status === 'pendente')).toBe(true);
        }
      }
    }
    expect(achou).toBe(true);
  });

  test('semestre com Casal já confirmada: nenhuma reserva nova', () => {
    const r = gerar(ctx([reg(T.casal, '2027-01-30')], premissasIniciais()));
    const casal = r.sugestoes.filter((s) => s.tipoId === T.casal).map((s) => s.data);
    expect(casal).toEqual(['2027-07-31', '2027-10-30']);
  });

  test('5º sábado com outra sessão (Escala Anual) não é reservado', () => {
    // 2031-05-31 é 5º sábado; uma Escala Anual à mão no dia ocupa a data
    const r = gerar(ctx([reg(T.anual, '2031-05-31')], premissasIniciais(), 2031));
    expect(r.sugestoes.some((s) => s.tipoId === T.casal && s.data === '2031-05-31')).toBe(false);
  });
});

describe('auditoria 4: um registro fora da janela não vira a primeira do ano', () => {
  const INTERVALO = [T.direcao, T.quad, T.instrutiva, T.ci];
  const contar = (s: Sugestao[]) => Object.fromEntries(INTERVALO.map((t) => [t, s.filter((x) => x.tipoId === t).length]));
  // 2026 e 2027 gerados, como no uso real; 2028 é o ano gerado nos testes
  const base: Registro[] = [];
  for (const ano of [2026, 2027]) {
    const registros = base.filter((r) => r.data >= `${ano - 1}-01-01` && r.data <= `${ano + 1}-12-31`);
    base.push(...comoRegistros(gerar(ctx(registros, premissasIniciais(), ano)).sugestoes));
  }
  const gerar2028 = (extra: Registro[]) => gerar(ctx([...base.filter((r) => r.data >= '2027-01-01'), ...extra],
    premissasIniciais(), 2028), new Map(base.map((x) => [x.chave_geracao!, x.data])));
  const referencia = gerar2028([]);

  test('gerar de novo um ano com o ano seguinte já gravado dá o mesmo resultado (excluir e gerar de novo)', () => {
    const a2028 = comoRegistros(referencia.sugestoes);
    const ctx2029 = [...a2028, ...base.filter((r) => r.data >= '2028-01-01')];
    const a2029 = comoRegistros(gerar(ctx(ctx2029, premissasIniciais(), 2029)).sugestoes);
    // "Excluir o que o Gerar criou em 2028" com 2029 gravado: gera 2028 de novo
    const de0 = gerar2028(a2029);
    expect(contar(de0.sugestoes)).toEqual(contar(referencia.sugestoes));
    expect(de0.naoSugeridas).toEqual([]);
  });

  test.each([
    ['Quadro manual em 13/01 do ano seguinte', T.quad, '2029-01-11'],
    ['Instrutiva manual em março do ano seguinte', T.instrutiva, '2029-03-04'],
    ['Direção manual em fevereiro do ano seguinte', T.direcao, '2029-02-02'],
  ])('%s não esvazia o ano', (_n, tipo, data) => {
    const r = gerar2028([reg(tipo, data)]);
    expect(contar(r.sugestoes)).toEqual(contar(referencia.sugestoes));
  });

  test.each([
    ['Instrutiva manual em 10/09', T.instrutiva, '2028-09-10', 4],
    ['Quadro manual em 05/10', T.quad, '2028-10-05', 5],
    ['Direção manual em 07/07', T.direcao, '2028-07-07', 3],
  ])('%s antes do 1º Gerar: o resto do ano é sugerido', (_n, tipo, data, minimo) => {
    const r = gerar2028([reg(tipo, data)]);
    const doTipo = r.sugestoes.filter((s) => s.tipoId === tipo);
    expect(doTipo.length).toBeGreaterThanOrEqual(minimo);
    // a primeira sugerida fica no começo do ano, não depois do registro manual
    expect(doTipo.map((s) => s.data).sort()[0] < data).toBe(true);
    // Direção e Caráter Instrutivo (ordem das primeiras) continuam saindo
    expect(r.sugestoes.some((s) => s.tipoId === T.ci) || tipo === T.ci).toBe(true);
  });
});

describe('Transmissão num sábado que já tem Sessão de Escala registrada (regra de 23/12/2026: ficam as duas)', () => {
  const P = premissasIniciais();
  const sessoesNoDia = (regs: Registro[], data: string) => regs.filter((r) => r.data === data && r.status !== 'descartado').map((r) => r.tipo_id);
  const gravar = (antes: Registro[], r: ReturnType<typeof gerar>) => [...aplicarConversoes(antes, r.conversoes), ...comoRegistros(r.sugestoes).map((x, i) => ({ ...x, status: r.sugestoes[i].status }))];
  const chavesDe = (regs: Registro[]) => new Map(regs.filter((x) => x.chave_geracao).map((x) => [x.chave_geracao!, x.data]));

  test('Escala lançada à mão em 22/01/2028: ela fica, e a Transmissão nasce a confirmar no mesmo dia', () => {
    const escala = reg(T.escala, '2028-01-22', { id: 'escala-manual', status: 'pendente' });
    const r = gerar(ctx([escala], P, 2028));
    expect(r.conversoes).toEqual([]);
    expect(r.sugestoes.filter((s) => s.tipoId === T.transmissao && s.data.startsWith('2028-01')).map((s) => [s.data, s.status, s.titulo]))
      .toEqual([['2028-01-22', 'pendente', 'Transmissão da Assistência']]);
    const depois = gravar([escala], r);
    expect(sessoesNoDia(depois, '2028-01-22').sort()).toEqual([T.escala, T.transmissao].sort());
    expect(depois.find((x) => x.id === 'escala-manual')).toMatchObject({ tipo_id: T.escala, status: 'pendente', origem: 'manual' });
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria' && /22\/01|janeiro/.test(a.mensagem))).toEqual([]);
    // gerar de novo: nada muda
    const r2 = gerar(ctx(depois, P, 2028), chavesDe(depois));
    expect(r2.sugestoes).toEqual([]);
    expect(r2.conversoes).toEqual([]);
  });

  test('confirmada a Transmissão (as duas já juntas num registro só), o Gerar não recria a Escala do dia', () => {
    const r1 = gerar(ctx([], P, 2027));
    const gerado = gravar([], r1);
    // o que o banco faz ao confirmar: apaga a Escala do dia e a Transmissão fica confirmada com o nome combinado
    const juntos = gerado.filter((x) => !(x.tipo_id === T.escala && x.data === '2027-03-20'))
      .map((x) => (x.tipo_id === T.transmissao && x.data === '2027-03-20'
        ? { ...x, status: 'confirmado' as const, titulo: 'Sessão de Escala com Transmissão da Assistência' } : x));
    const r2 = gerar(ctx(juntos, P, 2027), chavesDe(juntos));
    expect(r2.sugestoes).toEqual([]);
    expect(r2.alertas.filter((a) => a.forca === 'obrigatoria' && /20\/03|março/.test(a.mensagem))).toEqual([]);
  });

  test('Transmissão excluída e o dia dela ocupado: a Transmissão vai para o dia da Escala de 17/01/2032, a confirmar', () => {
    const r1 = gerar(ctx([], P, 2032));
    const gerado = gravar([], r1);
    expect(sessoesNoDia(gerado, '2032-01-24')).toEqual([T.transmissao]);
    expect(sessoesNoDia(gerado, '2032-01-17')).toEqual([T.escala]);
    // o editor exclui a Transmissão de 24/01 e marca um Caráter Instrutivo no dia
    const banco = [...gerado.filter((x) => !(x.tipo_id === T.transmissao && x.data === '2032-01-24')), reg(T.ci, '2032-01-24')];
    const r2 = gerar(ctx(banco, P, 2032), chavesDe(banco));
    expect(r2.conversoes).toEqual([]);
    expect(r2.sugestoes.filter((s) => s.tipoId === T.transmissao).map((s) => [s.data, s.status])).toEqual([['2032-01-17', 'pendente']]);
    const depois = gravar(banco, r2);
    expect(sessoesNoDia(depois, '2032-01-17').sort()).toEqual([T.escala, T.transmissao].sort());
    expect(r2.alertas.filter((a) => a.forca === 'obrigatoria' && /17\/01|Transmiss/.test(a.mensagem))).toEqual([]);
    // gerar de novo: nada muda
    const r3 = gerar(ctx(depois, P, 2032), chavesDe(depois));
    expect(r3.sugestoes).toEqual([]);
  });

  test('sábado da Transmissão com sessão de outro tipo: a Transmissão muda de sábado, como antes, e nada é convertido', () => {
    const r = gerar(ctx([reg(T.direcao, '2028-01-22')], P, 2028));
    expect(r.conversoes).toEqual([]);
    const jan = r.sugestoes.filter((s) => s.tipoId === T.transmissao && s.data.startsWith('2028-01')).map((s) => s.data);
    expect(jan).toHaveLength(1);
    expect(jan[0]).not.toBe('2028-01-22');
    expect(diaDaSemana(jan[0])).toBe(6);
    // se o sábado escolhido é dia de Escala, ficam as duas (a Escala e a Transmissão a confirmar)
    expect(r.sugestoes.filter((s) => s.data === jan[0] && ![T.escala, T.transmissao].includes(s.tipoId))).toEqual([]);
  });

  test('Transmissão manual em outro dia do mês (13/03/2027): a Escala do 3º sábado (20/03) é gerada mesmo assim', () => {
    const r = gerar(ctx([reg(T.transmissao, '2027-03-13')], P));
    expect(r.sugestoes.filter((s) => s.tipoId === T.transmissao && s.data.startsWith('2027-03'))).toEqual([]);
    expect(r.sugestoes.filter((s) => s.tipoId === T.escala && s.data.startsWith('2027-03')).map((s) => s.data)).toEqual(['2027-03-06', '2027-03-20']);
    expect(r.alertas.filter((a) => /Falta Sessão de Escala/.test(a.mensagem))).toEqual([]);
    // e a Escala gerada não ganha "deveria ser Transmissão": o mês já tem a sua
    expect(r.alertas.filter((a) => /deveria ser Transmissão/.test(a.mensagem) && a.mensagem.includes('20/03'))).toEqual([]);
  });

  test('Transmissão manual no próprio 3º sábado (20/03/2027): continua no lugar da Escala', () => {
    const r = gerar(ctx([reg(T.transmissao, '2027-03-20')], P));
    expect(r.sugestoes.filter((s) => s.data === '2027-03-20')).toEqual([]);
    expect(r.conversoes).toEqual([]);
  });
});

describe('auditoria 6: o Gerar não desiste de um tipo', () => {
  test('sem nenhuma data possível, a ocorrência não sugerida sai como obrigatória e a cadeia continua', () => {
    // só as quintas de março a dezembro estão livres: as primeiras janelas do Quadro não têm data, as seguintes têm
    const cheio = Array.from({ length: 365 }, (_, i) => somarDias('2027-01-01', i))
      .filter((d) => d < '2027-03-15' || diaDaSemana(d) !== 4).map((d) => reg(T.anual, d));
    const p = [
      premissa('dia_semana', T.quad, { dias: [4] }, 'obrigatoria', 'dia'),
      premissa('intervalo', T.quad, { minimo: 20, maximo: 30 }, 'preferencia', 'int'),
      premissa('condicao_livre', T.quad, { exige: 'proprio_dia' }, 'obrigatoria', 'livre'),
    ];
    const r = gerar(ctx(cheio, p));
    const quadros = r.sugestoes.filter((s) => s.tipoId === T.quad).map((s) => s.data);
    expect(quadros.length).toBeGreaterThanOrEqual(8);
    expect(quadros.every((d) => diaDaSemana(d) === 4 && d >= '2027-03-15')).toBe(true);
    expect(r.naoSugeridas.every((a) => a.forca === 'obrigatoria')).toBe(true);
  });

  test('quando toda data cria alerta obrigatório, fica a menos ruim e o motivo diz qual alerta ficou', () => {
    // Direção manual em 07/01/2028: a única quinta antes dela (06/01) tem Escala Anual; o Quadro sai depois, numa quinta
    const base = comoRegistros(gerar(ctx([], premissasIniciais(), 2027)).sugestoes);
    const r = gerar(ctx([...base, reg(T.direcao, '2028-01-07')], premissasIniciais(), 2028));
    const quadros = r.sugestoes.filter((s) => s.tipoId === T.quad);
    expect(quadros.length).toBeGreaterThanOrEqual(6);
    expect(quadros.every((s) => diaDaSemana(s.data) === 4)).toBe(true);
    expect(quadros[0].motivo).toMatch(/alerta obrigatório/);
    expect(r.alertas.some((a) => a.forca === 'obrigatoria' && /deveria vir depois/.test(a.mensagem))).toBe(true);
  });
});

describe('auditoria 6: intervalo da Instrutiva contra o último fim de semana livre do mês (decisão do dono)', () => {
  const p = [
    premissa('uma_sessao_por_dia', null, {}, 'obrigatoria', 'uma'),
    premissa('intervalo', T.instrutiva, { minimo: 60, maximo: 80 }, 'obrigatoria', 'int'),
    premissa('dia_semana', T.instrutiva, { dias: [0] }, 'obrigatoria', 'dom'),
    premissa('condicao_livre', T.instrutiva, { exige: 'proprio_dia' }, 'obrigatoria', 'livre'),
    premissa('frequencia_minima', null, { quantidade: 1, periodo: 'mes', alvo: 'fim_de_semana_livre' }, 'obrigatoria', 'fds'),
  ];
  // Instrutiva em 07/03/2027: a próxima cabe de 06/05 a 26/05 (domingos 09, 16 e 23/05)
  const anterior = reg(T.instrutiva, '2027-03-07');
  const ocupados = (...datas: string[]) => datas.map((d) => reg(T.anual, d));

  test('só o domingo do último fim de semana livre respeita o intervalo: o intervalo ganha, a data sai pendente e o alerta aparece', () => {
    // maio: sábados 01 e 29 e domingos 16 e 23 ocupados; só o fim de semana 08–09 está livre
    const r = gerar(ctx([anterior, ...ocupados('2027-05-01', '2027-05-16', '2027-05-23', '2027-05-29')], p));
    const inst = r.sugestoes.filter((s) => s.tipoId === T.instrutiva);
    expect(inst[0]).toMatchObject({ data: '2027-05-09', status: 'pendente' });
    expect(r.naoSugeridas).toEqual([]);
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria').map((a) => a.mensagem)).toEqual(['Nenhum fim de semana livre em maio']);
    // a cadeia segue: o resto do ano continua de 60 a 80 dias
    expect(inst.length).toBeGreaterThanOrEqual(4);
  });

  test('havendo outro domingo na janela que não gasta o último fim de semana livre, é ele o escolhido', () => {
    // 16/05 livre (com o sábado 15/05 ocupado): cair nele deixa o fim de semana 08–09 livre
    const r = gerar(ctx([anterior, ...ocupados('2027-05-01', '2027-05-15', '2027-05-23', '2027-05-29')], p));
    expect(r.sugestoes.filter((s) => s.tipoId === T.instrutiva)[0].data).toBe('2027-05-16');
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
  });
});

describe('auditoria 6: fim do ano', () => {
  test('a janela continua no ano seguinte, mas lá não sobra domingo: a Instrutiva sai neste ano, mesmo com ressalva', () => {
    // Com o intervalo da Direção obrigatório, a cadeia de 2028 chega a 15/10; a próxima cabe até 03/01/2029, e 01 a 03/01
    // não têm domingo. Antes ela ficava "para o ano seguinte" e 2029 começava com o intervalo obrigatório quebrado.
    const P = premissasIniciais().map((x) => (x.ordem === 102 ? { ...x, forca: 'obrigatoria' as const } : x));
    let banco: Registro[] = [];
    const porAno: Record<number, ReturnType<typeof gerar>> = {};
    for (let ano = 2026; ano <= 2029; ano++) {
      const registros = banco.filter((r) => r.data >= `${ano - 1}-01-01` && r.data <= `${ano + 1}-12-31`);
      porAno[ano] = gerar(ctx(registros, P, ano), new Map(banco.map((x) => [x.chave_geracao!, x.data])));
      banco = [...banco, ...comoRegistros(porAno[ano].sugestoes)];
    }
    const inst2028 = porAno[2028].sugestoes.filter((s) => s.tipoId === T.instrutiva).map((s) => s.data);
    expect(inst2028.slice(-2)).toEqual(['2028-10-15', '2028-12-17']);
    expect(porAno[2029].alertas.filter((a) => a.forca === 'obrigatoria' && /Instrutiva/.test(a.mensagem))).toEqual([]);
  });
});
