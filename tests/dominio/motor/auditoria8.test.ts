import { describe, expect, test } from 'vitest';
import { diaDaSemana, somarDias } from '../../../src/dominio/datas';
import { diaEvitado } from '../../../src/dominio/motor/contexto';
import { gerar } from '../../../src/dominio/motor/gerar';
import type { Premissa } from '../../../src/dominio/motor/tipos';
import { validar } from '../../../src/dominio/motor/validar';
import type { Registro } from '../../../src/dominio/tipos';
import { PREMISSAS, anoDe, cadeia, comoRegistros, conta, gerarComoApp, manual } from './bancoDeTeste';
import { T, ctx, premissa } from './fixtures';

/**
 * Correções da auditoria 8 no motor: dias evitados (01/01, 25/12 e 31/12) para todos os tipos menos a Escala Anual,
 * Quadro lançado à mão em março, o caso extremo do Refazer e "descartar é definitivo no ano".
 */

const doAno = (regs: Registro[], tipo: string, ano: number) =>
  regs.filter((r) => r.tipo_id === tipo && conta(r) && anoDe(r.data) === ano).map((r) => r.data).sort();
const obrigatorios = (ano: number, regs: Registro[], premissas: Premissa[] = PREMISSAS) =>
  validar(ctx(regs, premissas, ano)).filter((a) => a.forca === 'obrigatoria');
const DA_ORDEM = /deveria vir depois|Primeira Sessão da Direção|Nenhuma Sessão/;
const AVISO_ESCALA = (ano: number) =>
  `A Sessão de Escala de 01/01/${ano} não foi criada porque cai em dia evitado (01/01, 25/12 e 31/12). Se quiser, crie à mão.`;

