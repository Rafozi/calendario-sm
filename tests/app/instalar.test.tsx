/** "Como instalar no celular": o passo a passo do aparelho de quem lê vem primeiro, e os links levam até a página. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reiniciarBanco } from './apoio/supabaseFalso';
import { assentar, definirOnline, desmontarTudo, esperar, montar, prepararNavegador, texto } from './apoio/tela';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/supabaseFalso')).supabaseFalso }));

const { default: App } = await import('../../src/app/App');
const { sistemaDoAparelho } = await import('../../src/app/instalacao');

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';

async function abrir(rota: string, agente?: string) {
  if (agente) vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agente);
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => document.querySelector('h1') !== null, `a tela de ${rota} aparecer`);
  await assentar(10);
}
const titulos = () => [...document.querySelectorAll('.instalar-passos h2')].map((h) => h.textContent);

beforeEach(() => { prepararNavegador(); definirOnline(true); reiniciarBanco(); localStorage.clear(); });
afterEach(async () => { vi.restoreAllMocks(); await desmontarTudo(); });

describe('Como instalar no celular', () => {
  it('reconhece o sistema do aparelho', () => {
    expect(sistemaDoAparelho(IPHONE)).toBe('ios');
    expect(sistemaDoAparelho(ANDROID)).toBe('android');
    expect(sistemaDoAparelho('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('outro');
  });

  it('no iPhone, os passos do iPhone vêm primeiro e marcados como "este aparelho"', async () => {
    await abrir('/instalar', IPHONE);
    expect(titulos()).toEqual(['iPhone e iPadeste aparelho', 'Android']);
    expect(texto()).toContain('Adicionar à Tela de Início');
    expect(texto()).toContain('Instalar app');
  });

  it('no Android, os passos do Android vêm primeiro', async () => {
    await abrir('/instalar', ANDROID);
    expect(titulos()).toEqual(['Androideste aparelho', 'iPhone e iPad']);
  });

  it('a tela de entrada tem o link para a página', async () => {
    await abrir('/entrar');
    expect(document.querySelector('a[href="#/instalar"]')?.textContent).toBe('Como instalar no celular');
  });
});
