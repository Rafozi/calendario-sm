/**
 * Telas e avisos da auditoria 7: aviso de banco atrás do app, aviso de backup, lista de erros, Pendentes com o
 * erro e o aviso na barra de baixo, cartões de Casal recolhidos, `?dia=` de outro mês, Cancelar com alterações,
 * "Informe o título." com foco, nota no fim da Lista e convites usados escondidos.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ID_REGISTRO, NIVEL_EDICAO, NIVEL_PARCIAL, TIPO_ESCALA, banco, entrarComo, reiniciarBanco,
} from './apoio/supabaseFalso';
import {
  assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, preencher, prepararNavegador, texto, titulo,
} from './apoio/tela';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/supabaseFalso')).supabaseFalso }));

const { default: App } = await import('../../src/app/App');
const { default: FronteiraDeErro } = await import('../../src/app/componentes/FronteiraDeErro');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');
const { reiniciarRegistroDeErros } = await import('../../src/dados/erros');
const { VERSAO_APP, VERSAO_BANCO_ESPERADA } = await import('../../src/app/versao');

const BANCO_ATRASADO = 'O banco ainda não recebeu a última atualização. Avise o administrador.';
const hoje = new Date();
const agora = hoje.toISOString();
const haDias = (n: number) => new Date(hoje.getTime() - n * 86_400_000).toISOString();
const config = (linhas: Record<string, string>) => Object.entries(linhas).map(([chave, valor]) => ({ chave, valor }));

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  definirVersaoMinimaParaTeste(null);
  reiniciarRegistroDeErros();
  const original = console.error;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { if (args[0] !== 'Erro na tela') original(...args); });
});
afterEach(desmontarTudo);

async function abrir(rota: string): Promise<void> {
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => !texto().includes('Carregando…') && document.querySelector('h1') !== null, `a tela de ${rota} aparecer`);
  await assentar(20);
}

/** Escolhe uma opção de um <select> controlado pelo React. */
async function escolher(campo: HTMLSelectElement, valor: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  await act(async () => { setter.call(campo, valor); campo.dispatchEvent(new Event('change', { bubbles: true })); });
}
const campo = (rotulo: string) => [...document.querySelectorAll('label')]
  .find((l) => l.textContent?.startsWith(rotulo))?.querySelector('input, select, textarea') as HTMLInputElement;
const gerar = () => botao(/^Gerar \d{4}$/);

describe('banco atrás do app', () => {
  it('editor: aviso próprio e Gerar bloqueado quando o banco responde uma versão menor', async () => {
    entrarComo(NIVEL_EDICAO);
    banco.tabelas.app_config = config({ versao_minima: String(VERSAO_APP), versao_banco: String(VERSAO_BANCO_ESPERADA - 1) });
    await abrir('/premissas');
    await esperar(() => texto().includes(BANCO_ATRASADO), 'o aviso de banco atrasado');
    expect(document.querySelector('.banco-atrasado[role="alert"]')).not.toBeNull();
    // não há o que atualizar no aparelho: o aviso do topo não oferece o botão Atualizar
    expect(document.querySelector('.banco-atrasado button')).toBeNull();
    expect(gerar()?.disabled).toBe(true);
  });

  it('editor: banco sem a linha versao_banco (anterior à migração 23) também avisa e bloqueia', async () => {
    entrarComo(NIVEL_EDICAO);
    banco.tabelas.app_config = config({ versao_minima: '20' });
    await abrir('/premissas');
    await esperar(() => texto().includes(BANCO_ATRASADO), 'o aviso de banco atrasado');
    expect(gerar()?.disabled).toBe(true);
  });

  it('banco na versão esperada ou mais novo: sem aviso e Gerar liberado', async () => {
    entrarComo(NIVEL_EDICAO);
    banco.tabelas.app_config = config({ versao_minima: String(VERSAO_APP), versao_banco: String(VERSAO_BANCO_ESPERADA) });
    await abrir('/premissas');
    await assentar(30);
    expect(texto()).not.toContain(BANCO_ATRASADO);
    expect(gerar()?.disabled).toBe(false);
  });

  it('quem só visualiza não vê o aviso', async () => {
    entrarComo(NIVEL_PARCIAL);
    banco.tabelas.app_config = config({ versao_minima: '20', versao_banco: '1' });
    await abrir('/');
    await assentar(30);
    expect(banco.consultas.app_config ?? 0).toBeGreaterThan(0);
    expect(texto()).not.toContain(BANCO_ATRASADO);
    expect(document.querySelector('.versao-exigida')).toBeNull();
  });

  it('app velho E banco sem a linha: vale o aviso de atualizar o app', async () => {
    entrarComo(NIVEL_EDICAO);
    banco.tabelas.app_config = config({ versao_minima: '9999' });
    await abrir('/premissas');
    await esperar(() => /versão nova do app/i.test(texto()), 'o aviso de versão nova');
    expect(texto()).not.toContain(BANCO_ATRASADO);
  });

  it('banco falhando ao responder: não avisa nem bloqueia', async () => {
    entrarComo(NIVEL_EDICAO);
    banco.falhas.app_config = { message: 'falhou', code: '500' };
    await abrir('/premissas');
    await assentar(30);
    expect(texto()).not.toContain(BANCO_ATRASADO);
    expect(gerar()?.disabled).toBe(false);
  });
});