describe('auditoria 8, item 1: o Gerar não cria nada em 01/01, 25/12 e 31/12, fora a Escala Anual', () => {
  test('diaEvitado: só os três dias', () => {
    expect(['2028-01-01', '2028-12-25', '2028-12-31'].map(diaEvitado)).toEqual([true, true, true]);
    expect(['2028-01-02', '2028-12-24', '2028-12-30', '2028-02-29'].map(diaEvitado)).toEqual([false, false, false, false]);
  });

  test('cada ano gerado do zero, de 2027 a 2050: nenhuma sessão nesses dias e nenhum alerta obrigatório a mais', () => {
    const achadas: string[] = []; const avisos: string[] = []; let nObrigatorios = 0;
    for (let ano = 2027; ano <= 2050; ano++) {
      const r = gerar(ctx([], PREMISSAS, ano));
      achadas.push(...r.sugestoes.filter((s) => s.tipoId !== T.anual && diaEvitado(s.data)).map((s) => `${s.tipoId} ${s.data}`));
      avisos.push(...r.avisos);
      nObrigatorios += r.alertas.filter((a) => a.forca === 'obrigatoria').length;
      // todo tipo que o Gerar cria continua saindo
      for (const t of [T.escala, T.anual, T.transmissao, T.casal, T.instrutiva, T.ci, T.direcao, T.quad, T.extra]) {
        expect(r.sugestoes.some((s) => s.tipoId === t), `${t} em ${ano}`).toBe(true);
      }
    }
    expect(achadas).toEqual([]);
    // 1º sábado em 01/01: só nestes anos a Escala deixa de nascer, e o Gerar diz
    expect(avisos).toEqual([2028, 2033, 2039, 2044, 2050].filter((a) => diaDaSemana(`${a}-01-01`) === 6).map(AVISO_ESCALA));
    // o mesmo total de antes da regra (medido na auditoria 8: 7, todos "Nenhum fim de semana livre em setembro")
    expect(nObrigatorios).toBe(7);
  }, 120_000);

  test('cadeia de 2026 a 2050, como no uso real: zero sessões em 01/01, 25/12 e 31/12 (eram 4 Escalas e 11 em 31/12)', () => {
    const banco = cadeia(2026, 2050);
    expect(banco.filter((r) => r.tipo_id !== T.anual && diaEvitado(r.data)).map((r) => `${r.tipo_id} ${r.data}`)).toEqual([]);
  }, 120_000);

  describe('Escala de 1º sábado em 01/01/2028', () => {
    const r = gerar(ctx([], PREMISSAS, 2028));

    test('não nasce, o Gerar avisa em texto claro, e as outras Escalas do mês saem', () => {
      expect(r.sugestoes.filter((s) => s.data === '2028-01-01')).toEqual([]);
      expect(r.avisos).toEqual([AVISO_ESCALA(2028)]);
      expect(r.sugestoes.filter((s) => s.tipoId === T.escala && s.data.startsWith('2028-01')).map((s) => s.data)).toEqual(['2028-01-15']);
    });

    test('a Escala que não nasceu não vira alerta de "Falta"', () => {
      expect(r.alertas.filter((a) => /Falta/.test(a.mensagem))).toEqual([]);
      expect(r.alertas.filter((a) => /01\/01/.test(a.mensagem))).toEqual([]);
    });

    test('lançada à mão em 01/01: vale, sem alerta, e o Gerar não avisa nem cria outra', () => {
      const naMao = manual(T.escala, '2028-01-01');
      const r2 = gerar(ctx([naMao], PREMISSAS, 2028));
      expect(r2.avisos).toEqual([]);
      expect(r2.sugestoes.filter((s) => s.data === '2028-01-01')).toEqual([]);
      expect(r2.alertas.filter((a) => a.registrosIds.includes(naMao.id))).toEqual([]);
      expect(r2.alertas.filter((a) => a.forca === 'obrigatoria').length).toBe(r.alertas.filter((a) => a.forca === 'obrigatoria').length);
    });

    test('gerar de novo com o ano já gerado: nada novo, só o mesmo aviso', () => {
      const g1 = gerarComoApp(2028, []);
      const g2 = gerarComoApp(2028, g1.banco);
      expect(g2.res.sugestoes).toEqual([]);
      expect(g2.res.avisos).toEqual([AVISO_ESCALA(2028)]);
    });
  });

  test('registro à mão nos três dias, de qualquer tipo, não ganha alerta por causa do dia', () => {
    const base = gerarComoApp(2027, []).banco;
    const antes = validar(ctx(base, PREMISSAS, 2027)).length;
    // 2027: 01/01 é sexta (Direção), 25/12 é sábado (Caráter Instrutivo) e 31/12 é sexta (Direção): dias da semana certos
    for (const m of [manual(T.casamento, '2027-01-01'), manual(T.casamento, '2027-12-25'), manual(T.casamento, '2027-12-31')]) {
      expect(validar(ctx([...base, m], PREMISSAS, 2027)).length).toBe(antes);
    }
    const escala = manual(T.escala, '2028-01-01');
    expect(validar(ctx([escala], PREMISSAS, 2028)).filter((a) => a.registrosIds.includes(escala.id))).toEqual([]);
  });

  test('Escala Anual é a exceção: uma data fixa em 31/12 nasce, e confirmada', () => {
    const comVirada = PREMISSAS.map((p) => (p.modelo === 'data_fixa_anual'
      ? { ...p, parametros: { datas: [{ dia: 31, mes: 12, nome: 'Sessão da Virada' }, { dia: 1, mes: 1, nome: 'Sessão de Ano Novo' }] } } : p));
    const r = gerar(ctx([], comVirada, 2027));
    expect(r.sugestoes.filter((s) => s.tipoId === T.anual).map((s) => `${s.data} ${s.status}`).sort())
      .toEqual(['2027-01-01 confirmado', '2027-12-31 confirmado']);
  });

  test('Casal: o 5º sábado de 31/12/2033 não é reservado; o 2º semestre fica com os outros 5ºs sábados', () => {
    expect(diaDaSemana('2033-12-31')).toBe(6);
    const casal = gerar(ctx([], PREMISSAS, 2033)).sugestoes.filter((s) => s.tipoId === T.casal).map((s) => s.data).sort();
    expect(casal).not.toContain('2033-12-31');
    expect(casal.filter((d) => d >= '2033-07-01')).toEqual(['2033-07-30', '2033-10-29']);
  });

  test('Casal: se o único 5º sábado do semestre que sobra é um só, ele nasce confirmado (a regra da data única continua)', () => {
    // 2º semestre só com outubro e dezembro: 29/10 e 31/12; sem o 31/12 sobra uma data só
    const soOutEDez = PREMISSAS.map((p) => (p.ordem === 40 ? { ...p, parametros: { ...p.parametros, meses: [1, 10, 12] } } : p));
    const casal = gerar(ctx([], soOutEDez, 2033)).sugestoes.filter((s) => s.tipoId === T.casal && s.data >= '2033-07-01');
    expect(casal.map((s) => `${s.data} ${s.status}`)).toEqual(['2033-10-29 confirmado']);
  });

  test('Extra: descartar a Transmissão de 24/01/2026 fazia sair uma Extra em 01/01/2026 (quinta); agora sai em outra quinta', () => {
    expect(diaDaSemana('2026-01-01')).toBe(4);
    const g1 = gerarComoApp(2026, []);
    const transmissao = g1.banco.find((r) => r.tipo_id === T.transmissao && r.data === '2026-01-24')!;
    const { res } = gerarComoApp(2026, g1.banco.map((r) => (r.id === transmissao.id ? { ...r, status: 'descartado' as const } : r)));
    const extra = res.sugestoes.filter((s) => s.tipoId === T.extra);
    expect(extra.length).toBe(1);
    expect(extra[0].data).toBe('2026-01-15');
    expect(diaDaSemana(extra[0].data)).toBe(4);
  });

  test('Caráter Instrutivo e Extra com o ano quase todo ocupado: nem como única data livre caem num dia evitado', () => {
    // todos os dias de 2027 ocupados por um registro à mão, menos 01/01, 25/12 e 31/12
    const cheio: Registro[] = [];
    for (let d = '2027-01-01'; d <= '2027-12-31'; d = somarDias(d, 1)) if (!diaEvitado(d)) cheio.push(manual(T.casal, d));
    const r = gerar(ctx(cheio, PREMISSAS, 2027));
    expect(r.sugestoes.filter((s) => s.tipoId !== T.anual && diaEvitado(s.data))).toEqual([]);
    expect(r.sugestoes.filter((s) => [T.ci, T.extra, T.direcao, T.quad, T.instrutiva].includes(s.tipoId))).toEqual([]);
  }, 60_000);

  describe('Transmissão que dependia da Escala de um dia evitado', () => {
    // regra de teste: Transmissão perto do dia 2 de janeiro (a Escala de origem seria a de 01/01/2028, que não nasce)
    const pertoDoDia2 = PREMISSAS.map((p) => (p.modelo === 'proximidade_alvo'
      ? { ...p, parametros: { ...p.parametros, dia: 2, tolerancia: 3, meses: [1] } } : p));

    test('a Transmissão do mês não some: vai para o sábado livre mais perto, confirmada, e nada nasce em 01/01', () => {
      const r = gerar(ctx([], pertoDoDia2, 2028));
      expect(r.sugestoes.filter((s) => s.data === '2028-01-01')).toEqual([]);
      expect(r.sugestoes.filter((s) => s.tipoId === T.transmissao).map((s) => `${s.data} ${s.status}`)).toEqual(['2028-01-08 confirmado']);
      expect(r.avisos).toEqual([AVISO_ESCALA(2028)]);
      expect(r.alertas.filter((a) => /Falta/.test(a.mensagem))).toEqual([]);
    });

    test('Escala lançada à mão em 01/01: fica como Escala (o Gerar não a converte em Transmissão num dia evitado), sem alerta', () => {
      const naMao = manual(T.escala, '2028-01-01');
      const r = gerar(ctx([naMao], pertoDoDia2, 2028));
      expect(r.alertas.filter((a) => a.registrosIds.includes(naMao.id))).toEqual([]);
      expect(r.sugestoes.filter((s) => s.data === '2028-01-01')).toEqual([]);
      expect(r.sugestoes.filter((s) => s.tipoId === T.transmissao).map((s) => s.data)).toEqual(['2028-01-08']);
      expect(r.conversoes).toEqual([]);
    });
  });
});

