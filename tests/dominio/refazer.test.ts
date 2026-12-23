/**
 * Decisões do dono na auditoria 8 sobre "regra mudada em ano já gerado":
 * A. sugestão que o editor moveu de dia é refeita, mas a tela avisa antes (aqui: como se descobre que foi movida);
 * B. o Refazer tira todas as pendentes do tipo afetado, do primeiro conflito ao fim do ano, e nunca volta a sugerir
 *    no dia de uma descartada;
 * C. a prévia (o Refazer feito na memória) diz o saldo e avisa quando o resultado seria pior;
 * D. o impacto é conferido no ano da tela e nos vizinhos já gerados.
 */
import { describe, expect, test } from 'vitest';
import { anoDaChave } from '../../src/dominio/chaves';
import {
  alcanceDoRefazer, anosAConferir, contarAno, dataCalculada, gruposDoImpacto, impactoDaMudanca, impactosDaMudanca,
  linhasDoSaldo, preverRefazer, saldoDoRefazer, semDatasDescartadas, semImpacto, sugestoesMovidas,
} from '../../src/dominio/impacto';
import type { Premissa } from '../../src/dominio/motor/tipos';
import type { Registro } from '../../src/dominio/tipos';
import { PREMISSAS, cadeia, gerarComoApp } from './motor/bancoDeTeste';
import { T, tipos } from './motor/fixtures';

const reg = (id: string, data: string, extra: Partial<Registro> = {}): Registro => ({
  id, tipo_id: T.casamento, data, hora: null, titulo: 'Casamento', descricao: null, status: 'confirmado',
  origem: 'manual', chave_geracao: null, atualizado_em: `v-${id}`, ...extra,
});
const sugestao = (id: string, data: string, n: number, extra: Partial<Registro> = {}): Registro =>
  reg(id, data, { origem: 'motor', status: 'pendente', chave_geracao: `${T.casamento}:2027:${n}`, ...extra });
const regra = (dias: number[], extra: Partial<Premissa> = {}): Premissa => ({
  id: 'p-dia', modelo: 'dia_semana', tipo_alvo_id: T.casamento, parametros: { dias },
  forca: 'obrigatoria', ativa: true, descricao: 'Casamento no fim de semana', ordem: 10, ...extra,
});
const chavesDe = (registros: Registro[], ano: number) => new Map(registros
  .filter((r) => r.chave_geracao && anoDaChave(r.chave_geracao) === ano).map((r) => [r.chave_geracao!, r.data]));

// 2027: 06/03, 13/03, 20/03 e 27/03 são sábados; 14/03 é domingo
const marco = [
  sugestao('s1', '2027-03-06', 1),
  sugestao('s2', '2027-03-14', 2),
  sugestao('s3', '2027-03-20', 3),
  sugestao('c4', '2027-03-27', 4, { status: 'confirmado' }),
  sugestao('s5', '2027-04-03', 5),
  reg('manual', '2027-04-10'),
  sugestao('d6', '2027-04-17', 6, { status: 'descartado' }),
];

describe('alcance do Refazer (decisão B)', () => {
  // a regra deixa de aceitar domingo: só a sugestão de 14/03 ganha alerta
  const impacto = impactoDaMudanca({ ano: 2027, tipos, registros: marco, antes: [regra([6, 0])], depois: [regra([6])] });

  test('saem todas as pendentes do tipo, do primeiro conflito ao fim do ano, e não só a que ganhou alerta', () => {
    expect(impacto.ganham.map((r) => r.id)).toEqual(['s2']);
    const alcance = alcanceDoRefazer(impacto, marco);
    expect(alcance.sugestoes.map((r) => r.id)).toEqual(['s2', 's3', 's5']);
    expect(alcance.porTipo).toEqual([{ tipoId: T.casamento, tipoNome: 'Casamento', desde: '2027-03-14', quantidade: 3 }]);
  });

  test('nunca entra confirmado, lançado à mão, descartado, de outro tipo ou gerado para outro ano', () => {
    const outros = [
      ...marco,
      reg('outroTipo', '2027-03-21', { tipo_id: T.instrutiva, origem: 'motor', status: 'pendente', chave_geracao: `${T.instrutiva}:2027:1` }),
      sugestao('de2028', '2027-12-30', 9, { chave_geracao: `${T.casamento}:2028:1` }),
    ];
    const ids = alcanceDoRefazer(impacto, outros).sugestoes.map((r) => r.id);
    expect(ids).toEqual(['s2', 's3', 's5']);
    for (const fora of ['s1', 'c4', 'manual', 'd6', 'outroTipo', 'de2028']) expect(ids).not.toContain(fora);
  });

  test('o primeiro conflito pode ser um confirmado: as pendentes depois dele saem', () => {
    // 13/03 confirmado num sábado e a regra passa a exigir domingo: todos ganham alerta, o primeiro é o confirmado
    const registros = [sugestao('c1', '2027-03-06', 1, { status: 'confirmado' }), sugestao('s2', '2027-03-13', 2)];
    const i = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [regra([6])], depois: [regra([0])] });
    expect(alcanceDoRefazer(i, registros)).toMatchObject({ sugestoes: [{ id: 's2' }], porTipo: [{ desde: '2027-03-06', quantidade: 1 }] });
  });

  test('só confirmados e manuais em conflito: nada a refazer', () => {
    const registros = [sugestao('c1', '2027-03-06', 1, { status: 'confirmado' }), reg('m', '2027-03-13')];
    const i = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [regra([6])], depois: [regra([0])] });
    expect(i.ganham).toHaveLength(2);
    expect(alcanceDoRefazer(i, registros)).toEqual({ sugestoes: [], porTipo: [] });
  });
});

