/**
 * Graus e perfis de acesso nas telas (jsdom, Supabase de mentira, dados fictícios): o campo "Grau que está:" no cadastro
 * pelos dois tipos de link, Mais › Usuários (grau, perfil, administrador), Mais › Perfis de acesso (parâmetros e tipos
 * visíveis), Mais › Convites (os dois links) e a noção única de "pode editar", que inclui o administrador.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ID_USUARIO, NIVEL_EDICAO, NIVEL_PARCIAL, TIPO_ESCALA, TIPO_LUA, banco, entrarComo, reiniciarBanco, supabaseFalso,
} from './apoio/supabaseFalso';
import {
  assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, preencher, prepararNavegador, texto,
} from './apoio/tela';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/supabaseFalso')).supabaseFalso }));
// as gravações são espiadas; as leituras continuam indo ao Supabase de mentira
vi.mock('../../src/dados/cadastros', async (original) => ({
  ...(await original<typeof import('../../src/dados/cadastros')>()),
  salvarUsuario: vi.fn(async () => ({})),
  salvarNivel: vi.fn(async () => ({})),
}));
vi.mock('../../src/dados/convites', async (original) => ({
  ...(await original<typeof import('../../src/dados/convites')>()),
  criarConvite: vi.fn(async () => ({})),
}));

const { default: App } = await import('../../src/app/App');
const { esquecerTipos } = await import('../../src/app/cacheTipos');
const cadastros = await import('../../src/dados/cadastros');
const convites = await import('../../src/dados/convites');

const OUTRA = '00000000-0000-4000-8000-0000000000ab';

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  supabaseFalso.rpc.mockReset();
  supabaseFalso.auth.signUp.mockClear();
  vi.mocked(cadastros.salvarUsuario).mockClear();
  vi.mocked(cadastros.salvarNivel).mockClear();
  vi.mocked(convites.criarConvite).mockClear();
});
afterEach(desmontarTudo);

async function abrir(rota: string): Promise<void> {
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => !texto().includes('Carregando…') && !texto().includes('Verificando convite') && document.querySelector('h1') !== null,
    `a tela de ${rota} aparecer`);
  await assentar(20);
}
const navegacao = () => [...document.querySelectorAll('nav[aria-label="Principal"] a')].map((a) => a.getAttribute('href'));
const campo = <T extends Element = HTMLInputElement>(rotulo: string): T => document.querySelector<T>(`[aria-label="${rotulo}"]`)!;
/** O campo dentro do <label> que começa com o texto dado. */
function doRotulo<T extends Element>(inicio: string): T {
  const rotulo = [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith(inicio));
  return rotulo!.querySelector<T>('input, select')!;
}
async function escolher(select: HTMLSelectElement, valor: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  await act(async () => { setter.call(select, valor); select.dispatchEvent(new Event('change', { bubbles: true })); });
}
const opcoes = (s: HTMLSelectElement) => [...s.options].map((o) => o.textContent);
const convite = (resposta: object) => supabaseFalso.rpc.mockResolvedValue({ data: [{ valido: true, motivo: 'ok', ...resposta }], error: null } as never);

async function preencherCadastro(): Promise<void> {
  await preencher(doRotulo('Nome'), 'Pessoa Fictícia');
  await preencher(doRotulo('E-mail'), 'ficticia@exemplo.test');
  await preencher(doRotulo('Senha'), 'senha-de-teste-123');
}
const dadosDoCadastro = () => (supabaseFalso.auth.signUp.mock.calls[0] as unknown as [{ options: { data: Record<string, string> } }])[0].options.data;

