/** Importação do calendário regional: leitura do CSV, datas, horas, jeito, mapeamento, duplicados e prévia. Dados fictícios. */
import { describe, expect, it } from 'vitest';
import {
  alertasDaImportacao, chaveDuplicado, dataSemAno, decodificarTexto, interpretarData, interpretarHora, interpretarJeito,
  lerCsv, lerMapeamentoSalvo, linhasParaGravar, mapeamentoParaSalvar, modeloCsv, montarPlanilha, montarPrevia,
  nomeDaColuna, resumirPrevia, sugerirMapeamento, tituloNormalizado, type MapaColunas,
} from '../../src/dominio/importacao';
import type { Premissa } from '../../src/dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';

describe('lerCsv', () => {
  it('lê com ponto e vírgula, tira o BOM e aceita \\r\\n', () => {
    expect(lerCsv('\uFEFFdata;titulo\r\n01/02/2027;Encontro\r\n')).toEqual([['data', 'titulo'], ['01/02/2027', 'Encontro']]);
  });
  it('descobre a vírgula como separador pela primeira linha', () => {
    expect(lerCsv('data,titulo,hora\n2027-02-01,Encontro; com ponto e vírgula,19:30')).toEqual(
      [['data', 'titulo', 'hora'], ['2027-02-01', 'Encontro; com ponto e vírgula', '19:30']]);
  });
  it('campo entre aspas: separador, quebra de linha e aspas dobradas dentro', () => {
    expect(lerCsv('data;titulo;descricao\n01/02/2027;"Encontro; parte 1";"linha 1\nlinha 2 com ""aspas"""')).toEqual(
      [['data', 'titulo', 'descricao'], ['01/02/2027', 'Encontro; parte 1', 'linha 1\nlinha 2 com "aspas"']]);
  });
  it('o separador dentro das aspas do cabeçalho não entra na conta', () => {
    expect(lerCsv('"a;b;c",x,y\n1,2,3')[0]).toEqual(['a;b;c', 'x', 'y']);
  });
  it('linha vazia continua na lista (o número da linha bate com o do arquivo); arquivo vazio dá lista vazia', () => {
    expect(lerCsv('a;b\n\n1;2')).toEqual([['a', 'b'], [''], ['1', '2']]);
    expect(lerCsv('')).toEqual([]);
    expect(lerCsv('\uFEFF')).toEqual([]);
  });
  it('aspas no meio de um campo sem aspas ficam como estão; fim de linha só com \\r também vale', () => {
    expect(lerCsv('a;b\r1;5" de largura\r')).toEqual([['a', 'b'], ['1', '5" de largura']]);
  });
  it('separado por tabulação (colado do Excel)', () => {
    expect(lerCsv('data\ttitulo\n01/02/2027\tEncontro, com vírgula')).toEqual([['data', 'titulo'], ['01/02/2027', 'Encontro, com vírgula']]);
  });
});

describe('decodificarTexto', () => {
  it('UTF-8 com acento; e o CSV do Excel do Windows (Windows-1252)', () => {
    expect(decodificarTexto(new TextEncoder().encode('Informação'))).toBe('Informação');
    // "ção" em Windows-1252: e7 e3 6f
    expect(decodificarTexto(new Uint8Array([0x49, 0x6e, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0xe7, 0xe3, 0x6f]))).toBe('Informação');
  });
});

describe('montarPlanilha', () => {
  it('a primeira linha com conteúdo é o cabeçalho; linhas vazias saem e o número da linha é o do arquivo', () => {
    const p = montarPlanilha([[''], ['data', 'titulo', ''], ['01/02/2027', 'A'], ['', ''], [null, 'B']]);
    expect(p.cabecalho).toEqual(['data', 'titulo']);
    expect(p.linhas).toEqual([{ n: 3, celulas: ['01/02/2027', 'A'] }, { n: 5, celulas: [null, 'B'] }]);
  });
  it('planilha sem nada', () => {
    expect(montarPlanilha([])).toEqual({ cabecalho: [], linhas: [] });
    expect(montarPlanilha([['', null]])).toEqual({ cabecalho: [], linhas: [] });
  });
  it('coluna sem nome no cabeçalho ganha uma letra', () => {
    expect(nomeDaColuna(['Data', ''], 0)).toBe('Data');
    expect(nomeDaColuna(['Data', ''], 1)).toBe('Coluna B');
    expect(nomeDaColuna(['Data'], 2)).toBe('Coluna C');
  });
});