describe('sugestão movida à mão (decisão A)', () => {
  test('a data calculada sai da chave (data inteira) ou do começo do motivo que o Gerar grava', () => {
    expect(dataCalculada({ chave_geracao: `${T.escala}:2027-03-06`, descricao: 'qualquer texto' })).toBe('2027-03-06');
    expect(dataCalculada({ chave_geracao: `${T.instrutiva}:2027:2`, descricao: 'Sessão Instrutiva em dom, 14/03: 63 dias da anterior.' })).toBe('2027-03-14');
    expect(dataCalculada({ chave_geracao: `${T.extra}:2027:bimestre2:1`, descricao: 'Sessão Extra (irmandade) em qui, 08/04: atende todas as preferências.' })).toBe('2027-04-08');
    // sem como saber: descrição reescrita, vazia, chave só do mês, registro sem chave
    expect(dataCalculada({ chave_geracao: `${T.instrutiva}:2027:2`, descricao: 'combinado com o mestre' })).toBeNull();
    expect(dataCalculada({ chave_geracao: `${T.instrutiva}:2027:2`, descricao: null })).toBeNull();
    expect(dataCalculada({ chave_geracao: `${T.transmissao}:2027-03`, descricao: 'Transmissão: a Escala de 20/03 está a até 3 dias do dia 22.' })).toBeNull();
    expect(dataCalculada({ chave_geracao: null, descricao: 'Sessão Instrutiva em dom, 14/03: x.' })).toBeNull();
  });

  test('com data_gerada (migração 29), ela é a data calculada: a descrição pode acompanhar a data nova sem apagar o sinal', () => {
    // movida de dom 14/03 para sáb 20/03: a descrição já diz a data nova; a calculada continua sendo a que o Gerar gravou
    const movida = { chave_geracao: `${T.instrutiva}:2027:2`, descricao: 'Sessão Instrutiva em sáb, 20/03: sábado, 63 dias da anterior.', data_gerada: '2027-03-14' };
    expect(dataCalculada(movida)).toBe('2027-03-14');
    // descrição reescrita ou vazia, chave só do mês: com data_gerada dá para saber
    expect(dataCalculada({ chave_geracao: `${T.instrutiva}:2027:2`, descricao: 'combinado com o mestre', data_gerada: '2027-03-14' })).toBe('2027-03-14');
    expect(dataCalculada({ chave_geracao: `${T.transmissao}:2027-03`, descricao: null, data_gerada: '2027-03-20' })).toBe('2027-03-20');
    // sem data_gerada (registro antigo que o banco não conseguiu preencher): o método antigo
    expect(dataCalculada({ chave_geracao: `${T.instrutiva}:2027:2`, descricao: 'Sessão Instrutiva em dom, 14/03: x.', data_gerada: null })).toBe('2027-03-14');
    expect(dataCalculada({ chave_geracao: `${T.escala}:2027-03-06`, descricao: 'x', data_gerada: null })).toBe('2027-03-06');
    expect(dataCalculada({ chave_geracao: `${T.instrutiva}:2027:2`, descricao: 'combinado', data_gerada: null })).toBeNull();
    // registro que não veio do Gerar nunca tem data calculada
    expect(dataCalculada({ chave_geracao: null, descricao: null, data_gerada: '2027-03-14' })).toBeNull();
  });

  test('movida com a descrição já acertada: quem avisa é a data_gerada', () => {
    const motivo = (data: string) => `Casamento em sáb, ${data.slice(8)}/${data.slice(5, 7)}: atende todas as preferências.`;
    const lista = [
      sugestao('noLugar', '2027-03-06', 1, { descricao: motivo('2027-03-06'), data_gerada: '2027-03-06' }),
      sugestao('movida', '2027-03-20', 2, { descricao: motivo('2027-03-20'), data_gerada: '2027-03-13' }),
      sugestao('reescrita', '2027-03-27', 3, { descricao: 'data pedida pelos noivos', data_gerada: '2027-03-27' }),
    ];
    expect(sugestoesMovidas(lista, tipos)).toEqual({
      movidas: [{ id: 'movida', tipoNome: 'Casamento', data: '2027-03-20', calculada: '2027-03-13' }],
      incertas: [],
    });
  });

  test('toda sugestão que o Gerar de verdade cria tem a data calculada igual à data em que nasceu', () => {
    // se o motor mudar o texto do motivo, este teste avisa: é dele que a tela tira "foi movida à mão"
    const banco = cadeia(2026, 2027).filter((r) => r.origem === 'motor' && !/:\d{4}-\d{2}$/.test(r.chave_geracao!));
    expect(banco.length).toBeGreaterThan(100);
    const semData = banco.filter((r) => dataCalculada(r) !== r.data);
    expect(semData.map((r) => `${r.chave_geracao} ${r.data} "${r.descricao}"`)).toEqual([]);
  });

  test('movida: a data de hoje não é a calculada; incerta: não dá para saber; no lugar: fica de fora', () => {
    const motivo = (data: string) => `Casamento em sáb, ${data.slice(8)}/${data.slice(5, 7)}: atende todas as preferências.`;
    const lista = [
      sugestao('noLugar', '2027-03-06', 1, { descricao: motivo('2027-03-06') }),
      sugestao('movida', '2027-03-17', 2, { descricao: motivo('2027-03-13') }),
      sugestao('reescrita', '2027-03-20', 3, { descricao: 'data pedida pelos noivos' }),
      // movida para o mesmo dia e mês de outro ano: continua sendo movida
      sugestao('outroAno', '2028-03-27', 4, { descricao: motivo('2027-03-27') }),
    ];
    const { movidas, incertas } = sugestoesMovidas(lista, tipos);
    expect(movidas).toEqual([
      { id: 'movida', tipoNome: 'Casamento', data: '2027-03-17', calculada: '2027-03-13' },
      { id: 'outroAno', tipoNome: 'Casamento', data: '2028-03-27', calculada: '2027-03-27' },
    ]);
    expect(incertas).toEqual([{ id: 'reescrita', tipoNome: 'Casamento', data: '2027-03-20', calculada: null }]);
  });
});