describe('cadastro pelo convite', () => {
  it('link geral: o grau é obrigatório, não vem marcado e não oferece Mestre Representante', async () => {
    convite({ nivel_nome: null, grau_fixo: null, geral: true });
    await abrir('/convite/token-de-teste');
    const grau = doRotulo<HTMLSelectElement>('Grau que está:');
    expect(grau.required).toBe(true);
    expect(grau.disabled).toBe(false);
    expect(grau.value).toBe('');
    expect(opcoes(grau)).toEqual(['Escolha…', 'Quadro de Mestre', 'Corpo do Conselho', 'Corpo Instrutivo', 'Quadro de Sócios']);

    // sem escolher o grau, o cadastro não é enviado
    await preencherCadastro();
    await clicar(botao('Criar acesso')!);
    await assentar(20);
    expect(supabaseFalso.auth.signUp).not.toHaveBeenCalled();

    await escolher(grau, 'corpo_instrutivo');
    await clicar(botao('Criar acesso')!);
    await esperar(() => supabaseFalso.auth.signUp.mock.calls.length === 1, 'o cadastro ser enviado');
    expect(dadosDoCadastro()).toEqual({ convite_token: 'token-de-teste', nome: 'Pessoa Fictícia', grau: 'corpo_instrutivo' });
  });

  it('link do Mestre Representante: o grau vem preenchido e travado', async () => {
    convite({ nivel_nome: 'Mestre Representante', grau_fixo: 'mestre_representante', geral: false });
    await abrir('/convite/token-de-teste');
    const grau = doRotulo<HTMLSelectElement>('Grau que está:');
    expect(grau.disabled).toBe(true);
    expect(grau.value).toBe('mestre_representante');
    expect(opcoes(grau)).toEqual(['Mestre Representante']);
    expect(texto()).toContain('Este link é só para o Mestre Representante.');

    await preencherCadastro();
    await clicar(botao('Criar acesso')!);
    await esperar(() => supabaseFalso.auth.signUp.mock.calls.length === 1, 'o cadastro ser enviado');
    expect(dadosDoCadastro().grau).toBe('mestre_representante');
  });

  it('banco que ainda não recebeu a migração (a resposta não fala de grau): o cadastro continua como era', async () => {
    convite({ nivel_nome: 'Visualização Parcial 2' });
    await abrir('/convite/token-de-teste');
    expect(texto()).toContain('Visualização Parcial 2');
    expect(texto()).not.toContain('Grau que está');
    await preencherCadastro();
    await clicar(botao('Criar acesso')!);
    await esperar(() => supabaseFalso.auth.signUp.mock.calls.length === 1, 'o cadastro ser enviado');
    expect(dadosDoCadastro()).toEqual({ convite_token: 'token-de-teste', nome: 'Pessoa Fictícia' });
  });
});

