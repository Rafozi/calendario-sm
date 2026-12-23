/**
 * "Sugerir outro dia" num alerta (pedido do dono, 23/12/2026): o botão só aparece quando o alerta tem um registro que
 * dá para mudar de dia; abre até 3 opções logo abaixo; mover grava com a versão lida e, se outra pessoa mudou o
 * registro antes, avisa e recarrega.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NIVEL_EDICAO, NIVEL_PARCIAL, TIPO_ESCALA, TIPO_INSTRUTIVA, banco, entrarComo, reiniciarBanco } from './apoio/supabaseFalso';
import { gravacoes, outraPessoaAltera, reiniciarFiltro } from './apoio/bancoComFiltro';
import { assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, preencher, prepararNavegador, texto } from './apoio/tela';
import { anoDePlanejamento, diaDaSemana, formatarDataCurta, somarDias } from '../../src/dominio/datas';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/bancoComFiltro')).supabaseComFiltro }));

const { default: App } = await import('../../src/app/App');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');

const ANO = anoDePlanejamento();
const V1 = '2029-01-01T10:00:00.000000+00:00';
// 1º e 3º sábados de março: o dia de cada Escala
let sabado = `${ANO}-03-01`;
while (diaDaSemana(sabado) !== 6) sabado = somarDias(sabado, 1);
const DIA_INSTRUTIVA = sabado;
const DIA_DUAS_ESCALAS = somarDias(sabado, 14);
const ID_INSTRUTIVA = '00000000-0000-4000-8000-0000000000f1';

// o motivo que o Gerar grava na sugestão: começa com a data
const MOTIVO = (dia: string) => `Sessão Instrutiva em ${dia}: atende todas as preferências.`;

const linha = (id: string, tipo_id: string, data: string, extra: Record<string, unknown> = {}) => ({
  id, tipo_id, data, hora: null, titulo: tipo_id === TIPO_ESCALA ? 'Sessão de Escala' : 'Sessão Instrutiva', descricao: null,
  status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: V1, ...extra,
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
  // a Escala só no 1º e 3º sábado de março (sem alertas de Escala faltando no resto do ano); uma sessão por dia
  const escala = banco.tabelas.premissas.find((p) => p.modelo === 'recorrencia_mensal')!;
  escala.parametros = { diaSemana: 6, ocorrencias: [1, 3], meses: [3] };
  banco.tabelas.registros = [
    // Escala e Instrutiva (sugestão do Gerar) no mesmo sábado: a Instrutiva pode mudar de dia
    linha('00000000-0000-4000-8000-0000000000f2', TIPO_ESCALA, DIA_INSTRUTIVA),
    linha(ID_INSTRUTIVA, TIPO_INSTRUTIVA, DIA_INSTRUTIVA,
      { status: 'pendente', origem: 'motor', chave_geracao: `${TIPO_INSTRUTIVA}:${ANO}:1`, descricao: MOTIVO(formatarDataCurta(DIA_INSTRUTIVA)) }),
    // duas Escalas no mesmo sábado: nenhuma muda de dia por aqui (a Escala é de recorrência)
    linha('00000000-0000-4000-8000-0000000000f3', TIPO_ESCALA, DIA_DUAS_ESCALAS),
    linha('00000000-0000-4000-8000-0000000000f4', TIPO_ESCALA, DIA_DUAS_ESCALAS),
  ];
  entrarComo(NIVEL_EDICAO);
});
afterEach(async () => { await desmontarTudo(); });

async function abrirPremissas(): Promise<void> {
  window.location.hash = '#/premissas';
  await montar(<App />);
  await esperar(() => document.querySelector('details.alertas-ano .alerta') !== null, 'os alertas');
  await assentar(30);
}
const sugerir = () => [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Sugerir outro dia');
const dialogo = () => document.querySelector('dialog');
const opcoes = () => [...document.querySelectorAll('.opcoes-dia button')] as HTMLButtonElement[];

describe('Sugerir outro dia na tela Premissas', () => {
  it('aparece só no alerta com registro que muda de dia, e abre as opções logo abaixo', async () => {
    await abrirPremissas();
    expect(sugerir()).toHaveLength(1);
    const li = sugerir()[0].closest('li')!;
    expect(li.textContent).toContain(formatarDataCurta(DIA_INSTRUTIVA).slice(5));
    await clicar(sugerir()[0]);
    expect(sugerir()[0].getAttribute('aria-expanded')).toBe('true');
    const bs = opcoes();
    expect(bs).toHaveLength(3);
    expect(bs.every((b) => /^Mover para /.test(b.textContent!))).toBe(true);
    expect(li.querySelector('.opcoes-dia')!.textContent).toContain('resolve; sem alerta novo');
    expect(li.querySelector('.opcoes-dia a')!.getAttribute('href')).toBe(`#/registrar/${ID_INSTRUTIVA}`);
  });

  it('mover pede confirmação, grava a data com a versão lida e o alerta some', async () => {
    await abrirPremissas();
    await clicar(sugerir()[0]);
    const escolha = opcoes()[0];
    const dia = escolha.textContent!.replace('Mover para ', '');
    await clicar(escolha);
    await esperar(() => dialogo() !== null, 'a confirmação');
    expect(dialogo()!.querySelector('h2')!.textContent)
      .toBe(`Mover a Sessão Instrutiva de ${formatarDataCurta(DIA_INSTRUTIVA)} para ${dia}?`);
    await clicar(botao('Mover')!);
    await esperar(() => /foi para/.test(texto()), 'o retorno');
    const g = gravacoes.find((x) => x.tabela === 'registros' && x.operacao === 'update')!;
    expect(g.filtros).toMatchObject({ id: ID_INSTRUTIVA, atualizado_em: V1 });
    expect(g.linha).toMatchObject({ status: 'pendente', tipo_id: TIPO_INSTRUTIVA });
    // a descrição gravada leva a data nova, sem dizer que mudou
    expect(g.linha.descricao).toBe(MOTIVO(dia));
    const movida = banco.tabelas.registros.find((r) => r.id === ID_INSTRUTIVA)!;
    expect(formatarDataCurta(movida.data as string)).toBe(dia);
    expect(movida.origem).toBe('motor');
    expect(texto()).toContain(`A Sessão Instrutiva foi para ${dia}.`);
    expect(sugerir()).toHaveLength(0);
  });

  it('desistir na confirmação não grava nada', async () => {
    await abrirPremissas();
    await clicar(sugerir()[0]);
    await clicar(opcoes()[0]);
    await esperar(() => dialogo() !== null, 'a confirmação');
    await clicar(botao('Cancelar')!);
    await assentar(20);
    expect(gravacoes.filter((g) => g.tabela === 'registros')).toEqual([]);
  });

  it('outra pessoa alterou o registro: avisa e recarrega, sem gravar por cima', async () => {
    await abrirPremissas();
    await clicar(sugerir()[0]);
    await clicar(opcoes()[0]);
    await esperar(() => dialogo() !== null, 'a confirmação');
    outraPessoaAltera('registros', ID_INSTRUTIVA, { titulo: 'Instrutiva (mudada)' });
    await clicar(botao('Mover')!);
    await esperar(() => texto().includes('Outra pessoa alterou este registro'), 'o aviso de conflito');
    expect(banco.tabelas.registros.find((r) => r.id === ID_INSTRUTIVA)!.data).toBe(DIA_INSTRUTIVA);
  });

  it('sem internet: o botão fica desabilitado, com a dica', async () => {
    await abrirPremissas();
    definirOnline(false);
    window.dispatchEvent(new Event('offline'));
    await assentar(20);
    expect(sugerir()[0].disabled).toBe(true);
    expect(sugerir()[0].closest('li')!.textContent).toContain('Precisa de internet para mudar a data.');
  });
});

describe('Sugerir outro dia em outros lugares', () => {
  it('nível de visualização: não chega à tela, nem vê o botão', async () => {
    entrarComo(NIVEL_PARCIAL);
    window.location.hash = '#/premissas';
    await montar(<App />);
    await assentar(60);
    expect(sugerir()).toHaveLength(0);
    expect(window.location.hash).not.toContain('premissas');
  });

  it('no formulário do registro: a opção preenche a data, sem gravar', async () => {
    window.location.hash = `#/registrar/${ID_INSTRUTIVA}`;
    await montar(<App />);
    await esperar(() => sugerir().length === 1, 'o botão no painel de alertas');
    await clicar(sugerir()[0]);
    const usar = opcoes()[0];
    expect(usar.textContent).toMatch(/^Usar /);
    expect(document.querySelector('.opcoes-dia a')).toBeNull();
    await clicar(usar);
    await assentar(20);
    const campo = document.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(campo.value).not.toBe(DIA_INSTRUTIVA);
    expect(formatarDataCurta(campo.value)).toBe(usar.textContent!.replace('Usar ', ''));
    expect(gravacoes.filter((g) => g.tabela === 'registros')).toEqual([]);
  });

  const abrirFormulario = async () => {
    window.location.hash = `#/registrar/${ID_INSTRUTIVA}`;
    await montar(<App />);
    await esperar(() => document.querySelector('form textarea') !== null, 'o formulário');
    return {
      data: document.querySelector<HTMLInputElement>('form input[type="date"]')!,
      descricao: document.querySelector<HTMLTextAreaElement>('form textarea')!,
    };
  };
  const salvo = async () => {
    await clicar(botao('Salvar')!);
    await esperar(() => gravacoes.some((g) => g.tabela === 'registros' && g.operacao === 'update'), 'a gravação');
    return gravacoes.find((g) => g.tabela === 'registros' && g.operacao === 'update')!.linha;
  };
  const NOVA = somarDias(DIA_INSTRUTIVA, 5);

  it('no formulário: mudar a data sem mexer na descrição leva a data nova para dentro dela', async () => {
    const campos = await abrirFormulario();
    await preencher(campos.data, NOVA);
    expect(await salvo()).toMatchObject({ data: NOVA, descricao: MOTIVO(formatarDataCurta(NOVA)) });
  });

  it('no formulário: quem editou a descrição fica com o que digitou, mesmo mudando a data', async () => {
    const campos = await abrirFormulario();
    const digitado = `Combinado com o mestre; a data original era ${formatarDataCurta(DIA_INSTRUTIVA)}.`;
    await preencher(campos.data, NOVA);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(campos.descricao, digitado);
      campos.descricao.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(await salvo()).toMatchObject({ data: NOVA, descricao: digitado });
  });

  it('no formulário: sem mudar a data, a descrição fica como está', async () => {
    const campos = await abrirFormulario();
    await preencher(document.querySelector<HTMLInputElement>('form input[type="time"]')!, '09:30');
    expect(campos.data.value).toBe(DIA_INSTRUTIVA);
    expect(await salvo()).toMatchObject({ data: DIA_INSTRUTIVA, descricao: MOTIVO(formatarDataCurta(DIA_INSTRUTIVA)) });
  });
});
