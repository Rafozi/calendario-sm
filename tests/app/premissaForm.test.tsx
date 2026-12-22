/**
 * Formulário de premissa (auditoria 7, Arquitetura M1):
 * 1. o rascunho só é preenchido com a resposta do servidor, nunca com a cópia guardada no aparelho;
 * 2. Salvar, ligar/desligar e Excluir levam a versão lida e são recusados quando outra pessoa gravou antes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ID_PREMISSA, NIVEL_EDICAO, banco, entrarComo, reiniciarBanco } from './apoio/supabaseFalso';
import { esperas, gravacoes, outraPessoaAltera, reiniciarFiltro } from './apoio/bancoComFiltro';
import {
  assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, prepararNavegador, texto, titulo,
} from './apoio/tela';
import { act } from 'react';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/bancoComFiltro')).supabaseComFiltro }));

const { default: App } = await import('../../src/app/App');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');

const V1 = '2029-01-01T10:00:00.000000+00:00';
const TEXTO_NOVO = 'TEXTO NOVO GRAVADO NO BANCO';
const premissa = () => banco.tabelas.premissas.find((x) => x.id === ID_PREMISSA)!;
const doBanco = () => gravacoes.filter((g) => g.tabela === 'premissas');

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  reiniciarFiltro();
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  definirVersaoMinimaParaTeste(null);
  // banco já com a coluna de versão (migração 22)
  for (const p of banco.tabelas.premissas) p.atualizado_em = V1;
  entrarComo(NIVEL_EDICAO);
});
afterEach(async () => { await desmontarTudo(); });

async function abrir(rota: string): Promise<void> {
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => !texto().includes('Carregando…') && document.querySelector('h1') !== null, `a tela de ${rota} aparecer`);
  await assentar(30);
}
async function ir(rota: string, h1: string): Promise<void> {
  await act(async () => { window.location.hash = `#${rota}`; });
  await esperar(() => titulo() === h1 && !texto().includes('Carregando…'), `ir para ${rota}`);
  await assentar(30);
}
const campoDescricao = () => document.querySelector('textarea') as HTMLTextAreaElement | null;
const interruptorAtiva = () => document.querySelector('form input.interruptor') as HTMLInputElement | null;
async function digitar(valor: string): Promise<void> {
  const campo = campoDescricao()!;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  await act(async () => { setter.call(campo, valor); campo.dispatchEvent(new Event('input', { bubbles: true })); });
}
const salvar = async () => { await clicar(botao('Salvar')!); await assentar(30); };

describe('o formulário parte da resposta do servidor, não da cópia do aparelho', () => {
  it('aberto de novo com internet depois de a premissa mudar no banco: mostra e salva o dado novo', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`); // deixa a cópia antiga no aparelho
    expect(campoDescricao()!.value).toBe('Escala: 1º e 3º sábado de cada mês.');
    await desmontarTudo();
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO, ativa: false });
    const versaoNoBanco = premissa().atualizado_em;

    await abrir(`/premissas/${ID_PREMISSA}`);
    expect(campoDescricao()!.value).toBe(TEXTO_NOVO);
    expect(interruptorAtiva()!.checked).toBe(false);

    await salvar();
    const [g] = doBanco();
    expect(doBanco()).toHaveLength(1);
    expect(g.operacao).toBe('update');
    // o que vai para o banco é o texto novo e a regra continua desligada; e vai com a versão lida
    expect(g.linha).toMatchObject({ descricao: TEXTO_NOVO, ativa: false });
    expect(g.filtros).toEqual({ id: ID_PREMISSA, atualizado_em: versaoNoBanco });
    expect(g.ids).toEqual([ID_PREMISSA]);
    await esperar(() => titulo() === 'Premissas', 'voltar para a lista');
  });

  it('um editor só: lista olhando outro ano, a premissa muda, abre o formulário: dado novo', async () => {
    await abrir('/premissas'); // cópia do ano de planejamento
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO, ativa: false });
    await clicar(document.querySelector('button[aria-label="Próximo ano"]')!); // cópia nova só da outra faixa de anos
    await esperar(() => texto().includes(TEXTO_NOVO), 'a lista do outro ano');
    await ir(`/premissas/${ID_PREMISSA}`, 'Editar premissa');
    expect(campoDescricao()!.value).toBe(TEXTO_NOVO);
    expect(interruptorAtiva()!.checked).toBe(false);
    await salvar();
    expect(doBanco()[0].linha).toMatchObject({ descricao: TEXTO_NOVO, ativa: false });
  });

  it('enquanto o servidor não responde, a cópia velha não vira formulário; a resposta que chega depois não apaga o que foi digitado', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await desmontarTudo();
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO });

    let soltar!: () => void;
    const presa = new Promise<void>((ok) => { soltar = ok; });
    esperas.premissas = () => presa;
    window.location.hash = `#/premissas/${ID_PREMISSA}`;
    await montar(<App />);
    await esperar(() => titulo() === 'Editar premissa', 'a tela do formulário');
    await assentar(50);
    // a cópia do aparelho está lá, mas não há campo para editar nem Salvar
    expect(campoDescricao()).toBeNull();
    expect(botao('Salvar')).toBeUndefined();
    expect(texto()).not.toContain('Escala: 1º e 3º sábado de cada mês.');

    delete esperas.premissas;
    soltar();
    await esperar(() => campoDescricao() !== null, 'o formulário com a resposta do servidor');
    expect(campoDescricao()!.value).toBe(TEXTO_NOVO);

    // a pessoa digita; depois chega outra resposta do servidor (troca do ano da prévia) com outro texto
    await digitar('o que estou digitando');
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: 'mudou de novo no banco' });
    await clicar(document.querySelector('button[aria-label="Próximo ano"]')!);
    await esperar(() => banco.consultas.premissas >= 3, 'a nova busca');
    await assentar(50);
    expect(campoDescricao()!.value).toBe('o que estou digitando');
  });

  it('sem internet: a cópia aparece só para leitura, com o aviso, sem Salvar nem Excluir', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await desmontarTudo();
    definirOnline(false);
    await abrir(`/premissas/${ID_PREMISSA}`);
    expect(texto()).toMatch(/Sem conexão\. Mostrando a última versão/);
    expect(texto()).toContain('Escala: 1º e 3º sábado de cada mês.');
    expect(texto()).toContain('Para editar, é preciso conexão');
    expect(campoDescricao()).toBeNull();
    expect(botao('Salvar')).toBeUndefined();
    expect(botao('Excluir')).toBeUndefined();
    expect(botao('Tentar de novo')).toBeDefined();

    // a internet volta: o formulário abre com o que o servidor responde
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO });
    definirOnline(true);
    await clicar(botao('Tentar de novo')!);
    await esperar(() => campoDescricao() !== null, 'o formulário depois de reconectar');
    expect(campoDescricao()!.value).toBe(TEXTO_NOVO);
  });
});

describe('edição simultânea', () => {
  it('outra pessoa salvou antes: nada é gravado, aviso com Recarregar; Recarregar traz o dado novo', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await digitar('minha alteração');
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO, ativa: false });

    await salvar();
    expect(doBanco()).toHaveLength(1);
    expect(doBanco()[0].ids).toEqual([]); // a gravação não alcançou linha nenhuma
    expect(premissa().descricao).toBe(TEXTO_NOVO);
    expect(titulo()).toBe('Editar premissa');
    const aviso = document.querySelector('form [role="alert"]')!;
    expect(aviso.textContent).toContain('Esta premissa foi alterada por outra pessoa. Recarregue para ver como ficou; o que você mudou aqui não é gravado.');
    const botoes = [...aviso.querySelectorAll('button')];
    expect(botoes.map((b) => b.textContent)).toEqual(['Recarregar', 'Continuar editando']);
    expect(botoes[0].className).not.toContain('secundario'); // Recarregar é o botão principal
    expect(campoDescricao()!.value).toBe('minha alteração'); // o digitado continua na tela

    await clicar(botoes[0]);
    await esperar(() => campoDescricao()?.value === TEXTO_NOVO, 'o formulário recarregado');
    expect(interruptorAtiva()!.checked).toBe(false);
    expect(document.querySelector('form [role="alert"]')).toBeNull();

    // e agora salva normalmente, com a versão nova
    await digitar('alteração feita em cima da nova');
    await salvar();
    expect(premissa()).toMatchObject({ descricao: 'alteração feita em cima da nova', ativa: false });
  });

  it('"Continuar editando" mantém o digitado e o próximo Salvar grava por cima, de propósito', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await digitar('minha alteração');
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO });
    await salvar();
    await clicar(botao('Continuar editando')!);
    expect(document.querySelector('form [role="alert"]')).toBeNull();
    expect(campoDescricao()!.value).toBe('minha alteração');
    expect(texto()).toContain('ao salvar, o que está aqui substitui o que a outra pessoa gravou');
    await salvar();
    expect(premissa().descricao).toBe('minha alteração');
    expect(doBanco().at(-1)!.filtros).toEqual({ id: ID_PREMISSA });
  });

  it('outra pessoa excluiu a premissa: aviso próprio, sem Salvar', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await digitar('minha alteração');
    banco.tabelas.premissas = banco.tabelas.premissas.filter((p) => p.id !== ID_PREMISSA);
    await salvar();
    expect(document.querySelector('form [role="alert"]')!.textContent)
      .toContain('Esta premissa foi excluída por outra pessoa. Não há mais o que salvar aqui.');
    expect(botao('Salvar')!.disabled).toBe(true);
    expect(botao('Excluir')).toBeUndefined();
    await clicar(botao('Fechar')!);
    await esperar(() => titulo() === 'Premissas', 'a lista');
  });

  it('Excluir uma premissa que outra pessoa alterou é recusado', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO });
    await clicar(botao('Excluir')!);
    await clicar(botao('Excluir premissa')!);
    await assentar(30);
    expect(premissa()).toBeDefined();
    expect(document.querySelector('form [role="alert"]')!.textContent).toContain('alterada por outra pessoa');
  });

  it('interruptor da lista com a versão velha: não muda a premissa, avisa e atualiza a lista', async () => {
    await abrir('/premissas');
    outraPessoaAltera('premissas', ID_PREMISSA, { descricao: TEXTO_NOVO });
    const interruptor = document.querySelector('input.interruptor[aria-label="Escala: 1º e 3º sábado de cada mês."]')!;
    await clicar(interruptor);
    await esperar(() => texto().includes('Esta premissa foi alterada por outra pessoa. A lista foi atualizada: confira e tente de novo.'), 'o aviso');
    expect(premissa().ativa).toBe(true);
    expect(texto()).toContain(TEXTO_NOVO);
    // com a lista atualizada, o interruptor funciona
    await clicar(document.querySelector(`input.interruptor[aria-label="${TEXTO_NOVO}"]`)!);
    await esperar(() => premissa().ativa === false, 'a premissa desligada');
    expect(doBanco().at(-1)).toMatchObject({ operacao: 'update', linha: { ativa: false }, ids: [ID_PREMISSA] });
  });

  it('premissa que chega sem versão: não grava (o desvio do banco antigo saiu; produção e testes já têm a coluna)', async () => {
    for (const p of banco.tabelas.premissas) delete p.atualizado_em;
    await abrir(`/premissas/${ID_PREMISSA}`);
    await digitar('texto sem versão');
    await salvar();
    expect(doBanco()).toEqual([]);
    expect(premissa().descricao).toBe('Escala: 1º e 3º sábado de cada mês.');
    expect(texto()).toContain('Não foi possível salvar. Tente de novo.');
  });
});

describe('Cancelar e Voltar com alterações perguntam antes (auditoria 8)', () => {
  const pergunta = () => document.querySelector('dialog h2')?.textContent;

  it('sem alteração: sai direto', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await clicar(botao('Cancelar')!);
    await esperar(() => titulo() === 'Premissas', 'a lista');
    expect(pergunta()).toBeUndefined();
  });

  it('com alteração: "Descartar as alterações?"; "Continuar editando" fica no formulário com o texto digitado', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await digitar('texto que ainda não foi salvo');
    await clicar(botao('Cancelar')!);
    expect(pergunta()).toBe('Descartar as alterações?');
    await clicar(botao('Continuar editando')!);
    expect(titulo()).toBe('Editar premissa');
    expect(campoDescricao()!.value).toBe('texto que ainda não foi salvo');
    // o Voltar do topo pergunta também; "Descartar" sai sem gravar
    await clicar(botao('Voltar')!);
    expect(pergunta()).toBe('Descartar as alterações?');
    await clicar(botao('Descartar')!);
    await esperar(() => titulo() === 'Premissas', 'a lista');
    expect(doBanco()).toEqual([]);
    expect(premissa().descricao).toBe('Escala: 1º e 3º sábado de cada mês.');
  });

  it('texto mudado e desfeito não conta como alteração; premissa nova com algo preenchido pergunta', async () => {
    await abrir(`/premissas/${ID_PREMISSA}`);
    await digitar('outro texto');
    await digitar('Escala: 1º e 3º sábado de cada mês.');
    await clicar(botao('Cancelar')!);
    await esperar(() => titulo() === 'Premissas', 'a lista');
    expect(pergunta()).toBeUndefined();

    await ir('/premissas/nova', 'Nova premissa');
    await clicar(document.querySelector('button.modelo')!);
    await clicar(botao('Cancelar')!); // modelo escolhido, nada preenchido: sai direto
    await esperar(() => titulo() === 'Premissas', 'a lista');
    await ir('/premissas/nova', 'Nova premissa');
    await clicar(document.querySelector('button.modelo')!);
    await digitar('regra nova pela metade');
    await clicar(botao('Cancelar')!);
    expect(pergunta()).toBe('Descartar as alterações?');
  });
});