describe('Mais › Usuários', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));

  it('mostra o grau e o perfil de cada pessoa; na própria linha só o grau pode mudar', async () => {
    await abrir('/mais/usuarios');
    const meu = campo<HTMLSelectElement>('Grau de Pessoa de Teste');
    expect(meu.value).toBe('mestre_representante');
    expect(meu.disabled).toBe(false);
    expect(campo('Pessoa de Teste é administrador').checked).toBe(true);
    expect(campo('Pessoa de Teste é administrador').disabled).toBe(true);
    expect(campo('Pessoa de Teste está ativo').disabled).toBe(true);

    const dela = campo<HTMLSelectElement>('Grau de Outra Pessoa');
    expect(dela.value).toBe('corpo_instrutivo');
    expect(dela.disabled).toBe(false);
    expect(opcoes(dela)).toEqual(['Mestre Representante', 'Quadro de Mestre', 'Corpo do Conselho', 'Corpo Instrutivo', 'Quadro de Sócios']);
    const cartao = dela.closest('.cartao')!;
    expect(cartao.querySelector('.usuario-perfil')!.textContent).toBe('Perfil de acessoIrmandade');
    expect(cartao.querySelector('.usuario-topo')!.textContent).toBe('Outra Pessoa');
    expect(campo('Outra Pessoa é administrador').checked).toBe(false);
  });

  it('o administrador muda o próprio grau e continua administrador', async () => {
    await abrir('/mais/usuarios');
    await escolher(campo<HTMLSelectElement>('Grau de Pessoa de Teste'), 'quadro_de_mestre');
    await esperar(() => vi.mocked(cadastros.salvarUsuario).mock.calls.length === 1, 'gravar');
    expect(vi.mocked(cadastros.salvarUsuario).mock.calls[0][1]).toEqual({ grau: 'quadro_de_mestre', admin: true });
    expect(document.querySelector('dialog.confirmacao[open]')).toBeNull();
  });

  it('mudar o grau grava só o grau (o banco troca o perfil)', async () => {
    await abrir('/mais/usuarios');
    await escolher(campo<HTMLSelectElement>('Grau de Outra Pessoa'), 'corpo_do_conselho');
    await esperar(() => vi.mocked(cadastros.salvarUsuario).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarUsuario).toHaveBeenCalledWith(OUTRA, { grau: 'corpo_do_conselho' });
    await esperar(() => texto().includes('Grau alterado.'), 'o retorno');
  });

  it('dar o acesso de administrador pede confirmação; cancelar não grava', async () => {
    await abrir('/mais/usuarios');
    await clicar(campo('Outra Pessoa é administrador'));
    await esperar(() => document.querySelector('dialog.confirmacao') !== null, 'a confirmação');
    expect(document.querySelector('dialog.confirmacao')!.textContent).toContain('Dar acesso de administrador a Outra Pessoa?');
    expect(document.querySelector('dialog.confirmacao')!.textContent).toContain('O grau continua o mesmo.');
    await clicar(botao('Cancelar')!);
    await assentar(20);
    expect(cadastros.salvarUsuario).not.toHaveBeenCalled();

    await clicar(campo('Outra Pessoa é administrador'));
    await esperar(() => botao('Dar acesso de administrador') !== undefined, 'a confirmação');
    await clicar(botao('Dar acesso de administrador')!);
    await esperar(() => vi.mocked(cadastros.salvarUsuario).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarUsuario).toHaveBeenCalledWith(OUTRA, { admin: true });
  });

  it('tirar o acesso de administrador também pede confirmação', async () => {
    banco.tabelas.usuarios[1] = { ...banco.tabelas.usuarios[1], admin: true };
    await abrir('/mais/usuarios');
    expect(campo('Outra Pessoa é administrador').checked).toBe(true);
    expect(campo<HTMLSelectElement>('Grau de Outra Pessoa').closest('.cartao')!.querySelector('.usuario-topo')!.textContent).toContain('Administrador');
    await clicar(campo('Outra Pessoa é administrador'));
    await esperar(() => botao('Tirar acesso de administrador') !== undefined, 'a confirmação');
    await clicar(botao('Tirar acesso de administrador')!);
    await esperar(() => vi.mocked(cadastros.salvarUsuario).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarUsuario).toHaveBeenCalledWith(OUTRA, { admin: false });
  });

  it('quem se cadastrou antes aparece com "Grau não informado"; no perfil que administra, a marca só sai depois do grau', async () => {
    banco.tabelas.usuarios[1] = { ...banco.tabelas.usuarios[1], grau: null, admin: true, nivel_id: 1 };
    await abrir('/mais/usuarios');
    const dela = campo<HTMLSelectElement>('Grau de Outra Pessoa');
    expect(dela.value).toBe('');
    expect(dela.selectedOptions[0].textContent).toBe('Grau não informado');
    expect(campo('Outra Pessoa é administrador').checked).toBe(true);
    expect(campo('Outra Pessoa é administrador').disabled).toBe(true);
    expect(texto()).toContain('Para tirar o acesso de administrador, informe antes o grau.');
  });

  it('passar alguém para Mestre Representante pede confirmação', async () => {
    await abrir('/mais/usuarios');
    await escolher(campo<HTMLSelectElement>('Grau de Outra Pessoa'), 'mestre_representante');
    await esperar(() => botao('Passar para Mestre Representante') !== undefined, 'a confirmação');
    expect(cadastros.salvarUsuario).not.toHaveBeenCalled();
    await clicar(botao('Passar para Mestre Representante')!);
    await esperar(() => vi.mocked(cadastros.salvarUsuario).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarUsuario).toHaveBeenCalledWith(OUTRA, { grau: 'mestre_representante' });
  });

  it('desativar grava só o ativo', async () => {
    await abrir('/mais/usuarios');
    await clicar(campo('Outra Pessoa está ativo'));
    await esperar(() => vi.mocked(cadastros.salvarUsuario).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarUsuario).toHaveBeenCalledWith(OUTRA, { ativo: false });
  });
});

