/**
 * Tela "Importar regional" (Mais): escolher a planilha, mapear as colunas, conferir a prévia (inválidas, duplicadas
 * e alertas), gravar e desfazer. Com o Supabase de mentira; a planilha e os registros são fictícios.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NIVEL_EDICAO, NIVEL_PARCIAL, TIPO_ESCALA, banco, entrarComo, reiniciarBanco, supabaseFalso } from './apoio/supabaseFalso';
import { assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, prepararNavegador, texto, titulo } from './apoio/tela';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/supabaseFalso')).supabaseFalso }));

const { default: App } = await import('../../src/app/App');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');
const { esquecerRascunhoDeImportacao } = await import('../../src/app/paginas/mais/ImportarRegional');
const { lerPlanilha, ArquivoNaoAceito } = await import('../../src/app/lerPlanilha');

const TIPO_REGIONAL = '00000000-0000-4000-8000-000000000011';
const TIPO_REGIONAL_INFO = '00000000-0000-4000-8000-000000000012';
const ID_SESSAO = '00000000-0000-4000-8000-0000000000f1';
const ID_LOTE = '00000000-0000-4000-8000-0000000000a1';
const agora = new Date().toISOString();

const CSV = [
  'data;titulo;jeito;hora;descricao',
  '06/03/2031;Encontro de exemplo;evento;09:00;Detalhe',
  '20/04/2031;Aniversário do Núcleo Exemplo;informação;;',
  '31/02/2031;Data impossível;evento;;',
  '10/05/2031;JÁ GRAVADO  ANTES;evento;;',
  '06/03/2031;encontro de exemplo;evento;;',
].join('\r\n');

/** Planilha .xlsx mínima (fictícia): cabeçalho Data/Título/Hora, uma linha com célula de data e de hora, outra com texto. */
const XLSX_B64 = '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';

let chamadas: { nome: string; args: unknown }[] = [];

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  esquecerRascunhoDeImportacao();
  definirVersaoMinimaParaTeste(null);
  chamadas = [];
  const original = console.error;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { if (args[0] !== 'Erro na tela') original(...args); });
  banco.tabelas.tipos_registro.push(
    { id: TIPO_REGIONAL, codigo: 'regional', nome: 'Regional', categoria: 'evento', cor: '#7c3aed', e_sessao: false },
    { id: TIPO_REGIONAL_INFO, codigo: 'regional_info', nome: 'Informação Regional', categoria: 'informacao', cor: '#7c3aed', e_sessao: false },
  );
  banco.tabelas.premissas = [{ id: '00000000-0000-4000-8000-0000000000b9', modelo: 'evento_regional', tipo_alvo_id: null, parametros: {},
    forca: 'obrigatoria', ativa: true, descricao: 'Evento regional no mesmo dia de uma sessão do núcleo.', ordem: 6, atualizado_em: agora }];
  banco.tabelas.registros = [
    { id: ID_SESSAO, tipo_id: TIPO_ESCALA, data: '2031-03-06', hora: null, titulo: 'Sessão de Escala', descricao: null,
      status: 'confirmado', origem: 'motor', chave_geracao: null, atualizado_em: agora },
    { id: '00000000-0000-4000-8000-0000000000f2', tipo_id: TIPO_REGIONAL, data: '2031-05-10', hora: null, titulo: 'Já gravado antes',
      descricao: null, status: 'confirmado', origem: 'regional', chave_geracao: null, atualizado_em: agora },
  ];
  banco.tabelas.lotes_importacao = [];
  supabaseFalso.rpc.mockImplementation(async (nome: string, args?: unknown) => {
    chamadas.push({ nome, args });
    if (nome === 'importar_regional') {
      const linhas = (args as { p_linhas: unknown[] }).p_linhas;
      banco.tabelas.lotes_importacao = [{ id: ID_LOTE, criado_em: agora, criado_por: null, arquivo_nome: 'agenda.csv',
        mapeamento: (args as { p_mapeamento: unknown }).p_mapeamento, quantidade: linhas.length }];
      return { data: { lote_id: ID_LOTE, gravados: linhas.length, pulados: 0 }, error: null } as never;
    }
    if (nome === 'desfazer_lote_importacao') { banco.tabelas.lotes_importacao = []; return { data: 2, error: null } as never; }
    return { data: null, error: null } as never;
  });
});
afterEach(desmontarTudo);

async function abrir(rota = '/mais/importar-regional'): Promise<void> {
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => !texto().includes('Carregando…') && document.querySelector('h1') !== null, `a tela de ${rota} aparecer`);
  await assentar(20);
}

