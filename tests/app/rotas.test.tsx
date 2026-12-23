/**
 * Teste de fumaça das telas: abre cada rota do app com o Supabase de mentira e confere que a tela aparece
 * sem cair na fronteira de erro ("Algo deu errado"). É o que barra no CI um erro de execução ao renderizar
 * (a tela branca), sem precisar de banco nem de navegador.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ID_PREMISSA, ID_REGISTRO, NIVEL_EDICAO, NIVEL_PARCIAL, banco, entrarComo, reiniciarBanco, supabaseFalso,
} from './apoio/supabaseFalso';
import {
  assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, preencher, prepararNavegador, texto, titulo,
} from './apoio/tela';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/supabaseFalso')).supabaseFalso }));

const { default: App } = await import('../../src/app/App');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');

let errosDeTela: unknown[][] = [];

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  definirVersaoMinimaParaTeste(null);
  errosDeTela = [];
  const original = console.error;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    // a fronteira de erro registra assim o que pegou; os avisos do React passam direto
    if (args[0] === 'Erro na tela') errosDeTela.push(args); else original(...args);
  });
});

afterEach(async () => {
  await desmontarTudo();
});

/** Abre o app numa rota (o app usa HashRouter) e espera a tela assentar. */
async function abrir(rota: string): Promise<void> {
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => !texto().includes('Carregando…') && document.querySelector('h1') !== null, `a tela de ${rota} aparecer`);
  await assentar(20);
}

function semErroDeTela(rota: string): void {
  expect(errosDeTela, `a fronteira de erro pegou um erro em ${rota}`).toEqual([]);
  expect(document.querySelector('.erro-tela'), `tela de erro em ${rota}`).toBeNull();
  expect(texto()).not.toContain('Algo deu errado');
}

const navegacao = () => [...document.querySelectorAll('nav[aria-label="Principal"] a')].map((a) => a.getAttribute('href'));

/** Rotas de qualquer pessoa com login, com um pedaço estável do título. */
const ROTAS_DE_TODOS: [string, RegExp][] = [
  ['/', /\d{4}/], // Calendário: mês e ano
  ['/lista', /Lista/],
  ['/conta', /conta/i],
];

/** Rotas só de editor. */
const ROTAS_DE_EDITOR: [string, RegExp][] = [
  ['/registrar', /Registrar/],
  ['/registrar/novo', /registro/i],
  [`/registrar/${ID_REGISTRO}`, /./],
  ['/premissas', /Premissas/],
  ['/premissas/nova', /premissa/i],
  [`/premissas/${ID_PREMISSA}`, /premissa/i],
  ['/mais', /Mais/],
  ['/mais/usuarios', /Usuários/],
  ['/mais/convites', /Convites/],
  ['/mais/niveis', /Perfis de acesso/],
  ['/mais/tipos', /Tipos/],
  ['/mais/aniversarios', /Aniversários/],
  ['/mais/informacoes', /informações/i],
  ['/mais/importar-regional', /Importar regional/],
  ['/mais/exportar', /Exportar/],
  ['/mais/erros', /Erros/],
];