describe('interpretarData', () => {
  const data = (c: Parameters<typeof interpretarData>[0], ano: number | null = 2027) => {
    const r = interpretarData(c, ano);
    return r.ok ? r.valor : `erro: ${r.motivo}`;
  };
  it('dd/mm/aaaa, com barra, traço ou ponto, e com um dígito só', () => {
    expect(data('05/03/2027')).toBe('2027-03-05');
    expect(data(' 5/3/2027 ')).toBe('2027-03-05');
    expect(data('05-03-2027')).toBe('2027-03-05');
    expect(data('05.03.2027')).toBe('2027-03-05');
    expect(data('05/03/27')).toBe('2027-03-05');
  });
  it('dd/mm usa o ano escolhido; sem ano escolhido é erro', () => {
    expect(data('10/09', 2028)).toBe('2028-09-10');
    expect(data('10/09', null)).toMatch(/data sem ano/);
    expect(dataSemAno('10/09')).toBe(true);
    expect(dataSemAno('10/09/2027')).toBe(false);
    expect(dataSemAno(46000)).toBe(false);
  });
  it('aaaa-mm-dd, também com hora depois', () => {
    expect(data('2027-03-05')).toBe('2027-03-05');
    expect(data('2027-03-05T00:00:00.000Z')).toBe('2027-03-05');
  });
  it('célula de data do Excel: objeto Date (meia-noite UTC) e número de série', () => {
    expect(data(new Date(Date.UTC(2027, 2, 5)))).toBe('2027-03-05');
    // 05/03/2027 é o dia 46451 do Excel
    expect(data(46451)).toBe('2027-03-05');
    expect(data(12)).toMatch(/não reconhecida/);
  });
  it('datas que não existem, vazias ou que não são data', () => {
    expect(data('31/02/2027')).toMatch(/data que não existe/);
    expect(data('29/02', 2027)).toMatch(/data que não existe/);
    expect(data('29/02', 2028)).toBe('2028-02-29');
    expect(data('13/13/2027')).toMatch(/data que não existe/);
    expect(data('')).toBe('erro: sem data');
    expect(data(null)).toBe('erro: sem data');
    expect(data('março')).toMatch(/não reconhecida: "março"/);
    expect(data('05/03/1800')).toMatch(/ano fora do esperado/);
    expect(data(new Date(NaN))).toMatch(/não reconhecida/);
  });
});

describe('interpretarHora', () => {
  const hora = (c: Parameters<typeof interpretarHora>[0]) => { const r = interpretarHora(c); return r.ok ? r.valor : `erro: ${r.motivo}`; };
  it('vazia é sem hora', () => {
    expect(hora('')).toBeNull(); expect(hora(null)).toBeNull(); expect(hora(undefined)).toBeNull(); expect(hora(' - ')).toBeNull();
  });
  it('formatos de texto', () => {
    expect(hora('19:30')).toBe('19:30');
    expect(hora('9:05')).toBe('09:05');
    expect(hora('19:30:00')).toBe('19:30');
    expect(hora('19h30')).toBe('19:30');
    expect(hora('19h')).toBe('19:00');
    expect(hora('19 h')).toBe('19:00');
    expect(hora('19H30min')).toBe('19:30');
    expect(hora('8')).toBe('08:00');
  });
  it('célula de hora do Excel: fração do dia ou Date', () => {
    expect(hora(0.8125)).toBe('19:30');
    expect(hora(new Date(Date.UTC(1899, 11, 30, 19, 30)))).toBe('19:30');
    expect(hora(20)).toBe('20:00');
  });
  it('hora que não existe ou não é hora', () => {
    expect(hora('25:00')).toMatch(/hora que não existe/);
    expect(hora('19:75')).toMatch(/hora que não existe/);
    expect(hora('à noite')).toMatch(/hora não reconhecida: "à noite"/);
    expect(hora(19.5)).toMatch(/hora não reconhecida/);
  });
});