describe('auditoria 8, item 2 (achado 6): Quadro lançado à mão não vira "o primeiro do ano" se a Direção não couber depois dele', () => {
  test.each(['2027-03-04', '2027-03-11'])('ano vazio e um Quadro manual em %s: o 1º Quadro é sugerido em 07/01, a Direção em 05/02, sem alerta obrigatório', (data) => {
    const naMao = manual(T.quad, data);
    const r = gerar(ctx([naMao], PREMISSAS, 2027), new Map());
    const final = [naMao, ...comoRegistros(r.sugestoes)];
    expect(doAno(final, T.quad, 2027).slice(0, 2)).toEqual(['2027-01-07', data]);
    expect(doAno(final, T.direcao, 2027)[0]).toBe('2027-02-05');
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
  });

  test.each(['2027-02-25', '2027-03-18'])('Quadro manual em %s (já não dava alerta): continua sem alerta obrigatório', (data) => {
    const r = gerar(ctx([manual(T.quad, data)], PREMISSAS, 2027), new Map());
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
  });

  test('Quadro manual em fevereiro, antes do fim da janela da Direção: continua sendo o primeiro do ano (nada sugerido antes)', () => {
    const naMao = manual(T.quad, '2027-02-04');
    const r = gerar(ctx([naMao], PREMISSAS, 2027), new Map());
    expect(r.sugestoes.filter((s) => s.tipoId === T.quad && s.data < '2027-02-04')).toEqual([]);
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
  });

  test('um Quadro manual em cada quinta de janeiro a abril, com a cadeia real, 2027 a 2029: nenhum alerta de ordem ou de janela', () => {
    const REF = cadeia(2026, 2028);
    const falhas: string[] = [];
    for (const ano of [2027, 2028, 2029]) {
      const base = REF.filter((r) => anoDe(r.data) < ano);
      const fixos = new Set(gerarComoApp(ano, base).novos.filter((r) => [T.escala, T.anual, T.transmissao].includes(r.tipo_id)).map((r) => r.data));
      for (let d = `${ano}-01-01`; d <= `${ano}-04-30`; d = somarDias(d, 1)) {
        if (diaDaSemana(d) !== 4 || fixos.has(d)) continue;
        const { final } = gerarComoApp(ano, [...base, manual(T.quad, d)]);
        const ordem = obrigatorios(ano, final).filter((a) => DA_ORDEM.test(a.mensagem));
        if (ordem.length) falhas.push(`${d}: ${ordem.map((a) => a.mensagem).join(' | ')}`);
      }
    }
    expect(falhas).toEqual([]);
  }, 120_000);

  test('Quadro manual em fevereiro com Caráter Instrutivo manual em janeiro (os 102 casos da sonda): Quadro e Direção saem antes do Caráter Instrutivo', () => {
    const base = cadeia(2026, 2027);
    const { final } = gerarComoApp(2028, [...base, manual(T.ci, '2028-01-29'), manual(T.quad, '2028-02-03')]);
    const [q] = doAno(final, T.quad, 2028); const [d] = doAno(final, T.direcao, 2028);
    expect(q < d && d < '2028-01-29').toBe(true);
    expect(obrigatorios(2028, final).filter((a) => DA_ORDEM.test(a.mensagem))).toEqual([]);
  });

  test('Direção já lançada em 05/02 e Quadro manual em 04/03 (o alerta de ordem já existia): o Gerar sugere um Quadro antes da Direção', () => {
    const banco = [manual(T.direcao, '2027-02-05'), manual(T.quad, '2027-03-04')];
    expect(obrigatorios(2027, banco).filter((a) => /deveria vir depois/.test(a.mensagem)).length).toBe(1);
    const r = gerar(ctx(banco, PREMISSAS, 2027), new Map());
    const final = [...banco, ...comoRegistros(r.sugestoes)];
    expect(doAno(final, T.quad, 2027)[0]).toBe('2027-01-07');
    expect(doAno(final, T.direcao, 2027)[0]).toBe('2027-02-05');
    expect(r.alertas.filter((a) => a.forca === 'obrigatoria')).toEqual([]);
    // gerar de novo não cria mais nada
    expect(gerarComoApp(2027, final).res.sugestoes).toEqual([]);
  });

  test('Refazer com o intervalo do Quadro em 90–110 (2031): o 1º Quadro saiu, o 2º está confirmado em 20/03 e a Direção em 07/02; o Quadro novo vem antes da Direção', () => {
    const doGerar = (tipo: string, data: string, chave: string, status: 'pendente' | 'confirmado' = 'pendente'): Registro =>
      ({ ...manual(tipo, data, status), origem: 'motor', chave_geracao: chave });
    const banco = [
      doGerar(T.quad, '2030-12-12', `${T.quad}:2030:8`), doGerar(T.direcao, '2031-02-07', `${T.direcao}:2031:1`),
      doGerar(T.ci, '2031-02-08', `${T.ci}:2031:ano1:1`), doGerar(T.quad, '2031-03-20', `${T.quad}:2031:2`, 'confirmado'),
    ];
    const QUADRO_90_110 = PREMISSAS.map((p) => (p.ordem === 112 ? { ...p, parametros: { minimo: 90, maximo: 110 } } : p));
    const { res, final } = gerarComoApp(2031, banco, QUADRO_90_110);
    const [q] = doAno(final, T.quad, 2031);
    expect(q < '2031-02-07').toBe(true);
    expect(res.sugestoes.find((s) => s.data === q)?.chaveGeracao).toBe(`${T.quad}:2031:1`);
    expect(obrigatorios(2031, final, QUADRO_90_110).filter((a) => DA_ORDEM.test(a.mensagem))).toEqual([]);
  });

  test('Direção já lançada em 02/01, antes de qualquer quinta livre: não há Quadro que resolva, e nenhum é sugerido antes do manual à toa', () => {
    const banco = [manual(T.direcao, '2027-01-02'), manual(T.quad, '2027-03-04')];
    const r = gerar(ctx(banco, PREMISSAS, 2027), new Map());
    expect(r.sugestoes.filter((s) => s.tipoId === T.quad && s.data < '2027-03-04')).toEqual([]);
  });

  test('sem saída antes do registro (todas as quintas de janeiro e fevereiro ocupadas): o Quadro manual é adotado, como antes', () => {
    const ocupadas: Registro[] = [];
    for (let d = '2027-01-01'; d < '2027-03-04'; d = somarDias(d, 1)) if (diaDaSemana(d) === 4) ocupadas.push(manual(T.casal, d));
    const naMao = manual(T.quad, '2027-03-04');
    const r = gerar(ctx([...ocupadas, naMao], PREMISSAS, 2027), new Map());
    expect(r.sugestoes.filter((s) => s.tipoId === T.quad && s.data < '2027-03-04')).toEqual([]);
    expect(r.sugestoes.some((s) => s.tipoId === T.direcao)).toBe(true);
  });
});