describe('editor: toda rota abre sem cair na fronteira de erro', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));

  it.each([...ROTAS_DE_TODOS, ...ROTAS_DE_EDITOR])('%s', async (rota, tituloEsperado) => {
    await abrir(rota);
    semErroDeTela(rota);
    expect(window.location.hash).toBe(`#${rota}`);
    expect(titulo()).toMatch(tituloEsperado);
    // a navegação principal do editor tem as cinco abas
    expect(navegacao()).toEqual(['#/', '#/lista', '#/registrar', '#/premissas', '#/mais']);
  });

  it('as telas mostram os dados que vieram do banco', async () => {
    await abrir('/premissas');
    expect(texto()).toContain('Escala: 1º e 3º sábado de cada mês.');
    await desmontarTudo();
    await abrir('/mais/usuarios');
    expect(texto()).toContain('Outra Pessoa');
    await desmontarTudo();
    await abrir('/lista');
    semErroDeTela('/lista');
  });

  it('Tipos: não há mais seletor de cor; o ponto usa a cor calculada (núcleo/região, sessão/evento/informação)', async () => {
    const { PALETA } = await import('../../src/dominio/visual');
    const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
    await abrir('/mais/tipos');
    expect(document.querySelector('input[type="color"]')).toBeNull();
    expect(texto()).toContain('A cor não se escolhe');
    const ponto = (nome: string) => ([...document.querySelectorAll('.lista-linhas .linha')]
      .find((l) => l.querySelector('.cresce')?.firstChild?.textContent === nome)?.querySelector('.ponto') as HTMLElement).style.background;
    expect(ponto('Sessão de Escala')).toBe(rgb(PALETA.nucleo_sessao));
    expect(ponto('Lua')).toBe(rgb(PALETA.lua));
    expect(ponto('Feriado')).toBe(rgb(PALETA.feriado));
    expect(ponto('Data comemorativa')).toBe(rgb(PALETA.nucleo_informacao));
  });

  it('Calendário, painel de filtros: os tipos vêm por família e tom, e os títulos servem de legenda', async () => {
    await abrir('/');
    await clicar(botao(/Filtros/)!);
    const familias = [...document.querySelectorAll('fieldset.familia')];
    // o banco de mentira não tem tipos regionais: a família Região não aparece
    expect(familias.map((f) => f.querySelector('legend label')?.firstChild?.nextSibling?.textContent)).toEqual(['Núcleo', 'Outros']);
    expect([...familias[0].querySelectorAll('.tom-titulo')].map((d) => d.textContent)).toEqual(['Sessões', 'Informações']);
    expect(familias[1].textContent).toContain('Lua');
    expect(botao('Marcar todos')).toBeTruthy();
    expect(botao('Desmarcar todos')).toBeTruthy();
    expect(texto()).toContain('Local e regional');
  });

  it('rota desconhecida volta para o Calendário', async () => {
    await abrir('/nao-existe');
    expect(window.location.hash).toBe('#/');
    semErroDeTela('/nao-existe');
  });

  it('com o banco falhando em tudo, as telas mostram erro em vez de quebrar', async () => {
    for (const t of Object.keys(banco.tabelas)) if (t !== 'usuarios') banco.falhas[t] = { message: 'falhou', code: '500' };
    for (const [rota] of [...ROTAS_DE_TODOS, ...ROTAS_DE_EDITOR]) {
      esquecerTipos();
      await abrir(rota);
      semErroDeTela(rota);
      await desmontarTudo();
    }
  });

  it('sem internet e sem cópia no aparelho, as telas abrem com aviso em vez de quebrar', async () => {
    definirOnline(false);
    for (const [rota] of [...ROTAS_DE_TODOS, ...ROTAS_DE_EDITOR]) {
      await abrir(rota);
      semErroDeTela(rota);
      await desmontarTudo();
    }
  });
});

describe('perfil de visualização', () => {
  beforeEach(() => entrarComo(NIVEL_PARCIAL));

  it.each(ROTAS_DE_TODOS)('%s abre', async (rota, tituloEsperado) => {
    await abrir(rota);
    semErroDeTela(rota);
    expect(window.location.hash).toBe(`#${rota}`);
    expect(titulo()).toMatch(tituloEsperado);
    // sem as abas de editor; Conta no lugar de Mais
    expect(navegacao()).toEqual(['#/', '#/lista', '#/conta']);
  });

  it.each(ROTAS_DE_EDITOR)('%s é desviada para o Calendário', async (rota) => {
    await abrir(rota);
    semErroDeTela(rota);
    expect(window.location.hash).toBe('#/');
  });

  it('não consulta a fila de pendentes', async () => {
    await abrir('/');
    // o selo de pendentes da aba Registrar é só do editor
    expect(navegacao()).not.toContain('#/registrar');
    expect(banco.consultas.premissas ?? 0).toBe(0);
  });
});