describe('aviso de backup (Mais)', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));
  const nota = () => document.querySelector('.nota-backup')?.textContent?.trim() ?? null;
  const comBackup = (valor: string | null) => {
    banco.tabelas.app_config = config({ versao_minima: '1', versao_banco: '9999', ...(valor === null ? {} : { ultimo_backup: valor }) });
  };

  it('backup há mais de 8 dias: diz há quantos dias e onde conferir', async () => {
    comBackup(haDias(12));
    await abrir('/mais');
    await esperar(() => nota() !== null, 'a nota de backup');
    expect(nota()).toBe('Último backup: há 12 dias. Confira em GitHub → Actions → Backup.');
  });

  it('nenhum backup registrado: avisa', async () => {
    comBackup('');
    await abrir('/mais');
    await esperar(() => nota() !== null, 'a nota de backup');
    expect(nota()).toBe('Nenhum backup registrado ainda. Confira em GitHub → Actions → Backup.');
  });

  it('backup recente, banco sem a linha ou sem resposta: nada aparece', async () => {
    comBackup(haDias(2));
    await abrir('/mais');
    await assentar(30);
    expect(nota()).toBeNull();
    await desmontarTudo();
    definirVersaoMinimaParaTeste(null);
    comBackup(null);
    await abrir('/mais');
    await assentar(30);
    expect(nota()).toBeNull();
    await desmontarTudo();
    definirVersaoMinimaParaTeste(null);
    banco.falhas.app_config = { message: 'falhou', code: '500' };
    await abrir('/mais');
    await assentar(30);
    expect(nota()).toBeNull();
  });
});

