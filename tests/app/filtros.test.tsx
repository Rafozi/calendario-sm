/**
 * Painel de filtros: tipos agrupados por família e tom, "Marcar todos" / "Desmarcar todos" e a caixa de cada família
 * (com o estado "pela metade"). Tipos fictícios; sem banco.
 */
import { useState } from 'react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import Filtros from '../../src/app/componentes/Filtros';
import { FILTRO_PADRAO, type Filtro } from '../../src/dominio/visual';
import type { TipoRegistro } from '../../src/dominio/tipos';
import { botao, clicar, desmontarTudo, montar, prepararNavegador, texto } from './apoio/tela';

const tp = (id: string, nome: string, extra: Partial<TipoRegistro> = {}): TipoRegistro =>
  ({ id, nome, codigo: null, categoria: 'evento', cor: '#000000', e_sessao: false, ...extra });
const TIPOS = [
  tp('esc', 'Escala', { e_sessao: true }), tp('dir', 'Direção', { e_sessao: true }), tp('cas', 'Casamento'),
  tp('ani', 'Aniversário de Mestre', { categoria: 'informacao' }),
  tp('reg', 'Regional', { codigo: 'regional' }), tp('rs', 'Sessão Regional', { codigo: 'regional_sessao' }),
  tp('ri', 'Informação Regional', { codigo: 'regional_info', categoria: 'informacao' }),
  tp('lua', 'Fase da Lua', { codigo: 'lua', categoria: 'informacao' }),
  tp('fer', 'Feriado', { codigo: 'feriado', categoria: 'informacao' }),
];

let atual: Filtro = FILTRO_PADRAO;
function Painel() {
  const [f, setF] = useState<Filtro>(FILTRO_PADRAO);
  atual = f;
  return <Filtros tipos={TIPOS} filtro={f} aoMudar={setF} />;
}

beforeEach(() => { prepararNavegador(); atual = FILTRO_PADRAO; });
afterEach(desmontarTudo);

const familia = (nome: string) => [...document.querySelectorAll<HTMLFieldSetElement>('fieldset.familia')]
  .find((f) => f.querySelector('legend')?.textContent?.startsWith(nome))!;
const caixa = (nome: string) => familia(nome).querySelector<HTMLInputElement>('legend input')!;
const pilula = (nome: string) => [...document.querySelectorAll<HTMLLabelElement>('.tipos label')]
  .find((l) => l.textContent === nome)!.querySelector('input')!;

test('agrupa por família e tom, em ordem alfabética, e mostra o tipo "Regional" em Região', async () => {
  await montar(<Painel />);
  const nucleo = familia('Núcleo');
  expect([...nucleo.querySelectorAll('.tom-titulo')].map((e) => e.textContent)).toEqual(['Sessões', 'Eventos', 'Informações']);
  expect([...nucleo.querySelectorAll('.tom')][0].querySelectorAll('.tipos label')[0].textContent).toBe('Direção');
  expect(familia('Região').textContent).toContain('Regional');
  expect(familia('Outros').querySelectorAll('.tom-titulo')).toHaveLength(0);
  expect(familia('Outros').textContent).toContain('Fase da Lua');
});

test('Desmarcar todos, Marcar todos e o aviso de nenhum tipo', async () => {
  await montar(<Painel />);
  expect(botao('Marcar todos')!.disabled).toBe(true);
  await clicar(botao('Desmarcar todos')!);
  expect(atual.tiposOcultos.size).toBe(TIPOS.length);
  expect(texto()).toContain('Nenhum tipo marcado');
  expect(botao('Desmarcar todos')!.disabled).toBe(true);
  await clicar(botao('Marcar todos')!);
  expect(atual.tiposOcultos.size).toBe(0);
  expect(texto()).not.toContain('Nenhum tipo marcado');
});

test('a caixa da família marca, desmarca e fica pela metade', async () => {
  await montar(<Painel />);
  await clicar(caixa('Região'));
  expect([...atual.tiposOcultos].sort()).toEqual(['reg', 'ri', 'rs']);
  expect(caixa('Região').checked).toBe(false);
  expect(caixa('Núcleo').checked).toBe(true);
  await clicar(pilula('Regional'));
  expect(caixa('Região').indeterminate).toBe(true);
  expect(familia('Região').textContent).toContain('1 de 3');
  await clicar(caixa('Região'));
  expect(atual.tiposOcultos.size).toBe(0);
  expect(caixa('Região').indeterminate).toBe(false);
});

test('a origem continua no seletor "Mostrar" e não muda com Marcar/Desmarcar', async () => {
  await montar(<Painel />);
  const sel = document.querySelector<HTMLSelectElement>('.origem select')!;
  const { act } = await import('react');
  await act(async () => { sel.value = 'regional'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  await clicar(botao('Desmarcar todos')!);
  expect(atual.origem).toBe('regional');
});