describe('interpretarJeito', () => {
  it('evento e informação, com acento, maiúscula e abreviado', () => {
    for (const v of ['evento', 'Evento', 'EVENTO ', 'e', 'sim', 'Sim', 'S', 'x', 'alerta', 'com alerta', true]) {
      expect(interpretarJeito(v, 'informacao'), String(v)).toEqual({ jeito: 'evento', reconhecido: true });
    }
    for (const v of ['informação', 'Informacao', 'info', 'Info.', 'não', 'Nao', 'n', 'sem alerta', 'aviso', 'aniversário', false]) {
      expect(interpretarJeito(v, 'evento'), String(v)).toEqual({ jeito: 'informacao', reconhecido: true });
    }
  });
  it('sessão, com ou sem acento, é o terceiro jeito', () => {
    for (const v of ['sessão', 'sessao', 'Sessão', ' SESSAO ', 'sessões']) {
      expect(interpretarJeito(v, 'evento'), v).toEqual({ jeito: 'sessao', reconhecido: true });
    }
    expect(interpretarJeito('', 'sessao')).toEqual({ jeito: 'sessao', reconhecido: true });
    expect(interpretarJeito('encontro', 'sessao')).toEqual({ jeito: 'evento', reconhecido: true });
  });
  it('vazio é o padrão do arquivo; valor desconhecido fica no padrão e avisa', () => {
    expect(interpretarJeito('', 'informacao')).toEqual({ jeito: 'informacao', reconhecido: true });
    expect(interpretarJeito(null, 'evento')).toEqual({ jeito: 'evento', reconhecido: true });
    expect(interpretarJeito('talvez', 'evento')).toEqual({ jeito: 'evento', reconhecido: false });
  });
});

describe('título normalizado e duplicados', () => {
  it('sem acento, sem maiúscula e sem espaços', () => {
    expect(tituloNormalizado('  N. Samaúma  ')).toBe('n.samauma');
    expect(tituloNormalizado('Sessão\u00a0 de\tAÇÃO')).toBe('sessaodeacao');
    expect(chaveDuplicado('2027-09-10', 'Aniversário N. Samaúma')).toBe(chaveDuplicado('2027-09-10', 'aniversario n.samauma'));
    expect(chaveDuplicado('2027-09-10', 'Encontro')).not.toBe(chaveDuplicado('2027-09-11', 'Encontro'));
    expect(chaveDuplicado('2027-09-10', 'Encontro A')).not.toBe(chaveDuplicado('2027-09-10', 'Encontro B'));
  });
});

describe('sugerirMapeamento', () => {
  it('pelo cabeçalho do modelo', () => {
    expect(sugerirMapeamento(['data', 'titulo', 'jeito', 'hora', 'descricao'])).toEqual({ data: 0, titulo: 1, jeito: 2, hora: 3, descricao: 4 });
  });
  it('por nomes parecidos, com acento e maiúscula; "alerta" é a coluna do jeito', () => {
    expect(sugerirMapeamento(['Dia', 'Horário', 'Evento', 'Observações', 'Alerta']))
      .toEqual({ data: 0, hora: 1, titulo: 2, descricao: 3, jeito: 4 });
    expect(sugerirMapeamento(['Data do evento', 'Título / tema'])).toMatchObject({ data: 0, titulo: 1, hora: null });
  });
  it('sem nome conhecido, fica por escolher', () => {
    expect(sugerirMapeamento(['A', 'B'])).toEqual({ data: null, titulo: null, hora: null, descricao: null, jeito: null });
  });
  it('o último mapeamento gravado ganha dos nomes comuns', () => {
    const salvo = { colunas: { data: 'Quando será', titulo: 'O quê' }, jeitoPadrao: 'informacao' as const };
    expect(sugerirMapeamento(['O quê', 'Evento', 'quando sera'], salvo)).toMatchObject({ titulo: 0, data: 2 });
    // coluna do mapeamento antigo que não existe neste arquivo: cai nos nomes comuns
    expect(sugerirMapeamento(['Data', 'Evento'], salvo)).toMatchObject({ data: 0, titulo: 1 });
  });
  it('gravar e ler de volta o mapeamento', () => {
    const cab = ['Dia', 'Evento', 'Obs'];
    const mapa: MapaColunas = { data: 0, titulo: 1, hora: null, descricao: 2, jeito: null };
    const salvo = mapeamentoParaSalvar(cab, mapa, 'informacao');
    expect(salvo).toEqual({ colunas: { data: 'Dia', titulo: 'Evento', descricao: 'Obs' }, jeitoPadrao: 'informacao' });
    expect(lerMapeamentoSalvo(JSON.parse(JSON.stringify(salvo)))).toEqual(salvo);
    expect(sugerirMapeamento(cab, salvo)).toEqual(mapa);
    expect(lerMapeamentoSalvo(null)).toBeNull();
    expect(lerMapeamentoSalvo({})).toBeNull();
    expect(lerMapeamentoSalvo({ colunas: { data: 5, titulo: 'T' }, jeitoPadrao: 'x' })).toEqual({ colunas: { titulo: 'T' }, jeitoPadrao: 'evento' });
  });
});