describe('Erros do app', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));

  it('Mais tem o item, e a lista mostra mensagem, tela, data e versão', async () => {
    banco.tabelas.erros_app = [{ id: 'e1', criado_em: agora, usuario: null, tela: '/registrar/:id',
      mensagem: 'TypeError: x is not a function', pilha: null, versao_app: 23, agente: 'iPhone' }];
    await abrir('/mais');
    expect([...document.querySelectorAll('a')].some((a) => a.getAttribute('href') === '#/mais/erros' && /Erros do app/.test(a.textContent ?? ''))).toBe(true);
    await desmontarTudo();
    await abrir('/mais/erros');
    expect(titulo()).toBe('Erros do app');
    expect(texto()).toContain('TypeError: x is not a function');
    expect(texto()).toContain('/registrar/:id');
    expect(texto()).toContain('versão 23');
    expect(texto()).toContain(String(hoje.getFullYear()));
  });

  it('Limpar pede confirmação dizendo quantos', async () => {
    banco.tabelas.erros_app = [
      { id: 'e1', criado_em: agora, usuario: null, tela: '/', mensagem: 'Error: um', pilha: null, versao_app: 23, agente: null },
      { id: 'e2', criado_em: haDias(1), usuario: null, tela: null, mensagem: 'Error: dois', pilha: null, versao_app: null, agente: null },
    ];
    await abrir('/mais/erros');
    expect(texto()).toContain('tela não informada');
    await clicar(botao(/Limpar/)!);
    expect(document.querySelector('dialog')?.textContent).toContain('Limpar 2 erros?');
    const antes = banco.consultas.erros_app;
    await clicar([...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Limpar')!);
    await assentar(20);
    // apagou e buscou a lista de novo
    expect(banco.consultas.erros_app).toBeGreaterThanOrEqual(antes + 2);
    expect(document.querySelector('.erro-tela')).toBeNull();
  });

  it('sem erros: estado vazio, sem o botão Limpar', async () => {
    await abrir('/mais/erros');
    expect(texto()).toContain('Nenhum erro registrado.');
    expect(botao(/Limpar/)).toBeUndefined();
  });

  it('a fronteira de erro grava o erro da tela (com login) e não grava sem login', async () => {
    function Quebra(): never { throw new Error('tela quebrou no teste'); }
    entrarComo(NIVEL_EDICAO);
    await montar(<FronteiraDeErro><Quebra /></FronteiraDeErro>);
    await assentar(20);
    expect(texto()).toContain('Algo deu errado');
    expect(banco.consultas.erros_app).toBe(1);
    await desmontarTudo();
    reiniciarBanco();
    reiniciarRegistroDeErros();
    await montar(<FronteiraDeErro><Quebra /></FronteiraDeErro>);
    await assentar(20);
    expect(banco.consultas.erros_app ?? 0).toBe(0);
  });
});

describe('Pendentes: erro e aviso onde a pessoa está olhando', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));
  const barras = () => document.querySelector('.barras-pendentes');
  const confirmar = () => [...document.querySelectorAll('.pendente-linha button.confirmar')][0];

  it('falha ao confirmar: o erro aparece na barra de baixo, como alerta, e dá para fechar', async () => {
    await abrir('/registrar');
    expect(barras()?.textContent ?? '').toBe('');
    banco.falhas.registros = { message: 'falhou', code: '500' };
    await clicar(confirmar());
    await esperar(() => barras()?.querySelector('[role="alert"]') != null, 'o erro na barra de baixo');
    expect(barras()!.querySelector('[role="alert"]')!.textContent).toContain('Não foi possível salvar. Tente de novo.');
    // nada de erro de salvar solto no topo da tela, antes da lista
    expect([...document.querySelectorAll('section > p.erro')].some((p) => /salvar/.test(p.textContent ?? ''))).toBe(false);
    await clicar(barras()!.querySelector('button[aria-label="Fechar o aviso"]')!);
    expect(barras()!.querySelector('[role="alert"]')).toBeNull();
  });

  it('sem internet: "Sem conexão" na barra de baixo, na hora', async () => {
    await abrir('/registrar');
    definirOnline(false);
    await clicar(confirmar());
    await esperar(() => barras()?.querySelector('[role="alert"]') != null, 'o erro na barra de baixo');
    expect(barras()!.textContent).toContain('Sem conexão. Tente de novo quando a internet voltar.');
  });

  it('registro já decidido por outra pessoa: o aviso aparece na barra de baixo, como status', async () => {
    await abrir('/registrar');
    const linha = confirmar();
    // outra pessoa decidiu tudo enquanto a fila estava aberta: a gravação não muda nenhuma linha
    banco.tabelas.registros = [];
    await clicar(linha);
    await esperar(() => barras()?.querySelector('[role="status"]') != null, 'o aviso na barra de baixo');
    expect(barras()!.textContent).toContain('1 registro já tinha sido confirmado ou descartado por outra pessoa');
    expect(barras()!.querySelector('.desfazer')).toBeNull();
    await clicar(barras()!.querySelector('button[aria-label="Fechar o aviso"]')!);
    expect(barras()!.textContent).toBe('');
  });
});