const campoArquivo = () => document.querySelector('input[type="file"]') as HTMLInputElement;
async function escolherArquivo(arquivo: File): Promise<void> {
  const campo = campoArquivo();
  Object.defineProperty(campo, 'files', { configurable: true, value: [arquivo] });
  await act(async () => { campo.dispatchEvent(new Event('change', { bubbles: true })); });
}
const csv = (conteudo = CSV, nome = 'agenda.csv') => new File([conteudo], nome, { type: 'text/csv' });
async function escolher(campo: HTMLSelectElement, valor: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  await act(async () => { setter.call(campo, valor); campo.dispatchEvent(new Event('change', { bubbles: true })); });
}
const seletor = (rotulo: string) => [...document.querySelectorAll('label')]
  .find((l) => l.textContent?.startsWith(rotulo))?.querySelector('select') as HTMLSelectElement;
const linhasDaPrevia = () => [...document.querySelectorAll('.linha-previa')];
const linha = (n: number) => linhasDaPrevia().find((li) => li.textContent?.includes(`linha ${n}`)) as HTMLElement;
const gravar = () => botao(/^Gravar \d+ registros?$/);
async function previaPronta(): Promise<void> {
  await esperar(() => linhasDaPrevia().length > 0 && !texto().includes('Conferindo o que já está'), 'a prévia aparecer');
  await assentar(20);
}

describe('Importar regional: acesso e estado inicial', () => {
  it('editor: a tela abre, aparece em Mais, e o histórico vazio diz que não há planilha', async () => {
    entrarComo(NIVEL_EDICAO);
    await abrir('/mais');
    expect([...document.querySelectorAll('a')].some((a) => a.getAttribute('href') === '#/mais/importar-regional' && a.textContent?.includes('Importar regional'))).toBe(true);
    await desmontarTudo();
    await abrir();
    expect(titulo()).toBe('Importar regional');
    expect(texto()).toContain('Nenhuma planilha gravada ainda.');
    expect(botao(/Escolher arquivo/)).toBeDefined();
    expect(campoArquivo().accept).toContain('.xlsx');
    expect(campoArquivo().accept).toContain('.csv');
  });

  it('quem só visualiza não chega à tela', async () => {
    entrarComo(NIVEL_PARCIAL);
    await abrir();
    expect(window.location.hash).toBe('#/');
    expect(texto()).not.toContain('Importar regional');
  });

  it('"Baixar modelo de planilha" entrega um CSV com o cabeçalho e os exemplos', async () => {
    entrarComo(NIVEL_EDICAO);
    await abrir();
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { blobs.push(b); return 'blob:teste'; }, revokeObjectURL: () => {} }));
    const cliques: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { cliques.push(this.download); });
    await clicar(botao(/Baixar modelo de planilha/)!);
    expect(cliques).toEqual(['modelo-agenda-regional.csv']);
    const conteudo = await blobs[0].text();
    expect(conteudo).toContain('data;titulo;jeito;hora;descricao');
    expect(conteudo.trim().split('\r\n')).toHaveLength(4);
  });
});