describe('montarPrevia', () => {
  const csv = [
    'data;titulo;jeito;hora;descricao',
    '15/03/2027;Encontro de exemplo;evento;09:00;Detalhe',
    '20/04/2027;Aniversário do Núcleo Exemplo;informação;;',
    '31/02/2027;Data impossível;evento;;',
    '21/04/2027;;evento;;',
    '22/04/2027;Hora errada;evento;25h;',
    '15/03/2027;ENCONTRO  DE EXEMPLO;evento;;',
    '10/05/2027;Já gravado antes;;;',
    '11/05;Sem ano;talvez;;',
  ].join('\n');
  const planilha = montarPlanilha(lerCsv(csv));
  const mapa = sugerirMapeamento(planilha.cabecalho);
  const existentes = [{ data: '2027-05-10', titulo: 'ja gravado ANTES' }];
  const previa = montarPrevia(planilha, mapa, { anoPadrao: 2027, jeitoPadrao: 'informacao' }, existentes);

  it('lê cada linha e diz a situação', () => {
    expect(previa.map((l) => [l.n, l.situacao, l.motivo])).toEqual([
      [2, 'nova', null],
      [3, 'nova', null],
      [4, 'invalida', 'data que não existe: "31/02/2027"'],
      [5, 'invalida', 'sem título'],
      [6, 'invalida', 'hora que não existe: "25h"'],
      [7, 'repetida', null],
      [8, 'ja_existe', null],
      [9, 'nova', null],
    ]);
    expect(previa[0]).toMatchObject({ data: '2027-03-15', hora: '09:00', titulo: 'Encontro de exemplo', descricao: 'Detalhe', jeito: 'evento' });
    expect(previa[1]).toMatchObject({ data: '2027-04-20', hora: null, descricao: null, jeito: 'informacao' });
  });
  it('célula de jeito vazia usa o padrão; valor desconhecido usa o padrão e deixa uma nota', () => {
    expect(previa[6].jeito).toBe('informacao');
    expect(previa[7]).toMatchObject({ data: '2027-05-11', jeito: 'informacao', nota: 'jeito "talvez" não reconhecido: ficou informação' });
    expect(previa[0].nota).toBeNull();
  });
  it('o jeito trocado na prévia vale mais do que a planilha, e tira a nota', () => {
    const trocada = montarPrevia(planilha, mapa, { anoPadrao: 2027, jeitoPadrao: 'informacao', jeitos: { 2: 'informacao', 9: 'evento' } }, existentes);
    expect(trocada[0].jeito).toBe('informacao');
    expect(trocada[7]).toMatchObject({ jeito: 'evento', nota: null });
  });
  it('sem coluna de jeito, todas as linhas ficam com o padrão do arquivo', () => {
    const p = montarPlanilha(lerCsv('data;titulo\n01/06/2027;A\n02/06/2027;B'));
    const m = sugerirMapeamento(p.cabecalho);
    expect(montarPrevia(p, m, { anoPadrao: null, jeitoPadrao: 'evento' }, []).map((l) => l.jeito)).toEqual(['evento', 'evento']);
    expect(montarPrevia(p, m, { anoPadrao: null, jeitoPadrao: 'informacao' }, []).map((l) => l.jeito)).toEqual(['informacao', 'informacao']);
  });
  it('resumo e linhas para gravar: só as novas que continuam marcadas', () => {
    expect(resumirPrevia(previa, new Set())).toEqual({ total: 8, novas: 3, marcadas: 3, invalidas: 3, jaExistem: 1, repetidas: 1 });
    expect(resumirPrevia(previa, new Set([3, 4]))).toMatchObject({ novas: 3, marcadas: 2 });
    expect(linhasParaGravar(previa, new Set([3]))).toEqual([
      { data: '2027-03-15', hora: '09:00', titulo: 'Encontro de exemplo', descricao: 'Detalhe', jeito: 'evento' },
      { data: '2027-05-11', hora: null, titulo: 'Sem ano', descricao: null, jeito: 'informacao' },
    ]);
  });
  it('reimportar a mesma planilha depois de gravada: nada novo', () => {
    const gravadas = linhasParaGravar(previa, new Set()).map((l) => ({ data: l.data, titulo: l.titulo }));
    const deNovo = montarPrevia(planilha, mapa, { anoPadrao: 2027, jeitoPadrao: 'informacao' }, [...existentes, ...gravadas]);
    expect(resumirPrevia(deNovo, new Set())).toMatchObject({ novas: 0, jaExistem: 5, repetidas: 0, invalidas: 3 });
  });
  it('células do .xlsx: data e hora como Date, título como número', () => {
    const p = montarPlanilha([['Data', 'Título', 'Hora'], [new Date(Date.UTC(2027, 5, 12)), 2027, new Date(Date.UTC(1899, 11, 30, 8, 0))]]);
    expect(montarPrevia(p, sugerirMapeamento(p.cabecalho), { anoPadrao: null, jeitoPadrao: 'evento' }, [])[0])
      .toMatchObject({ situacao: 'nova', data: '2027-06-12', titulo: '2027', hora: '08:00' });
  });
});