describe('Pendentes: escolha do mês da Casal recolhida', () => {
  const TIPO_CASAL = '00000000-0000-4000-8000-000000000009';
  beforeEach(() => {
    entrarComo(NIVEL_EDICAO);
    banco.tabelas.tipos_registro.push({ id: TIPO_CASAL, codigo: null, nome: 'Sessão de Casal', categoria: 'evento', cor: '#db2777', e_sessao: true });
    banco.tabelas.premissas.push({ id: '00000000-0000-4000-8000-0000000000b8', modelo: 'recorrencia_mensal', tipo_alvo_id: TIPO_CASAL,
      parametros: { diaSemana: 6, ocorrencias: [5], apenasReservar: true }, forca: 'obrigatoria', ativa: true, descricao: 'Casal: 5º sábado.', ordem: 30 });
    const reserva = (id: string, data: string) => ({ id, tipo_id: TIPO_CASAL, data, hora: null, titulo: 'Sessão de Casal', descricao: null,
      status: 'pendente', origem: 'motor', chave_geracao: `${TIPO_CASAL}:${data}`, atualizado_em: agora });
    banco.tabelas.registros.push(reserva('00000000-0000-4000-8000-0000000000c8', '2047-03-30'), reserva('00000000-0000-4000-8000-0000000000c9', '2047-06-29'));
  });

  it('o cartão abre recolhido, dizendo os meses em jogo; o toque mostra os botões dos meses', async () => {
    await abrir('/registrar');
    await esperar(() => document.querySelector('.escolha-casal') !== null, 'o cartão da Casal');
    const topo = document.querySelector('.escolha-casal-topo')!;
    expect(topo.getAttribute('aria-expanded')).toBe('false');
    expect(topo.textContent).toContain('Sessão de Casal do 1º semestre de 2047');
    expect(topo.textContent).toContain('Escolha o mês: março ou junho');
    expect(botao(/^Março/)).toBeUndefined();
    // as reservas do cartão não entram na fila comum
    expect([...document.querySelectorAll('.pendente-linha')].some((l) => l.textContent?.includes('Sessão de Casal'))).toBe(false);
    await clicar(topo);
    expect(topo.getAttribute('aria-expanded')).toBe('true');
    expect(botao(/^Março/)).toBeDefined();
    expect(botao(/^Junho/)).toBeDefined();
    expect(texto()).toContain('O escolhido fica confirmado e os outros são descartados.');
    await clicar(topo);
    expect(botao(/^Março/)).toBeUndefined();
  });
});

describe('Calendário: ?dia= conferido contra o mês', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));
  const painel = () => document.querySelector('.dia-aberto h2')?.textContent ?? null;

  it('dia de outro mês com o mês escrito: mostra o mês pedido e não abre o painel do dia', async () => {
    await abrir('/?mes=2027-03&dia=2027-02-10');
    expect(titulo()).toBe('Março 2027');
    expect(painel()).toBeNull();
    expect(document.querySelector('.dia.aberto')).toBeNull();
  });

  it('só o dia na URL: a tela segue o mês do dia', async () => {
    await abrir('/?dia=2027-02-10');
    expect(titulo()).toBe('Fevereiro 2027');
    expect(painel()).toContain('10/02');
  });

  it('dia vizinho que aparece na grade do mês continua abrindo (e a URL guarda o mês)', async () => {
    await abrir('/?mes=2027-04&dia=2027-03-30');
    expect(titulo()).toBe('Abril 2027');
    expect(painel()).toContain('30/03');
    // tocar num dia vizinho na grade não troca o mês mostrado
    const vizinho = [...document.querySelectorAll('.grade .dia.fora')][0];
    await clicar(vizinho);
    expect(titulo()).toBe('Abril 2027');
    expect(window.location.hash).toContain('mes=2027-04');
    expect(painel()).not.toBeNull();
  });

  it('dia inválido é ignorado', async () => {
    await abrir('/?mes=2027-03&dia=2027-02-31');
    expect(titulo()).toBe('Março 2027');
    expect(painel()).toBeNull();
  });
});