describe('dois anos (decisão D)', () => {
  test('confere o ano da tela e os vizinhos já gerados; ano não gerado fica de fora', () => {
    const banco = cadeia(2026, 2027);
    expect(anosAConferir(banco, 2027)).toEqual([2026, 2027]);
    expect(anosAConferir(banco, 2026)).toEqual([2026, 2027]);
    expect(anosAConferir(banco, 2029)).toEqual([]);
  });

  test('regra do Quadro de Mestres mudada de quinta para quarta: 2026 e 2027 ganham alerta, cada um no seu bloco', () => {
    const banco = cadeia(2026, 2027).filter((r) => r.status !== 'descartado');
    const depois = PREMISSAS.map((p) => (p.id === 'seed-110' ? { ...p, parametros: { dias: [3] } } : p));
    const impactos = impactosDaMudanca({ ano: 2027, tipos, registros: banco, antes: PREMISSAS, depois });
    expect(impactos.map((i) => i.ano)).toEqual([2026, 2027]);
    for (const i of impactos) {
      expect(semImpacto(i)).toBe(false);
      const { pendentes, ficam, deOutroAno } = gruposDoImpacto(i);
      expect(pendentes.length).toBeGreaterThan(0);
      // cada bloco só traz registros do próprio ano, todos Quadro de Mestres pendentes
      expect(pendentes.every((r) => r.tipoId === T.quad && r.data.startsWith(String(i.ano)) && r.anoGerado === i.ano)).toBe(true);
      expect(ficam).toEqual([]);
      expect(deOutroAno).toEqual([]);
    }
    // olhando só o ano da tela, metade do impacto ficava de fora (o que a auditoria 8 achou)
    const soDaTela = impactoDaMudanca({ ano: 2027, tipos, registros: banco, antes: PREMISSAS, depois });
    expect(soDaTela.ganham.length).toBeLessThan(impactos.reduce((n, i) => n + i.ganham.length, 0));
  });

  test('sugestão pendente do ano vizinho não entra em "Confirmados": vai para o grupo do outro ano', () => {
    // a Instrutiva de 2026 (pendente) e a de 2027 ficam a 20 dias: com o intervalo mínimo obrigatório, o alerta
    // de 2027 aponta as duas
    const intervalo: Premissa = { id: 'p-int', modelo: 'intervalo', tipo_alvo_id: T.instrutiva, parametros: { minimo: 60 },
      forca: 'obrigatoria', ativa: true, descricao: 'Instrutiva: 60 dias', ordem: 1 };
    const registros = [
      reg('de2026', '2026-12-20', { tipo_id: T.instrutiva, origem: 'motor', status: 'pendente', chave_geracao: `${T.instrutiva}:2026:6` }),
      reg('de2027', '2027-01-09', { tipo_id: T.instrutiva, origem: 'motor', status: 'pendente', chave_geracao: `${T.instrutiva}:2027:1` }),
    ];
    const i = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [], depois: [intervalo] });
    const grupos = gruposDoImpacto(i);
    expect(grupos.ficam).toEqual([]);
    expect(grupos.pendentes.map((r) => r.id)).toEqual(['de2027']);
    expect(grupos.deOutroAno.map((r) => [r.id, r.anoGerado])).toEqual([['de2026', 2026]]);
    // e o Refazer de 2027 não a alcança
    expect(alcanceDoRefazer(i, registros).sugestoes.map((r) => r.id)).toEqual(['de2027']);
  });
});