describe('Importar regional: da planilha à gravação', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));

  it('sugere as colunas, mostra a prévia com inválida, duplicadas e o alerta, e grava só o que é novo', async () => {
    await abrir();
    await escolherArquivo(csv());
    await previaPronta();

    // colunas sugeridas pelo cabeçalho
    expect(texto()).toContain('agenda.csv');
    expect(seletor('Data').selectedOptions[0].textContent).toBe('data');
    expect(seletor('Título').selectedOptions[0].textContent).toBe('titulo');
    expect(seletor('Hora').selectedOptions[0].textContent).toBe('hora');
    expect(seletor('Jeito (evento').selectedOptions[0].textContent).toBe('jeito');

    // prévia
    expect(linhasDaPrevia()).toHaveLength(5);
    expect(linha(2).className).toContain('nova');
    expect(linha(2).textContent).toContain('06/03/2031');
    expect(linha(2).textContent).toContain('09h00');
    expect(linha(4).textContent).toContain('Não entra: data que não existe: "31/02/2031"');
    expect(linha(5).textContent).toContain('Já existe, será pulado');
    expect(linha(6).textContent).toContain('Repetido no arquivo, será pulado');
    expect((linha(4).querySelector('input[type="checkbox"]') as HTMLInputElement).disabled).toBe(true);
    expect((linha(5).querySelector('input[type="checkbox"]') as HTMLInputElement).disabled).toBe(true);
    expect((linha(2).querySelector('select.jeito') as HTMLSelectElement).value).toBe('evento');
    expect((linha(3).querySelector('select.jeito') as HTMLSelectElement).value).toBe('informacao');
    expect(texto()).toContain('2 linhas serão gravadas');
    expect(texto()).toContain('2 já existem e serão puladas');
    expect(texto()).toContain('1 com problema');

    // alerta: a sessão já lançada em 06/03, com link para o dia
    await esperar(() => texto().includes('1 sessão do núcleo fica com alerta'), 'o alerta aparecer');
    expect(texto()).toContain('Sessão de Escala em 06/03: mesmo dia do evento regional "Encontro de exemplo"');
    const link = document.querySelector('.alertas-importacao a.abrir') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('#/?dia=2031-03-06');
    expect(link.textContent).toContain('06/03/2031');

    // gravar: pede confirmação e manda só as duas linhas novas
    await clicar(gravar()!);
    expect(texto()).toContain('Gravar 2 registros regionais?');
    expect(chamadas).toEqual([]);
    await clicar(botao('Gravar')!);
    await esperar(() => texto().includes('Planilha gravada'), 'o saldo aparecer');
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].nome).toBe('importar_regional');
    expect(chamadas[0].args).toEqual({
      p_arquivo: 'agenda.csv',
      p_mapeamento: { colunas: { data: 'data', titulo: 'titulo', hora: 'hora', descricao: 'descricao', jeito: 'jeito' }, jeitoPadrao: 'evento' },
      p_linhas: [
        { data: '2031-03-06', hora: '09:00', titulo: 'Encontro de exemplo', descricao: 'Detalhe', jeito: 'evento' },
        { data: '2031-04-20', hora: null, titulo: 'Aniversário do Núcleo Exemplo', descricao: null, jeito: 'informacao' },
      ],
    });
    // saldo: 2 gravados, 2 pulados (já existia + repetido), 1 de fora (inválida)
    expect(texto()).toContain('2 gravados');
    expect(texto()).toContain('2 pulados');
    expect(texto()).toContain('1 linha ficou de fora');
    expect((document.querySelector('.resultado-importacao a') as HTMLAnchorElement).getAttribute('href')).toBe('#/?dia=2031-03-06');
    // a prévia fecha e o lote aparece no histórico
    expect(linhasDaPrevia()).toHaveLength(0);
    expect(document.querySelector('.lotes-importacao')?.textContent).toContain('agenda.csv');
  });

  it('desmarcar uma linha e trocar o jeito mudam o que será gravado e os alertas', async () => {
    await abrir();
    await escolherArquivo(csv());
    await previaPronta();
    await esperar(() => texto().includes('fica com alerta'), 'o alerta aparecer');

    // evento → informação: o alerta some
    await escolher(linha(2).querySelector('select.jeito') as HTMLSelectElement, 'informacao');
    await assentar(20);
    expect(texto()).not.toContain('fica com alerta');
    // desmarcar a outra linha
    await clicar(linha(3).querySelector('input[type="checkbox"]')!);
    expect(texto()).toContain('1 linha será gravada');
    expect(texto()).toContain('1 desmarcada');
    await clicar(gravar()!);
    await clicar(botao('Gravar')!);
    await esperar(() => chamadas.length === 1, 'a gravação');
    expect((chamadas[0].args as { p_linhas: unknown[] }).p_linhas).toEqual([
      { data: '2031-03-06', hora: '09:00', titulo: 'Encontro de exemplo', descricao: 'Detalhe', jeito: 'informacao' },
    ]);
  });

  it('o jeito Sessão: escolhido na linha, mantém o alerta e vai para o banco como "sessao"; a planilha também pode trazer', async () => {
    await abrir();
    await escolherArquivo(csv());
    await previaPronta();
    const jeito = linha(2).querySelector('select.jeito') as HTMLSelectElement;
    expect([...jeito.options].map((o) => [o.value, o.textContent])).toEqual([['evento', 'Evento'], ['sessao', 'Sessão'], ['informacao', 'Informação']]);
    await escolher(jeito, 'sessao');
    await esperar(() => texto().includes('1 sessão do núcleo fica com alerta'), 'o alerta continuar');
    await clicar(gravar()!);
    await clicar(botao('Gravar')!);
    await esperar(() => chamadas.length === 1, 'a gravação');
    expect((chamadas[0].args as { p_linhas: { jeito: string }[] }).p_linhas.map((l) => l.jeito)).toEqual(['sessao', 'informacao']);

    await escolherArquivo(csv('data;titulo;jeito\n07/03/2031;Sessão regional de exemplo;Sessão\n08/03/2031;Outra;sessao', 'sessoes.csv'));
    await previaPronta();
    expect([2, 3].map((n) => (linha(n).querySelector('select.jeito') as HTMLSelectElement).value)).toEqual(['sessao', 'sessao']);
    expect([...seletor('Jeito quando').options].map((o) => o.value)).toEqual(['evento', 'sessao', 'informacao']);
  });

  it('sem coluna de jeito, o seletor do arquivo define o padrão; data sem ano pede o ano', async () => {
    await abrir();
    await escolherArquivo(csv('Dia;Evento\n06/03;Encontro sem ano\n07/03;Outro encontro', 'sem-jeito.csv'));
    await previaPronta();
    expect(seletor('Data').selectedOptions[0].textContent).toBe('Dia');
    expect(seletor('Título').selectedOptions[0].textContent).toBe('Evento');
    expect(seletor('Jeito (evento').value).toBe('');
    expect(linhasDaPrevia().map((li) => (li.querySelector('select.jeito') as HTMLSelectElement).value)).toEqual(['evento', 'evento']);
    await escolher(seletor('Jeito das linhas deste arquivo'), 'informacao');
    expect(linhasDaPrevia().map((li) => (li.querySelector('select.jeito') as HTMLSelectElement).value)).toEqual(['informacao', 'informacao']);
    // ano das datas dd/mm
    const ano = seletor('Ano das datas sem ano');
    expect(ano).toBeDefined();
    const outroAno = new Date().getFullYear() + 2;
    await escolher(ano, String(outroAno));
    expect(linha(2).textContent).toContain(`06/03/${outroAno}`);
  });

  it('colunas com nomes desconhecidos: a prévia só aparece depois de escolher data e título', async () => {
    await abrir();
    await escolherArquivo(csv('A;B\n06/03/2031;Encontro de exemplo', 'outra.csv'));
    await assentar(20);
    expect(texto()).toContain('Escolha a coluna da data e a do título para ver a prévia.');
    expect(linhasDaPrevia()).toHaveLength(0);
    await escolher(seletor('Data'), '0');
    await escolher(seletor('Título'), '1');
    await previaPronta();
    expect(linha(2).textContent).toContain('Encontro de exemplo');
  });

  it('arquivo que não é planilha, vazio ou .xls antigo: mensagem clara e nada de prévia', async () => {
    await abrir();
    await escolherArquivo(new File(['x'], 'agenda.pdf'));
    await esperar(() => texto().includes('Escolha uma planilha .xlsx ou .csv.'), 'a recusa do pdf');
    await escolherArquivo(new File(['x'], 'agenda.xls'));
    await esperar(() => texto().includes('Arquivo .xls (Excel antigo) não é aceito'), 'a recusa do xls');
    await escolherArquivo(csv('data;titulo\n', 'vazia.csv'));
    await esperar(() => texto().includes('A planilha está vazia'), 'a recusa da vazia');
    expect(linhasDaPrevia()).toHaveLength(0);
    expect(chamadas).toEqual([]);
  });

  it('a planilha aberta continua lá depois de sair da tela e voltar (o link do alerta sai da tela)', async () => {
    await abrir();
    await escolherArquivo(csv());
    await previaPronta();
    await clicar(linha(3).querySelector('input[type="checkbox"]')!);
    await desmontarTudo();
    await abrir('/mais');
    await desmontarTudo();
    await abrir();
    await previaPronta();
    expect(linhasDaPrevia()).toHaveLength(5);
    expect((linha(3).querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(false);
  });

  it('falha ao gravar: a prévia fica, com a mensagem de que nada foi gravado', async () => {
    supabaseFalso.rpc.mockImplementation(async () => ({ data: null, error: { message: 'recusado' } }) as never);
    await abrir();
    await escolherArquivo(csv());
    await previaPronta();
    await clicar(gravar()!);
    await clicar(botao('Gravar')!);
    await esperar(() => texto().includes('Não foi possível gravar. Nada foi gravado'), 'o erro aparecer');
    expect(linhasDaPrevia()).toHaveLength(5);
  });
});

