/**
 * Mudar um registro de dia pelo Calendário (pedido do dono, 23/12/2026): no desktop arrastando o chip da grade, no
 * celular arrastando a alça da lista do dia para uma célula da grade, e pelo botão "Mudar de dia" (teclado e leitor de
 * tela). Só Edição, com internet, e só registros que podem mudar de dia (os de data fixa pela regra, não). Dados fictícios.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NIVEL_EDICAO, NIVEL_PARCIAL, TIPO_ESCALA, TIPO_INSTRUTIVA, banco, entrarComo, reiniciarBanco } from './apoio/supabaseFalso';
import { gravacoes, outraPessoaAltera, reiniciarFiltro } from './apoio/bancoComFiltro';
import { assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, prepararNavegador, preencher, texto } from './apoio/tela';
import { formatarDataCurta, hojeBrasil } from '../../src/dominio/datas';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/bancoComFiltro')).supabaseComFiltro }));

const { default: App } = await import('../../src/app/App');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');

const V1 = '2029-01-01T10:00:00.000000+00:00';
const DIA = '2031-03-12';
const OUTRA_SESSAO = '2031-03-20';
const DESCARTADA = '2031-03-15';
const ID_INSTRUTIVA = '00000000-0000-4000-8000-0000000000f1';
const ID_ESCALA = '00000000-0000-4000-8000-0000000000f2';

const linha = (id: string, tipo_id: string, data: string, titulo: string, extra: Record<string, unknown> = {}) => ({
  id, tipo_id, data, hora: null, titulo, descricao: null, status: 'confirmado', origem: 'manual', chave_geracao: null,
  atualizado_em: V1, ...extra,
});

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  reiniciarFiltro();
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  definirVersaoMinimaParaTeste(null);
  for (const p of banco.tabelas.premissas) p.atualizado_em = V1;
  banco.tabelas.registros = [
    // a Escala é de recorrência (data fixa pela regra): não muda de dia
    linha(ID_ESCALA, TIPO_ESCALA, DIA, 'Sessão de Escala'),
    // a Instrutiva (sugestão do Gerar) pode mudar de dia
    // (com o motivo que o Gerar grava: a data dentro dele acompanha a mudança de dia)
    linha(ID_INSTRUTIVA, TIPO_INSTRUTIVA, DIA, 'Sessão Instrutiva', { status: 'pendente', origem: 'motor', chave_geracao: `${TIPO_INSTRUTIVA}:2031:1`,
      descricao: 'Sessão Instrutiva em qua, 12/03: quarta, 63 dias da anterior, em 08/01, atende todas as preferências.' }),
    linha('00000000-0000-4000-8000-0000000000f3', TIPO_ESCALA, OUTRA_SESSAO, 'Sessão de Escala'),
    // uma Instrutiva descartada em 15/03: o dia continua aceitando a Instrutiva (mudar de dia é à mão), com a nota
    linha('00000000-0000-4000-8000-0000000000f4', TIPO_INSTRUTIVA, DESCARTADA, 'Sessão Instrutiva',
      { status: 'descartado', origem: 'motor', chave_geracao: `${TIPO_INSTRUTIVA}:2031:9` }),
  ];
  entrarComo(NIVEL_EDICAO);
  // jsdom não calcula layout: cada célula da grade ganha uma caixa de 100 × 100, em 7 colunas, a partir de y = 1000
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const celulas = [...document.querySelectorAll<HTMLElement>('[data-dia]')];
    const i = celulas.indexOf(this);
    if (i < 0) return new DOMRect(0, 0, 0, 0);
    return new DOMRect((i % 7) * 100, 1000 + Math.floor(i / 7) * 100, 100, 100);
  });
});
afterEach(async () => { await desmontarTudo(); vi.restoreAllMocks(); });

async function abrirDia(): Promise<void> {
  window.location.hash = `#/?mes=2031-03&dia=${DIA}`;
  await montar(<App />);
  await esperar(() => document.querySelectorAll('.dia-aberto .registro').length === 2, 'a lista do dia');
  // as premissas e os registros do ano (para a prévia dos alertas) chegam depois
  await esperar(() => document.querySelector('.chip.arrastavel') !== null, 'o chip arrastável');
}
const centro = (data: string) => {
  const celulas = [...document.querySelectorAll<HTMLElement>('[data-dia]')];
  const i = celulas.findIndex((c) => c.dataset.dia === data);
  return { x: (i % 7) * 100 + 50, y: 1000 + Math.floor(i / 7) * 100 + 50 };
};
const ponteiro = (alvo: EventTarget, tipo: string, x: number, y: number) => act(async () => {
  alvo.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
});
const dialogo = () => document.querySelector('dialog');
const chipsArrastaveis = () => [...document.querySelectorAll<HTMLElement>('.chip.arrastavel')];
const gravacoesDeRegistro = () => gravacoes.filter((g) => g.tabela === 'registros' && g.operacao === 'update');

describe('quem pode arrastar', () => {
  it('editor: só o chip do registro que pode mudar de dia arrasta; só ele tem "Mudar de dia"', async () => {
    await abrirDia();
    expect(chipsArrastaveis().map((c) => c.textContent)).toEqual(['Sessão Instrutiva']);
    const mudar = [...document.querySelectorAll('.dia-aberto button.mudar-dia')];
    expect(mudar.map((b) => b.getAttribute('aria-label'))).toEqual(['Mudar de dia: Sessão Instrutiva']);
  });

  it('quem só visualiza: nenhum chip arrasta, nenhum "Mudar de dia"', async () => {
    entrarComo(NIVEL_PARCIAL);
    banco.tabelas.registros = banco.tabelas.registros.map((r) => ({ ...r, data: hojeBrasil(), status: 'confirmado' }));
    window.location.hash = '#/';
    await montar(<App />);
    await esperar(() => document.querySelectorAll('.grade .chip').length > 0, 'os chips do mês');
    await assentar(30);
    expect(chipsArrastaveis()).toHaveLength(0);
    expect(document.querySelector('button.mudar-dia')).toBeNull();
  });

  it('sem internet: nada arrasta', async () => {
    await abrirDia();
    definirOnline(false);
    await act(async () => { window.dispatchEvent(new Event('offline')); });
    await assentar(10);
    expect(chipsArrastaveis()).toHaveLength(0);
  });
});

describe('arrastar o chip (desktop)', () => {
  it('soltar noutro dia pede confirmação e grava a data com a versão lida; o dia de destino abre', async () => {
    await abrirDia();
    const chip = chipsArrastaveis()[0];
    const de = centro(DIA); const para = centro('2031-03-13');
    await ponteiro(chip, 'pointerdown', de.x, de.y);
    await ponteiro(document.body, 'pointermove', de.x + 30, de.y);
    await ponteiro(document.body, 'pointermove', para.x, para.y);
    // durante o arrasto: o dia sob o ponteiro em destaque, os outros marcados
    const celula = document.querySelector('[data-dia="2031-03-13"]')!;
    expect(celula.className).toContain('sob-ponteiro');
    expect(celula.className).toContain('alvo-limpo');
    expect(document.querySelector(`[data-dia="${OUTRA_SESSAO}"]`)!.className).toContain('alvo-obrigatorio');
    await ponteiro(document.body, 'pointerup', para.x, para.y);
    await esperar(() => dialogo() !== null, 'a confirmação');
    expect(dialogo()!.querySelector('h2')!.textContent)
      .toBe(`Mover a Sessão Instrutiva de ${formatarDataCurta(DIA)} para ${formatarDataCurta('2031-03-13')}?`);
    // a mudança resolve o alerta de duas sessões no mesmo dia
    expect(dialogo()!.textContent).toContain('Resolve 1 alerta');
    await clicar(botao('Mover')!);
    await esperar(() => gravacoesDeRegistro().length > 0, 'a gravação');
    const g = gravacoesDeRegistro()[0];
    expect(g.filtros).toMatchObject({ id: ID_INSTRUTIVA, atualizado_em: V1 });
    expect(g.linha).toMatchObject({ data: '2031-03-13', status: 'pendente', titulo: 'Sessão Instrutiva' });
    // a descrição gravada leva a data nova (e só ela: a outra data citada fica; nada de "movido de … para …")
    expect(g.linha.descricao).toBe('Sessão Instrutiva em qui, 13/03: quinta, 63 dias da anterior, em 08/01, atende todas as preferências.');
    // quem move não manda a data que o Gerar calculou: ela fica como está no banco
    expect(g.linha).not.toHaveProperty('data_gerada');
    expect(banco.tabelas.registros.find((r) => r.id === ID_INSTRUTIVA)!.origem).toBe('motor');
    await esperar(() => window.location.hash.includes('dia=2031-03-13'), 'o dia de destino aberto');
  });

  it('soltar num dia que cria alerta obrigatório: deixa, mas avisa na confirmação', async () => {
    await abrirDia();
    const de = centro(DIA); const para = centro(OUTRA_SESSAO);
    await ponteiro(chipsArrastaveis()[0], 'pointerdown', de.x, de.y);
    await ponteiro(document.body, 'pointermove', para.x, para.y);
    await ponteiro(document.body, 'pointerup', para.x, para.y);
    await esperar(() => dialogo() !== null, 'a confirmação');
    expect(dialogo()!.textContent).toContain('Cria 1 alerta obrigatório');
    await clicar(botao('Cancelar')!);
    await assentar(20);
    expect(gravacoesDeRegistro()).toEqual([]);
  });

  it('dia com descartado do mesmo tipo: pode soltar; a nota aparece no rótulo e na confirmação, sem "mesmo assim"', async () => {
    await abrirDia();
    await esperar(() => banco.consultas.registros! > 0, 'as leituras');
    await assentar(30);
    const de = centro(DIA); const para = centro(DESCARTADA);
    await ponteiro(chipsArrastaveis()[0], 'pointerdown', de.x, de.y);
    await ponteiro(document.body, 'pointermove', para.x, para.y);
    const nota = 'Você descartou uma sessão deste tipo neste dia.';
    expect(document.querySelector(`[data-dia="${DESCARTADA}"]`)!.className).not.toContain('alvo-bloqueado');
    expect(document.querySelector('.fantasma-arrasto')!.textContent).toContain(nota);
    await ponteiro(document.body, 'pointerup', para.x, para.y);
    await esperar(() => dialogo() !== null, 'a confirmação');
    expect(dialogo()!.textContent).toContain(nota);
    expect(botao('Mover')).toBeDefined();
    expect(botao('Mover mesmo assim')).toBeUndefined();
  });

  it('menos de 5 px não é arrasto; Esc cancela o arrasto em andamento', async () => {
    await abrirDia();
    const de = centro(DIA); const para = centro('2031-03-13');
    await ponteiro(chipsArrastaveis()[0], 'pointerdown', de.x, de.y);
    await ponteiro(document.body, 'pointermove', de.x + 3, de.y);
    expect(document.querySelector('.grade.movendo')).toBeNull();
    await ponteiro(document.body, 'pointermove', para.x, para.y);
    expect(document.querySelector('.grade.movendo')).not.toBeNull();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(document.querySelector('.grade.movendo')).toBeNull();
    await ponteiro(document.body, 'pointerup', para.x, para.y);
    await assentar(20);
    expect(dialogo()).toBeNull();
  });

  it('outra pessoa alterou o registro: avisa, sem gravar por cima', async () => {
    await abrirDia();
    const de = centro(DIA); const para = centro('2031-03-13');
    await ponteiro(chipsArrastaveis()[0], 'pointerdown', de.x, de.y);
    await ponteiro(document.body, 'pointermove', para.x, para.y);
    await ponteiro(document.body, 'pointerup', para.x, para.y);
    await esperar(() => dialogo() !== null, 'a confirmação');
    outraPessoaAltera('registros', ID_INSTRUTIVA, { titulo: 'Instrutiva (mudada)' });
    await clicar(botao('Mover')!);
    await esperar(() => texto().includes('Outra pessoa alterou este registro'), 'o aviso de conflito');
    expect(banco.tabelas.registros.find((r) => r.id === ID_INSTRUTIVA)!.data).toBe(DIA);
  });
});

describe('arrastar pela alça da lista do dia (celular)', () => {
  const alca = (titulo: string) => [...document.querySelectorAll<HTMLButtonElement>('.dia-aberto button.alca')]
    .find((b) => b.getAttribute('aria-label')!.includes(titulo))!;

  it('levar para fora da lista e soltar numa célula muda de dia', async () => {
    await abrirDia();
    const b = alca('Sessão Instrutiva');
    const para = centro('2031-03-14');
    await ponteiro(b, 'pointerdown', 10, 10);
    await ponteiro(b, 'pointermove', para.x, para.y);
    expect(document.querySelector('[data-dia="2031-03-14"]')!.className).toContain('sob-ponteiro');
    await ponteiro(b, 'pointerup', para.x, para.y);
    await esperar(() => dialogo() !== null, 'a confirmação');
    await clicar(botao('Mover')!);
    await esperar(() => gravacoesDeRegistro().length > 0, 'a gravação');
    expect(gravacoesDeRegistro()[0].linha).toMatchObject({ data: '2031-03-14',
      descricao: 'Sessão Instrutiva em sex, 14/03: sexta, 63 dias da anterior, em 08/01, atende todas as preferências.' });
    // a ordem do dia não foi gravada no dia de origem (não houve reordenação)
    expect(gravacoes.some((g) => g.tabela === 'ordem_do_dia')).toBe(false);
  });

  it('registro de data fixa pela regra: a dica aparece e nada muda', async () => {
    await abrirDia();
    const b = alca('Sessão de Escala');
    const para = centro('2031-03-14');
    await ponteiro(b, 'pointerdown', 10, 10);
    await ponteiro(b, 'pointermove', para.x, para.y);
    expect(texto()).toContain('Este registro tem data fixa pela regra.');
    expect(document.querySelector('.grade.movendo')).toBeNull();
    await ponteiro(b, 'pointerup', para.x, para.y);
    await assentar(20);
    expect(dialogo()).toBeNull();
    expect(gravacoesDeRegistro()).toEqual([]);
  });
});

describe('"Mudar de dia" sem arrastar (teclado)', () => {
  it('abre o seletor com a prévia dos alertas e grava a data escolhida', async () => {
    await abrirDia();
    const b = document.querySelector<HTMLButtonElement>('.dia-aberto button.mudar-dia')!;
    b.focus();
    await clicar(b); // Enter/Espaço num botão é um clique
    await esperar(() => dialogo() !== null, 'o seletor');
    expect(dialogo()!.querySelector('h2')!.textContent).toBe('Mudar a Sessão Instrutiva de dia');
    const campo = dialogo()!.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(document.activeElement).toBe(campo);
    expect(botao('Mover')!.disabled).toBe(true); // ainda no mesmo dia
    await preencher(campo, OUTRA_SESSAO);
    expect(dialogo()!.textContent).toContain('Cria 1 alerta obrigatório');
    // dia que o app evita sugerir: pode (é à mão), com a nota neutra; o botão não vira "Mover mesmo assim" por isso
    await preencher(campo, '2031-12-25');
    expect(dialogo()!.textContent).toContain('Dia que o app evita sugerir (01/01, 25/12 e 31/12).');
    expect(botao('Mover')!.disabled).toBe(false);
    await preencher(campo, '2031-04-02');
    expect(dialogo()!.textContent).toContain('Resolve 1 alerta');
    await clicar(botao('Mover')!);
    await esperar(() => gravacoesDeRegistro().length > 0, 'a gravação');
    expect(gravacoesDeRegistro()[0]).toMatchObject({ filtros: { id: ID_INSTRUTIVA, atualizado_em: V1 }, linha: { data: '2031-04-02',
      descricao: 'Sessão Instrutiva em qua, 02/04: quarta, 63 dias da anterior, em 08/01, atende todas as preferências.' } });
    await esperar(() => window.location.hash.includes('mes=2031-04') && window.location.hash.includes('dia=2031-04-02'), 'abrir o dia de destino');
  });

  it('Esc fecha o seletor sem gravar', async () => {
    await abrirDia();
    await clicar(document.querySelector<HTMLButtonElement>('.dia-aberto button.mudar-dia')!);
    await esperar(() => dialogo() !== null, 'o seletor');
    await act(async () => { dialogo()!.dispatchEvent(new Event('cancel', { cancelable: true })); });
    expect(dialogo()).toBeNull();
    expect(gravacoesDeRegistro()).toEqual([]);
  });
});