describe('prévia e saldo do Refazer (decisão C)', () => {
  test('resultado pior: sem regra que gere o tipo de novo, as sugestões saem e não voltam', () => {
    const impacto = impactoDaMudanca({ ano: 2027, tipos, registros: marco, antes: [regra([6, 0])], depois: [regra([6])] });
    const alcance = alcanceDoRefazer(impacto, marco);
    const { saldo, sugestoes } = preverRefazer({
      ano: 2027, tipos, premissas: [regra([6])], registros: marco.filter((r) => r.status !== 'descartado'),
      remover: alcance.sugestoes, chaves: chavesDe(marco, 2027), descartadas: [],
    });
    expect(sugestoes).toEqual([]);
    expect(saldo.tipos).toEqual([{ tipoId: T.casamento, tipoNome: 'Casamento', antes: 6, depois: 3 }]);
    expect(saldo).toMatchObject({ obrigatoriosAntes: 1, obrigatoriosDepois: 0, pior: true });
    expect(linhasDoSaldo(saldo)).toEqual([
      'Casamento: 6 antes, 3 depois.',
      'Alertas obrigatórios em 2027: 1 antes, 0 depois.',
      'Avisos de preferência em 2027: nenhum, antes e depois.',
    ]);
  });

  test('mais alertas obrigatórios também é pior; mesma quantidade e menos alertas não é', () => {
    const contagem = (casamentos: number, obrigatorios: number) => ({ porTipo: new Map([[T.casamento, casamentos]]), obrigatorios, preferencias: 2 });
    const saldo = (antes: ReturnType<typeof contagem>, depois: ReturnType<typeof contagem>) =>
      saldoDoRefazer({ ano: 2027, tipos, antes, depois, tiposRefeitos: [T.casamento] });
    expect(saldo(contagem(4, 1), contagem(4, 3)).pior).toBe(true);
    expect(saldo(contagem(4, 1), contagem(3, 0)).pior).toBe(true);
    const melhor = saldo(contagem(4, 3), contagem(4, 0));
    expect(melhor.pior).toBe(false);
    expect(linhasDoSaldo(melhor)).toEqual([
      'Casamento: continua com 4.',
      'Alertas obrigatórios em 2027: 3 antes, 0 depois.',
      'Avisos de preferência em 2027: 2, antes e depois.',
    ]);
  });

  test('com as regras de verdade: a prévia bate com o que o Gerar faz depois de tirar as sugestões', () => {
    const banco = cadeia(2026, 2027);
    const depois = PREMISSAS.map((p) => (p.id === 'seed-110' ? { ...p, parametros: { dias: [3] } } : p));
    const daTela = banco.filter((r) => r.status !== 'descartado');
    const impacto = impactoDaMudanca({ ano: 2027, tipos, registros: daTela, antes: PREMISSAS, depois });
    const alcance = alcanceDoRefazer(impacto, daTela);
    expect(alcance.porTipo.map((t) => t.tipoId)).toEqual([T.quad]);
    const previa = preverRefazer({
      ano: 2027, tipos, premissas: depois, registros: daTela, remover: alcance.sugestoes, chaves: chavesDe(banco, 2027), descartadas: [],
    });
    // aplicar de verdade: tirar do banco e gerar como o app
    const ids = new Set(alcance.sugestoes.map((r) => r.id));
    const aplicado = gerarComoApp(2027, banco.filter((r) => !ids.has(r.id)), depois).final;
    const real = contarAno({ ano: 2027, tipos, premissas: depois, registros: aplicado });
    const antes = contarAno({ ano: 2027, tipos, premissas: depois, registros: daTela });
    expect(previa.saldo).toEqual(saldoDoRefazer({ ano: 2027, tipos, antes, depois: real, tiposRefeitos: [T.quad] }));
    // os Quadros voltam, agora na quarta: o alerta de dia da semana some e nenhum tipo perde sessão
    const quad = previa.saldo.tipos.find((t) => t.tipoId === T.quad)!;
    expect(quad.depois).toBeGreaterThanOrEqual(quad.antes);
    expect(previa.saldo.obrigatoriosDepois).toBeLessThan(previa.saldo.obrigatoriosAntes);
    expect(previa.saldo.pior).toBe(false);
    expect(previa.sugestoes.filter((s) => s.tipoId === T.quad).length).toBe(quad.depois);
  });

  test('a data de uma descartada não volta para o mesmo tipo', () => {
    const descartadas = [{ tipo_id: T.quad, data: '2027-03-10' }];
    const s = (tipoId: string, data: string, n: number) => ({ tipoId, data, hora: null, titulo: 'x', chaveGeracao: `${tipoId}:2027:${n}`,
      premissaId: 'p', motivo: '', status: 'pendente' as const });
    const lista = [s(T.quad, '2027-03-10', 2), s(T.quad, '2027-05-12', 3), s(T.direcao, '2027-03-10', 1)];
    expect(semDatasDescartadas(lista, descartadas).map((x) => x.chaveGeracao)).toEqual([`${T.quad}:2027:3`, `${T.direcao}:2027:1`]);
    expect(semDatasDescartadas(lista, [])).toBe(lista);

    // no Refazer inteiro: um Quadro descartado no ano, e nenhuma sugestão da prévia cai no dia dele
    const banco = cadeia(2026, 2027);
    const quadros = banco.filter((r) => r.tipo_id === T.quad && r.data.startsWith('2027')).sort((a, b) => a.data.localeCompare(b.data));
    const descartado = quadros[2];
    const comDescarte = banco.map((r) => (r.id === descartado.id ? { ...r, status: 'descartado' as const } : r));
    const daTela = comDescarte.filter((r) => r.status !== 'descartado');
    const depois = PREMISSAS.map((p) => (p.id === 'seed-112' ? { ...p, parametros: { minimo: 90, maximo: 110 }, forca: 'obrigatoria' as const } : p));
    const impacto = impactoDaMudanca({ ano: 2027, tipos, registros: daTela, antes: PREMISSAS, depois });
    const alcance = alcanceDoRefazer(impacto, daTela);
    expect(alcance.sugestoes.length).toBeGreaterThan(0);
    expect(alcance.sugestoes.map((r) => r.id)).not.toContain(descartado.id);
    const previa = preverRefazer({
      ano: 2027, tipos, premissas: depois, registros: daTela, remover: alcance.sugestoes, chaves: chavesDe(comDescarte, 2027),
      descartadas: [{ tipo_id: T.quad, data: descartado.data }],
    });
    expect(previa.sugestoes.filter((x) => x.tipoId === T.quad).map((x) => x.data)).not.toContain(descartado.data);
    expect(previa.depois.some((r) => r.id === descartado.id)).toBe(false);
  });
});