describe('alertasDaImportacao', () => {
  const ESCALA = 't-escala'; const REGIONAL = 't-regional';
  const tipos: TipoRegistro[] = [
    { id: ESCALA, codigo: null, nome: 'Sessão de Escala', categoria: 'evento', cor: '#000000', e_sessao: true },
    { id: REGIONAL, codigo: 'regional', nome: 'Regional', categoria: 'evento', cor: '#7c3aed', e_sessao: false },
  ];
  const regra: Premissa = { id: 'p-regional', modelo: 'evento_regional', tipo_alvo_id: null, parametros: {}, forca: 'obrigatoria', ativa: true, descricao: 'x', ordem: 6 };
  const sessao: Registro = { id: 's1', tipo_id: ESCALA, data: '2027-03-06', hora: null, titulo: 'Sessão de Escala', descricao: null,
    status: 'confirmado', origem: 'motor', chave_geracao: null, atualizado_em: '' };
  const linha = (data: string, jeito: 'evento' | 'sessao' | 'informacao' = 'evento') => ({ data, hora: null, titulo: 'Encontro de exemplo', descricao: null, jeito });
  const base = { premissas: [regra], tipos, registros: [sessao] };

  it('evento novo no dia de uma sessão já lançada: um alerta, com a sessão e a data', () => {
    const alertas = alertasDaImportacao(base, [linha('2027-03-06'), linha('2027-03-07')], REGIONAL);
    expect(alertas).toEqual([{ chave: 'p-regional:s1', forca: 'obrigatoria',
      mensagem: 'Sessão de Escala em 06/03: mesmo dia do evento regional "Encontro de exemplo"',
      sessao: { id: 's1', data: '2027-03-06', titulo: 'Sessão de Escala' } }]);
  });
  it('sessão regional nova no dia de uma sessão do núcleo: alerta igual ao do evento', () => {
    expect(alertasDaImportacao(base, [linha('2027-03-06', 'sessao')], REGIONAL).map((a) => a.chave)).toEqual(['p-regional:s1']);
  });
  it('informação no mesmo dia não gera alerta; premissa desligada também não', () => {
    expect(alertasDaImportacao(base, [linha('2027-03-06', 'informacao')], REGIONAL)).toEqual([]);
    expect(alertasDaImportacao({ ...base, premissas: [{ ...regra, ativa: false }] }, [linha('2027-03-06')], REGIONAL)).toEqual([]);
    expect(alertasDaImportacao(base, [linha('2027-03-06')], null)).toEqual([]);
  });
  it('sessão que já tinha alerta por outro evento regional não aparece como alerta novo', () => {
    const jaLa: Registro = { ...sessao, id: 'r1', tipo_id: REGIONAL, origem: 'regional', titulo: 'Outro encontro' };
    expect(alertasDaImportacao({ ...base, registros: [sessao, jaLa] }, [linha('2027-03-06')], REGIONAL)).toEqual([]);
  });
});

describe('modelo de planilha', () => {
  it('o próprio modelo é lido sem ajuste: três linhas novas, uma de cada jeito', () => {
    const texto = modeloCsv(2027);
    expect(texto.startsWith('\uFEFFdata;titulo;jeito;hora;descricao\r\n')).toBe(true);
    const p = montarPlanilha(lerCsv(texto));
    const mapa = sugerirMapeamento(p.cabecalho);
    expect(Object.values(mapa).every((i) => i !== null)).toBe(true);
    const previa = montarPrevia(p, mapa, { anoPadrao: null, jeitoPadrao: 'evento' }, []);
    expect(previa.map((l) => [l.situacao, l.jeito, l.data, l.hora])).toEqual([
      ['nova', 'evento', '2027-03-15', '09:00'], ['nova', 'sessao', '2027-04-10', '20:00'], ['nova', 'informacao', '2027-04-20', null]]);
  });
});