describe('Registrar: título e Cancelar', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));

  it('"Informe o título." leva o cursor ao campo e marca como inválido', async () => {
    await abrir('/registrar/novo');
    await escolher(campo('Tipo') as unknown as HTMLSelectElement, TIPO_ESCALA);
    await preencher(campo('Título'), '   ');
    await clicar(botao('Salvar')!);
    expect(texto()).toContain('Informe o título.');
    expect(document.activeElement).toBe(campo('Título'));
    expect(campo('Título').getAttribute('aria-invalid')).toBe('true');
    await preencher(campo('Título'), 'Agora sim');
    expect(campo('Título').getAttribute('aria-invalid')).toBeNull();
  });

  it('formulário novo sem nada digitado: Cancelar sai sem perguntar', async () => {
    await abrir('/registrar/novo');
    await clicar(botao('Cancelar')!);
    await assentar(20);
    expect(document.querySelector('dialog')).toBeNull();
    expect(window.location.hash).not.toBe('#/registrar/novo');
  });

  it('com alterações, Cancelar pergunta; "Continuar editando" mantém o que foi digitado; "Descartar" sai', async () => {
    await abrir('/registrar/novo');
    await preencher(campo('Título'), 'Rascunho');
    await clicar(botao('Cancelar')!);
    expect(document.querySelector('dialog')?.textContent).toContain('Descartar as alterações?');
    await clicar(botao('Continuar editando')!);
    await assentar(10);
    expect(document.querySelector('dialog')).toBeNull();
    expect(window.location.hash).toBe('#/registrar/novo');
    expect(campo('Título').value).toBe('Rascunho');
    await clicar(botao('Cancelar')!);
    await clicar(botao('Descartar')!);
    await assentar(20);
    expect(window.location.hash).not.toBe('#/registrar/novo');
  });

  it('o Voltar do topo também pergunta quando um registro aberto foi alterado', async () => {
    await abrir(`/registrar/${ID_REGISTRO}`);
    await clicar(botao('Voltar')!);
    await assentar(20);
    expect(document.querySelector('dialog')).toBeNull();
    await desmontarTudo();
    await abrir(`/registrar/${ID_REGISTRO}`);
    await preencher(campo('Título'), 'Outro título');
    await clicar(botao('Voltar')!);
    expect(document.querySelector('dialog')?.textContent).toContain('Descartar as alterações?');
    expect(window.location.hash).toBe(`#/registrar/${ID_REGISTRO}`);
  });
});

describe('Lista e Convites', () => {
  it('nível parcial: a Lista termina dizendo que há datas ainda não disponíveis; o editor não vê a nota', async () => {
    entrarComo(NIVEL_PARCIAL);
    await abrir('/lista');
    await esperar(() => /ainda não estão disponíveis para o seu perfil/.test(texto()), 'a nota do limite');
    expect(document.querySelector('.nota-limite')?.textContent).toMatch(/As datas depois de .+\/\d{4} ainda não estão disponíveis para o seu perfil\./);
    await desmontarTudo();
    reiniciarBanco();
    entrarComo(NIVEL_EDICAO);
    await abrir('/lista');
    await assentar(30);
    expect(texto()).not.toMatch(/ainda não estão disponíveis para o seu perfil/);
  });

  it('Convites: usados e expirados ficam atrás de "Mostrar usados e expirados"', async () => {
    entrarComo(NIVEL_EDICAO);
    const base = { token: 't', nivel_id: 4, max_usos: 1, usos: 0, revogado: false, criado_em: agora };
    banco.tabelas.convites.push(
      { ...base, id: '00000000-0000-4000-8000-0000000000e2', token: 'usado', usos: 1, expira_em: new Date(hoje.getTime() + 864e5).toISOString() },
      { ...base, id: '00000000-0000-4000-8000-0000000000e3', token: 'vencido', expira_em: haDias(3) },
    );
    await abrir('/mais/convites');
    await esperar(() => document.querySelectorAll('.cartao.convite').length > 0, 'os convites');
    expect(document.querySelectorAll('.cartao.convite').length).toBe(1);
    const mostrar = botao('Mostrar usados e expirados (2)')!;
    expect(mostrar.getAttribute('aria-expanded')).toBe('false');
    await clicar(mostrar);
    expect(document.querySelectorAll('.cartao.convite').length).toBe(3);
    await clicar(botao('Esconder usados e expirados')!);
    expect(document.querySelectorAll('.cartao.convite').length).toBe(1);
  });
});