describe('Mais › Perfis de acesso', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));
  const cartao = (nome: string) => [...document.querySelectorAll('.cartao.perfil')].find((c) => c.querySelector('h2')?.textContent === nome)!;

  it('os quatro perfis têm nome fixo; o Mestre Representante não tem parâmetros', async () => {
    await abrir('/mais/niveis');
    expect(document.querySelector('h1')!.textContent).toBe('Perfis de acesso');
    expect([...document.querySelectorAll('.cartao.perfil h2')].map((h) => h.textContent))
      .toEqual(['Mestre Representante', 'Quadro de Mestre', 'Corpo do Conselho', 'Irmandade']);
    expect(cartao('Mestre Representante').textContent).toContain('Vê e edita tudo');
    expect(cartao('Mestre Representante').querySelector('input, select')).toBeNull();
    expect(cartao('Irmandade').textContent).toContain('Grau: Corpo Instrutivo e Quadro de Sócios');
    // nenhum campo para trocar o nome do perfil
    expect(document.querySelector('.cartao.perfil input[type="text"]')).toBeNull();
  });

  it('cada perfil de visualização tem meses à frente, não confirmados e os tipos, todos marcados de início', async () => {
    await abrir('/mais/niveis');
    expect(campo('Irmandade: meses à frente').value).toBe('1');
    expect(campo('Quadro de Mestre: meses à frente').value).toBe('');
    expect(campo('Irmandade: ver eventos não confirmados').checked).toBe(false);
    const tipos = [...cartao('Irmandade').querySelectorAll('.tipos label')];
    // todos os tipos de registro, inclusive as informações
    expect(tipos.map((l) => l.textContent).sort()).toEqual(['Aniversário', 'Data comemorativa', 'Feriado', 'Lua', 'Sessão Instrutiva', 'Sessão de Escala']);
    expect(tipos.every((l) => l.querySelector('input')!.checked)).toBe(true);
    // é o painel dos filtros sem a escolha "Local e regional"
    expect(cartao('Irmandade').querySelector('.origem')).toBeNull();
  });

  it('desmarcar um tipo grava a lista dos ocultos daquele perfil; desmarcar e marcar todos também', async () => {
    await abrir('/mais/niveis');
    const lua = [...cartao('Irmandade').querySelectorAll('.tipos label')].find((l) => l.textContent === 'Lua')!;
    await clicar(lua.querySelector('input')!);
    await esperar(() => vi.mocked(cadastros.salvarNivel).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarNivel).toHaveBeenLastCalledWith(4, { tipos_ocultos: [TIPO_LUA] });
    expect(lua.querySelector('input')!.checked).toBe(false);
    // o outro perfil não muda
    expect([...cartao('Corpo do Conselho').querySelectorAll<HTMLInputElement>('.tipos input')].every((i) => i.checked)).toBe(true);

    await esperar(() => !botaoDe('Irmandade', 'Desmarcar todos').disabled, 'a gravação terminar');
    await clicar(botaoDe('Irmandade', 'Desmarcar todos'));
    await esperar(() => vi.mocked(cadastros.salvarNivel).mock.calls.length === 2, 'gravar');
    expect((vi.mocked(cadastros.salvarNivel).mock.lastCall![1].tipos_ocultos as string[])).toHaveLength(6);
    expect(cartao('Irmandade').textContent).toContain('quem tem este perfil vê o calendário vazio');
    await clicar(botaoDe('Irmandade', 'Marcar todos'));
    await esperar(() => vi.mocked(cadastros.salvarNivel).mock.calls.length === 3, 'gravar');
    expect(cadastros.salvarNivel).toHaveBeenLastCalledWith(4, { tipos_ocultos: [] });
  });
  const botaoDe = (perfil: string, nome: string) => [...cartao(perfil).querySelectorAll('button')].find((b) => b.textContent === nome)!;

  it('o perfil que já tem tipos ocultos abre com eles desmarcados', async () => {
    banco.tabelas.niveis[3] = { ...banco.tabelas.niveis[3], tipos_ocultos: [TIPO_ESCALA] };
    await abrir('/mais/niveis');
    const marcados = Object.fromEntries([...cartao('Irmandade').querySelectorAll('.tipos label')].map((l) => [l.textContent, l.querySelector('input')!.checked]));
    expect(marcados['Sessão de Escala']).toBe(false);
    expect(marcados['Sessão Instrutiva']).toBe(true);
  });

  it('meses à frente: número grava o número, vazio grava "sem limite"; não confirmados grava na hora', async () => {
    await abrir('/mais/niveis');
    const meses = campo('Irmandade: meses à frente');
    const sair = async () => { await act(async () => { meses.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };
    await preencher(meses, '6'); await sair();
    await esperar(() => vi.mocked(cadastros.salvarNivel).mock.calls.length === 1, 'gravar');
    expect(cadastros.salvarNivel).toHaveBeenLastCalledWith(4, { horizonte_meses: 6 });
    await preencher(meses, ''); await sair();
    await esperar(() => vi.mocked(cadastros.salvarNivel).mock.calls.length === 2, 'gravar');
    expect(cadastros.salvarNivel).toHaveBeenLastCalledWith(4, { horizonte_meses: null });
    await clicar(campo('Corpo do Conselho: ver eventos não confirmados'));
    await esperar(() => vi.mocked(cadastros.salvarNivel).mock.calls.length === 3, 'gravar');
    expect(cadastros.salvarNivel).toHaveBeenLastCalledWith(3, { ve_nao_confirmados: true });
  });
});