describe('auditoria 8, item 3: o caso extremo do Refazer e "descartar é definitivo no ano"', () => {
  // regra mudada: o intervalo da Direção (75 a 105 dias) passa de preferência a obrigatório
  const DIRECAO_OBRIGATORIA = PREMISSAS.map((p) => (p.ordem === 102 ? { ...p, forca: 'obrigatoria' as const } : p));
  const ATE_2028 = cadeia(2026, 2028);
  const direcoes = ATE_2028.filter((r) => r.tipo_id === T.direcao && anoDe(r.data) === 2028).sort((a, b) => a.data.localeCompare(b.data));

  test('1ª Direção descartada, as do meio removidas e a última mantida: o ano não fica com uma Direção só', () => {
    expect(direcoes.length).toBe(5);
    const [primeira, ...resto] = direcoes; const ultima = resto[resto.length - 1]; const doMeio = new Set(resto.slice(0, -1).map((r) => r.id));
    const banco = ATE_2028.filter((r) => !doMeio.has(r.id)).map((r) => (r.id === primeira.id ? { ...r, status: 'descartado' as const } : r));
    const { res, final } = gerarComoApp(2028, banco, DIRECAO_OBRIGATORIA);
    const depois = doAno(final, T.direcao, 2028);
    // antes ficava só a última (um buraco de 343 dias); agora as três do meio voltam
    expect(depois.length).toBe(4);
    expect(depois[depois.length - 1]).toBe(ultima.data);
    // a descartada não volta, nem no mesmo dia nem em janeiro ou fevereiro com outra chave no lugar dela
    expect(depois).not.toContain(primeira.data);
    expect(res.sugestoes.map((s) => s.chaveGeracao)).not.toContain(primeira.chave_geracao);
    // do ano de 2028, nenhum intervalo entre as Direções fica fora de 75 a 105 dias
    const gaps = depois.slice(1).map((d, i) => Math.round((Date.parse(d) - Date.parse(depois[i])) / 86_400_000));
    expect(gaps.filter((g) => g < 75 || g > 105)).toEqual([]);
    expect(res.naoSugeridas.filter((a) => /fica o intervalo longo/.test(a.mensagem))).toEqual([]);
  });

  test('o mesmo com a 1ª mantida: as cinco voltam (já era assim)', () => {
    const doMeio = new Set(direcoes.slice(1, -1).map((r) => r.id));
    const { final } = gerarComoApp(2028, ATE_2028.filter((r) => !doMeio.has(r.id)), DIRECAO_OBRIGATORIA);
    expect(doAno(final, T.direcao, 2028).length).toBe(5);
  });

  describe('o Gerar não volta a sugerir o mesmo tipo no dia de um descartado do ano', () => {
    const limpo = gerar(ctx([], PREMISSAS, 2027));
    const quadros = limpo.sugestoes.filter((s) => s.tipoId === T.quad).map((s) => s.data).sort();
    const [q1] = quadros;

    test('referência: sem descartado, o 1º Quadro de 2027 sai em 07/01', () => {
      expect(q1).toBe('2027-01-07');
    });

    test('pelo Map de chaves (como o app já chama): chave gravada sem registro vivo é de um descartado, e o dia fica vedado', () => {
      // a descartada tem outro número na cadeia (o caso da auditoria: `t-quad:2032:4` sugerida sobre a descartada `:6`)
      const r = gerar(ctx([], PREMISSAS, 2027), new Map([[`${T.quad}:2027:9`, q1]]));
      const novos = r.sugestoes.filter((s) => s.tipoId === T.quad).map((s) => s.data);
      expect(novos).not.toContain(q1);
      expect(novos.length).toBeGreaterThanOrEqual(6);
      // os outros tipos podem usar o dia: só o mesmo tipo fica vedado
      expect(gerar(ctx([], PREMISSAS, 2027), new Map([[`${T.direcao}:2027:9`, q1]])).sugestoes
        .filter((s) => s.tipoId === T.quad).map((s) => s.data)).toContain(q1);
    });

    test('chave de registro vivo (pendente ou confirmado) não veda nada: é só uma sessão que já existe', () => {
      const vivo: Registro = { ...manual(T.quad, q1), origem: 'motor', chave_geracao: `${T.quad}:2027:1` };
      const r = gerar(ctx([vivo], PREMISSAS, 2027), new Map([[vivo.chave_geracao!, q1]]));
      expect(r.sugestoes.filter((s) => s.tipoId === T.quad).map((s) => s.data)).toEqual(quadros.slice(1));
    });

    test('pela opção nova `descartados` (descartado sem chave, lançado à mão): o dia fica vedado para o mesmo tipo', () => {
      const r = gerar(ctx([], PREMISSAS, 2027), new Set(), { descartados: [{ tipo_id: T.quad, data: q1 }] });
      expect(r.sugestoes.filter((s) => s.tipoId === T.quad).map((s) => s.data)).not.toContain(q1);
      // aceita o registro inteiro, e ignora descartado de outro ano e de outro tipo
      const deOutroAno = { ...manual(T.quad, '2026-01-07'), status: 'descartado' as const };
      const deOutroTipo = { ...manual(T.direcao, q1), status: 'descartado' as const };
      const r2 = gerar(ctx([], PREMISSAS, 2027), new Set(), { descartados: [deOutroAno, deOutroTipo] });
      expect(r2.sugestoes).toEqual(limpo.sugestoes);
    });

    test('sem a opção e sem Map, tudo como antes (a assinatura antiga continua valendo)', () => {
      expect(gerar(ctx([], PREMISSAS, 2027)).sugestoes).toEqual(limpo.sugestoes);
      expect(gerar(ctx([], PREMISSAS, 2027), new Set()).sugestoes).toEqual(limpo.sugestoes);
      expect(gerar(ctx([], PREMISSAS, 2027), new Map(), {}).sugestoes).toEqual(limpo.sugestoes);
    });

    test('Refazer com o intervalo do Quadro mudado para 90–110: nenhum Quadro novo cai no dia de um Quadro descartado', () => {
      const QUADRO_90_110 = PREMISSAS.map((p) => (p.ordem === 112 ? { ...p, parametros: { minimo: 90, maximo: 110 } } : p));
      const falhas: string[] = [];
      for (const ano of [2027, 2028]) {
        const base = cadeia(2026, ano);
        const doTipo = base.filter((r) => r.tipo_id === T.quad && anoDe(r.data) === ano).sort((a, b) => a.data.localeCompare(b.data));
        for (const descartada of doTipo) {
          // descarta uma e remove as outras pendentes do tipo (o que o Refazer faz), depois gera com a regra nova
          const banco = base.filter((r) => !(r.tipo_id === T.quad && anoDe(r.data) === ano && r.id !== descartada.id))
            .map((r) => (r.id === descartada.id ? { ...r, status: 'descartado' as const } : r));
          const { novos } = gerarComoApp(ano, banco, QUADRO_90_110);
          const quad = novos.filter((r) => r.tipo_id === T.quad);
          if (quad.some((r) => r.data === descartada.data)) falhas.push(`${descartada.data} voltou`);
          if (quad.length < 2) falhas.push(`${descartada.data} descartada: só ${quad.length} Quadro(s) no ano`);
        }
      }
      expect(falhas).toEqual([]);
    }, 120_000);
  });
});