describe('Importar regional: sem conexão', () => {
  it('avisa, deixa conferir a planilha e não deixa gravar', async () => {
    entrarComo(NIVEL_EDICAO);
    definirOnline(false);
    await abrir();
    expect(texto()).toContain('Sem conexão. Dá para abrir a planilha e conferir');
    await escolherArquivo(csv());
    await esperar(() => linhasDaPrevia().length > 0, 'a prévia aparecer');
    await assentar(20);
    expect(gravar()!.disabled).toBe(true);
    expect(texto()).toContain('Sem conexão: o botão Gravar volta quando a internet voltar.');
    await clicar(gravar()!);
    expect(chamadas).toEqual([]);
  });
});

describe('Importar regional: histórico e Desfazer lote', () => {
  beforeEach(() => {
    entrarComo(NIVEL_EDICAO);
    banco.tabelas.lotes_importacao = [{ id: ID_LOTE, criado_em: '2031-01-05T12:00:00.000Z', criado_por: null, arquivo_nome: 'agenda-2031.csv',
      mapeamento: { colunas: { data: 'Quando', titulo: 'O quê' }, jeitoPadrao: 'informacao' }, quantidade: 2 }];
  });

  it('lista o lote e, ao desfazer, o diálogo diz quantos registros saem e quantos foram editados à mão', async () => {
    await abrir();
    const lote = document.querySelector('.lotes-importacao') as HTMLElement;
    expect(lote.textContent).toContain('agenda-2031.csv');
    expect(lote.textContent).toContain('2 registros');
    await clicar(botao('Desfazer lote')!);
    // o banco de mentira não filtra: os 2 registros contam nas duas perguntas (total e editados)
    await esperar(() => texto().includes('Desfazer "agenda-2031.csv"?'), 'o diálogo aparecer');
    expect(texto()).toContain('2 registros regionais saem do calendário');
    expect(texto()).toContain('2 deles foram editados à mão depois da importação e também saem.');
    expect(chamadas).toEqual([]);
    await clicar(botao('Excluir 2 registros')!);
    await esperar(() => texto().includes('Nenhuma planilha gravada ainda.'), 'o histórico esvaziar');
    expect(chamadas).toEqual([{ nome: 'desfazer_lote_importacao', args: { p_lote: ID_LOTE } }]);
  });

  it('cancelar o diálogo não desfaz nada', async () => {
    await abrir();
    await clicar(botao('Desfazer lote')!);
    await esperar(() => texto().includes('Desfazer "agenda-2031.csv"?'), 'o diálogo aparecer');
    await clicar(botao('Cancelar')!);
    expect(chamadas).toEqual([]);
    expect(texto()).toContain('agenda-2031.csv');
  });

  it('a próxima planilha já vem com o mapeamento do último lote', async () => {
    await abrir();
    await escolherArquivo(csv('O quê;Quando;Evento\nEncontro de exemplo;06/03/2031;x', 'nova.csv'));
    await previaPronta();
    expect(seletor('Data').selectedOptions[0].textContent).toBe('Quando');
    expect(seletor('Título').selectedOptions[0].textContent).toBe('O quê');
    expect(seletor('Jeito das linhas deste arquivo').value).toBe('informacao');
  });
});

