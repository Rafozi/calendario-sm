/**
 * Ajudantes dos testes de tela com jsdom, só com react-dom (sem @testing-library, que não está instalado).
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';

// o React só deixa usar `act` quando o ambiente se declara de teste
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** O que o jsdom não tem e as telas usam. Chamar no beforeEach (os mocks são restaurados entre os testes). */
export function prepararNavegador(): void {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: false, media: consulta, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  // nenhuma chamada de rede de verdade: se alguma tela tentar, falha como "sem conexão"
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
  Element.prototype.scrollIntoView = () => {};
  window.scrollTo = () => {};
  if (typeof HTMLDialogElement !== 'undefined') {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
  }
}

/** Simula estar com ou sem internet (`navigator.onLine`). */
export function definirOnline(online: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
}

const montadas: { raiz: Root; onde: HTMLElement }[] = [];

export async function montar(el: ReactNode): Promise<HTMLElement> {
  const onde = document.createElement('div');
  document.body.appendChild(onde);
  const raiz = createRoot(onde);
  montadas.push({ raiz, onde });
  await act(async () => { raiz.render(el); });
  return onde;
}

/** Desmonta tudo o que os testes montaram. Chamar no afterEach. */
export async function desmontarTudo(): Promise<void> {
  for (const { raiz, onde } of montadas.splice(0)) {
    await act(async () => { raiz.unmount(); });
    onde.remove();
  }
}

/** Deixa as promessas e os efeitos pendentes rodarem. */
export async function assentar(ms = 0): Promise<void> {
  await act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
}

/** Espera a condição valer (as telas de editor são carregadas sob demanda e buscam dados ao abrir). */
export async function esperar(condicao: () => boolean, oQue: string, prazoMs = 5000): Promise<void> {
  const fim = Date.now() + prazoMs;
  while (!condicao()) {
    if (Date.now() > fim) throw new Error(`Esperei ${prazoMs} ms e não aconteceu: ${oQue}\nTela:\n${document.body.textContent?.slice(0, 600)}`);
    await assentar(5);
  }
}

export const texto = (): string => document.body.textContent ?? '';
export const titulo = (): string => document.querySelector('h1')?.textContent ?? '';

export async function clicar(el: Element): Promise<void> {
  await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
}

/** Preenche um campo controlado pelo React (o setter nativo é o que dispara o onChange). */
export async function preencher(campo: HTMLInputElement, valor: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export function botao(nome: RegExp | string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find((b) =>
    typeof nome === 'string' ? b.textContent?.trim() === nome : nome.test(b.textContent ?? ''));
}