describe('acesso', () => {
  it('sem login, rota protegida leva para Entrar', async () => {
    await abrir('/premissas');
    expect(window.location.hash).toBe('#/entrar');
    expect(botao('Entrar')).toBeDefined();
    semErroDeTela('/premissas');
  });

  it.each(['/entrar', '/recuperar', '/nova-senha', '/convite/token-de-teste', '/instalar'])('%s abre sem login', async (rota) => {
    await abrir(rota);
    semErroDeTela(rota);
    expect(window.location.hash).toBe(`#${rota}`);
    expect(document.querySelector('form, button, a')).not.toBeNull();
  });

  it('usuário desativado vê o aviso e nenhuma tela', async () => {
    entrarComo(NIVEL_EDICAO, { ativo: false });
    window.location.hash = '#/';
    await montar(<App />);
    await esperar(() => /desativado/i.test(texto()), 'o aviso de acesso desativado');
    // sem navegação e sem buscar dado nenhum além do próprio cadastro
    expect(document.querySelector('nav[aria-label="Principal"]')).toBeNull();
    expect(Object.keys(banco.consultas).filter((t) => t !== 'usuarios' && t !== 'app_config')).toEqual([]);
  });

  it('Entrar: senha errada mostra erro; senha certa entra no Calendário', async () => {
    await abrir('/entrar');
    const email = document.querySelector<HTMLInputElement>('input[type="email"]')!;
    const senha = document.querySelector<HTMLInputElement>('input[type="password"]')!;
    await preencher(email, 'pessoa@exemplo.test');
    await preencher(senha, 'senha-errada');
    await clicar(botao('Entrar')!);
    await esperar(() => document.querySelector('.erro') !== null, 'o erro de senha incorreta');
    expect(window.location.hash).toBe('#/entrar');

    supabaseFalso.auth.signInWithPassword.mockImplementationOnce(async () => {
      entrarComo(NIVEL_PARCIAL);
      return { data: null, error: null };
    });
    await preencher(senha, 'senha-certa');
    await clicar(botao('Entrar')!);
    // a tela só troca quando a sessão é conferida de novo; no app isso vem do evento SIGNED_IN
    const ouvinte = supabaseFalso.auth.onAuthStateChange.mock.calls.at(-1) as unknown as [(evento: string) => void];
    ouvinte[0]('SIGNED_IN');
    await esperar(() => window.location.hash === '#/' && document.querySelector('nav[aria-label="Principal"]') !== null,
      'o Calendário depois de entrar');
    semErroDeTela('/entrar');
  });

  it('Sair leva de volta para Entrar', async () => {
    entrarComo(NIVEL_PARCIAL);
    await abrir('/conta');
    await clicar(botao('Sair')!);
    await esperar(() => window.location.hash === '#/entrar', 'a tela de Entrar depois de sair');
    semErroDeTela('/conta');
  });
});

describe('aviso de versão', () => {
  beforeEach(() => entrarComo(NIVEL_EDICAO));
  const gerar = () => botao(/^Gerar \d{4}$/);

  it('banco na mesma versão: sem aviso e Gerar liberado', async () => {
    await abrir('/premissas');
    expect(texto()).not.toMatch(/versão nova do app/i);
    expect(gerar()?.disabled).toBe(false);
  });

  it('banco exige versão maior: aviso no topo e Gerar bloqueado', async () => {
    banco.tabelas.app_config = [{ chave: 'versao_minima', valor: '9999' }];
    await abrir('/premissas');
    await esperar(() => /versão nova do app/i.test(texto()), 'o aviso de versão nova');
    expect(document.querySelector('main [role="alert"]')).not.toBeNull();
    expect(gerar()?.disabled).toBe(true);
    semErroDeTela('/premissas');
  });

  it('premissa de modelo desconhecido: a lista abre e o Gerar fica bloqueado', async () => {
    banco.tabelas.premissas.push({ id: '00000000-0000-4000-8000-0000000000b9', modelo: 'modelo_do_futuro',
      tipo_alvo_id: null, parametros: { x: 1 }, forca: 'obrigatoria', ativa: true, descricao: 'Regra nova', ordem: 99 });
    await abrir('/premissas');
    semErroDeTela('/premissas');
    expect(texto()).toContain('Regra nova');
    expect(gerar()?.disabled).toBe(true);
  });

  // Auditoria 6 (achado por este teste): `validarRascunho` rodava antes da checagem `ehModeloConhecido` e lia
  // `MODELO_INFO[modelo].campos` de um modelo que não existe; a tela caía em "Algo deu errado".
  it('abrir para editar uma premissa de modelo desconhecido não cai na fronteira de erro', async () => {
    banco.tabelas.premissas.push({ id: '00000000-0000-4000-8000-0000000000b9', modelo: 'modelo_do_futuro',
      tipo_alvo_id: null, parametros: { x: 1 }, forca: 'obrigatoria', ativa: true, descricao: 'Regra nova', ordem: 99 });
    await abrir('/premissas/00000000-0000-4000-8000-0000000000b9');
    await assentar(50);
    semErroDeTela('/premissas/:id');
  });

  it('sem internet não consulta a versão nem bloqueia', async () => {
    definirOnline(false);
    banco.tabelas.app_config = [{ chave: 'versao_minima', valor: '9999' }];
    await abrir('/premissas');
    expect(banco.consultas.app_config ?? 0).toBe(0);
    expect(texto()).not.toMatch(/versão nova do app/i);
  });
});