describe('lerPlanilha', () => {
  const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  it('.xlsx: lê a primeira aba, com a célula de data e a de hora como datas', async () => {
    const linhas = await lerPlanilha(new File([bytes(XLSX_B64)], 'agenda.xlsx'));
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toEqual(['Data', 'Título', 'Hora']);
    expect((linhas[1][0] as Date).toISOString()).toBe('2027-03-05T00:00:00.000Z');
    expect(linhas[1][1]).toBe('Encontro de exemplo');
    expect((linhas[1][2] as Date).toISOString().slice(11, 16)).toBe('19:30');
    expect(linhas[2].slice(0, 2)).toEqual(['10/09/2027', 'Aniversário do Núcleo Exemplo']);
  });

  it('.xlsx que não é planilha de verdade e arquivo de outro tipo: erro com mensagem para a pessoa', async () => {
    await expect(lerPlanilha(new File(['isto não é um zip'], 'quebrada.xlsx'))).rejects.toBeInstanceOf(ArquivoNaoAceito);
    await expect(lerPlanilha(new File(['x'], 'agenda.pdf'))).rejects.toThrow('Escolha uma planilha .xlsx ou .csv.');
  });

  it('.csv gravado pelo Excel do Windows (sem UTF-8): os acentos são lidos', async () => {
    const win1252 = new Uint8Array([...'data;titulo\n06/03/2031;Sess'].map((c) => c.charCodeAt(0)).concat([0xe3, 0x6f]));
    expect(await lerPlanilha(new File([win1252], 'agenda.csv'))).toEqual([['data', 'titulo'], ['06/03/2031', 'Sessão']]);
  });
});