describe('Mais › Convites', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));

  it('gera o link geral ou o link do Mestre Representante, no lugar da escolha de perfil', async () => {
    await abrir('/mais/convites');
    const tipo = doRotulo<HTMLSelectElement>('Tipo de link');
    expect(opcoes(tipo)).toEqual(['Link geral', 'Link do Mestre Representante']);
    expect(tipo.value).toBe('geral');
    expect(texto()).toContain('No cadastro a pessoa escolhe o grau em que está');
    await clicar(botao('Gerar convite')!);
    await esperar(() => vi.mocked(convites.criarConvite).mock.calls.length === 1, 'gerar');
    expect(convites.criarConvite).toHaveBeenLastCalledWith({ grau_fixo: null, validade_dias: 7, max_usos: null });

    await escolher(tipo, 'mestre');
    expect(texto()).toContain('Vale para 1 pessoa e expira em 24 horas.');
    // validade e limite não se aplicam ao link do Mestre Representante
    expect(document.querySelector('form input[type="number"]')).toBeNull();
    await clicar(botao('Gerar convite')!);
    await esperar(() => vi.mocked(convites.criarConvite).mock.calls.length === 2, 'gerar');
    expect(vi.mocked(convites.criarConvite).mock.lastCall![0].grau_fixo).toBe('mestre_representante');
  });

  it('a lista diz de que tipo é cada link, e o texto do WhatsApp acompanha', async () => {
    banco.tabelas.convites = [
      { ...banco.tabelas.convites[0], id: 'c-geral', token: 'token-geral' },
      { ...banco.tabelas.convites[0], id: 'c-mestre', token: 'token-mestre', grau_fixo: 'mestre_representante', nivel_id: 1 },
    ];
    await abrir('/mais/convites');
    await esperar(() => document.querySelectorAll('.cartao.convite').length === 2, 'os convites');
    const [geral, mestre] = [...document.querySelectorAll('.cartao.convite')];
    expect(geral.querySelector('strong')!.textContent).toBe('Link geral');
    expect(mestre.querySelector('strong')!.textContent).toBe('Link do Mestre Representante');
    const zap = (c: Element) => decodeURIComponent(c.querySelector('a')!.getAttribute('href')!);
    expect(zap(geral)).toContain('o grau em que está');
    expect(zap(geral)).toContain('#/convite/token-geral');
    expect(zap(mestre)).toContain('para o Mestre Representante');
  });
});

describe('quem pode editar', () => {
  it('administrador com grau de visualização tem as abas de quem edita e vê tudo', async () => {
    entrarComo({ ...NIVEL_PARCIAL, tipos_ocultos: [TIPO_LUA] }, { admin: true });
    await abrir('/');
    expect(navegacao()).toEqual(['#/', '#/lista', '#/registrar', '#/premissas', '#/mais']);
    await abrir('/mais/usuarios');
    expect(window.location.hash).toBe('#/mais/usuarios');
  });

  it('a Conta mostra o grau, o perfil e, para quem recebeu o acesso, "Administrador"', async () => {
    entrarComo(NIVEL_PARCIAL, { admin: true });
    await abrir('/conta');
    expect(document.querySelector('.conta dl')!.textContent).toBe('NomePessoa de TesteGrauQuadro de SóciosPerfil de acessoIrmandade · Administrador');
  });

  it('sem o acesso de administrador, o perfil de visualização continua sem as abas de editor, e os filtros não oferecem o tipo oculto', async () => {
    entrarComo({ ...NIVEL_PARCIAL, tipos_ocultos: [TIPO_LUA] });
    await abrir('/');
    expect(navegacao()).toEqual(['#/', '#/lista', '#/conta']);
    expect(banco.tabelas.usuarios[0].id).toBe(ID_USUARIO);
    await clicar(document.querySelector('button[aria-label*="iltr"], button[title*="iltr"]') ?? botao(/Filtr/)!);
    await esperar(() => document.querySelector('.filtros-painel') !== null, 'os filtros');
    const oferecidos = [...document.querySelectorAll('.filtros-painel .tipos label')].map((l) => l.textContent);
    expect(oferecidos).toContain('Sessão de Escala');
    expect(oferecidos).not.toContain('Lua');
  });
});
