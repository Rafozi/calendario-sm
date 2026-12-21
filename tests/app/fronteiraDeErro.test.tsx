/**
 * A fronteira de erro é o caminho de recuperação de todo incidente: sem ela, um erro de tela deixa a página em
 * branco e, no iPhone com o app instalado, não há botão de recarregar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assentar, botao, clicar, desmontarTudo, montar, prepararNavegador, texto } from './apoio/tela';

const atualizar = vi.hoisted(() => ({
  atualizarERecarregar: vi.fn(async () => {}),
  haVersaoNovaEsperando: vi.fn(async () => false),
}));
vi.mock('../../src/app/atualizarApp', () => atualizar);

const { default: FronteiraDeErro, ehErroDeCarregamento } = await import('../../src/app/componentes/FronteiraDeErro');

function Quebra({ erro }: { erro: Error }): never { throw erro; }

beforeEach(() => {
  prepararNavegador();
  sessionStorage.clear();
  atualizar.atualizarERecarregar.mockClear();
  atualizar.haVersaoNovaEsperando.mockReset().mockResolvedValue(false);
  vi.spyOn(console, 'error').mockImplementation(() => {}); // o React e a própria fronteira registram o erro
});
afterEach(desmontarTudo);

describe('FronteiraDeErro', () => {
  it('sem erro, mostra o conteúdo', async () => {
    await montar(<FronteiraDeErro><p>tudo certo</p></FronteiraDeErro>);
    expect(texto()).toContain('tudo certo');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('quando um filho quebra, mostra a tela de erro com o botão "Atualizar o app"', async () => {
    await montar(<FronteiraDeErro><Quebra erro={new Error('quebrou')} /></FronteiraDeErro>);
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(document.querySelector('h1')?.textContent).toBeTruthy();
    const atualizarApp = botao('Atualizar o app');
    expect(atualizarApp).toBeDefined();
    // erro comum, sem versão nova esperando: não recarrega sozinho
    await assentar(10);
    expect(atualizar.atualizarERecarregar).not.toHaveBeenCalled();
    await clicar(atualizarApp!);
    expect(atualizar.atualizarERecarregar).toHaveBeenCalledTimes(1);
  });

  it('erro ao baixar uma parte do app: recarrega sozinho uma única vez', async () => {
    const erro = new TypeError('Failed to fetch dynamically imported module: /assets/Premissas-abc.js');
    await montar(<FronteiraDeErro><Quebra erro={erro} /></FronteiraDeErro>);
    await assentar(10);
    expect(atualizar.atualizarERecarregar).toHaveBeenCalledTimes(1);
    // depois da recarga o erro continua: não tenta de novo (senão seria um laço), fica a tela com o botão
    await desmontarTudo();
    await montar(<FronteiraDeErro><Quebra erro={erro} /></FronteiraDeErro>);
    await assentar(10);
    expect(atualizar.atualizarERecarregar).toHaveBeenCalledTimes(1);
    expect(botao('Atualizar o app')).toBeDefined();
  });

  it('erro comum com versão nova já baixada: atualiza sozinho', async () => {
    atualizar.haVersaoNovaEsperando.mockResolvedValue(true);
    await montar(<FronteiraDeErro><Quebra erro={new Error('dado que o app antigo não entende')} /></FronteiraDeErro>);
    await assentar(10);
    expect(atualizar.atualizarERecarregar).toHaveBeenCalledTimes(1);
  });

  it('o erro de uma tela não derruba o que está fora da fronteira', async () => {
    await montar(<div><nav>abas</nav><FronteiraDeErro><Quebra erro={new Error('x')} /></FronteiraDeErro></div>);
    expect(texto()).toContain('abas');
  });

  it('reconhece os erros de carregamento dos navegadores', () => {
    expect(ehErroDeCarregamento(new TypeError('Failed to fetch dynamically imported module: x.js'))).toBe(true);
    expect(ehErroDeCarregamento(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(ehErroDeCarregamento(new Error('error loading dynamically imported module'))).toBe(true);
    expect(ehErroDeCarregamento(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
    expect(ehErroDeCarregamento(new TypeError("Cannot read properties of undefined (reading 'campos')"))).toBe(false);
    expect(ehErroDeCarregamento('texto qualquer')).toBe(false);
  });
});
