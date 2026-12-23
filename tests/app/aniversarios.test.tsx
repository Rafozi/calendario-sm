import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const dados = vi.hoisted(() => ({
  lista: [] as { id: string; nome: string; dia: number; mes: number }[],
  sincronizar: vi.fn(),
}));
vi.mock('../../src/dados/cadastros', () => ({
  listarAniversarios: vi.fn(async () => dados.lista),
  listarTipos: vi.fn(async () => []),
  salvarAniversario: vi.fn(async (a: { nome: string; dia: number; mes: number }) => { dados.lista = [...dados.lista, { id: 'novo', ...a }]; }),
  excluirAniversario: vi.fn(async (id: string) => { dados.lista = dados.lista.filter((a) => a.id !== id); }),
}));
vi.mock('../../src/dados/registros', () => ({ sincronizarAniversarios: dados.sincronizar }));

import Aniversarios from '../../src/app/paginas/mais/Aniversarios';
import { assentar, botao, clicar, desmontarTudo, esperar, montar, preencher, prepararNavegador, texto } from './apoio/tela';

const abrir = async () => { await montar(<MemoryRouter><Aniversarios /></MemoryRouter>); await esperar(() => texto().includes('M. Exemplo'), 'lista'); };
beforeEach(() => { prepararNavegador(); dados.lista = [{ id: 'a1', nome: 'M. Exemplo', dia: 3, mes: 5 }]; dados.sincronizar.mockReset(); });
afterEach(desmontarTudo);

const campoData = () => document.querySelector<HTMLInputElement>('form input[type="date"]')!;
async function adicionar(nome: string, data = '2026-03-14') {
  await preencher(document.querySelector<HTMLInputElement>('form input[placeholder]')!, nome);
  if (data) await preencher(campoData(), data);
  await clicar(botao('Adicionar')!);
}

test('o nome tem o exemplo "M. Nome" e a data é um campo só, com o calendário do navegador', async () => {
  await abrir();
  expect(document.querySelector<HTMLInputElement>('form input[placeholder]')!.placeholder).toBe('M. Nome');
  expect(document.querySelectorAll('form input[type="number"]')).toHaveLength(0);
  expect(campoData().closest('label')!.textContent).toBe('Data do aniversário');
  expect(texto()).toContain('O ano não é guardado: só o dia e o mês.');
});

test('da data escolhida só o dia e o mês são guardados, seja qual for o ano', async () => {
  const cadastros = await import('../../src/dados/cadastros');
  dados.sincronizar.mockResolvedValue([2027]);
  await abrir();
  await adicionar('M. Fictício', '1961-11-07');
  await esperar(() => texto().includes('Calendário atualizado (2027).'), 'retorno');
  expect(vi.mocked(cadastros.salvarAniversario)).toHaveBeenLastCalledWith({ nome: 'M. Fictício', dia: 7, mes: 11 });
  expect(texto()).toContain('07/11 · M. Fictício');
  // o formulário volta vazio para o próximo
  expect(campoData().value).toBe('');
});

test('sem data não envia; 29/02 é aceito e explica o que acontece nos outros anos', async () => {
  const cadastros = await import('../../src/dados/cadastros');
  vi.mocked(cadastros.salvarAniversario).mockClear();
  dados.sincronizar.mockResolvedValue([]);
  await abrir();
  await adicionar('M. Fictício', '');
  await assentar();
  expect(vi.mocked(cadastros.salvarAniversario)).not.toHaveBeenCalled();
  expect(dados.sincronizar).not.toHaveBeenCalled();
  await preencher(campoData(), '2028-02-29');
  expect(texto()).toContain('Nos anos sem 29 de fevereiro, aparece em 28/02.');
  await clicar(botao('Adicionar')!);
  await esperar(() => vi.mocked(cadastros.salvarAniversario).mock.calls.length === 1, 'gravação');
  expect(vi.mocked(cadastros.salvarAniversario)).toHaveBeenLastCalledWith({ nome: 'M. Fictício', dia: 29, mes: 2 });
});

test('adicionar um aniversário leva o cadastro ao calendário dos anos já gerados e diz quais', async () => {
  dados.sincronizar.mockResolvedValue([2027, 2028]);
  await abrir();
  await adicionar('M. Fictício');
  await esperar(() => texto().includes('Calendário atualizado (2027 a 2028).'), 'retorno');
  expect(dados.sincronizar).toHaveBeenCalledTimes(1);
  expect(dados.sincronizar.mock.calls[0][0].map((a: { nome: string }) => a.nome)).toEqual(['M. Exemplo', 'M. Fictício']);
});

test('sem ano gerado, explica que aparece depois de gerar as informações', async () => {
  dados.sincronizar.mockResolvedValue([]);
  await abrir();
  await adicionar('M. Fictício');
  await esperar(() => texto().includes('Vai aparecer no calendário quando as informações do ano forem geradas'), 'explicação');
});

test('excluir também atualiza o calendário; se a atualização falhar, avisa e deixa tentar de novo', async () => {
  dados.sincronizar.mockRejectedValueOnce(new Error('rede'));
  await abrir();
  await clicar(botao('Excluir')!);
  await esperar(() => !!document.querySelector('dialog, [role="dialog"], [role="alertdialog"]'), 'diálogo');
  const dialogo = document.querySelector('dialog, [role="dialog"], [role="alertdialog"]')!;
  await clicar([...dialogo.querySelectorAll('button')].find((b) => b.textContent === 'Excluir')!);
  await esperar(() => texto().includes('O cadastro foi salvo, mas o calendário não foi atualizado'), 'aviso de falha');
  dados.sincronizar.mockResolvedValue([2027]);
  await clicar(botao('Tentar de novo')!);
  await esperar(() => texto().includes('Calendário atualizado (2027).'), 'retorno');
  expect(dados.sincronizar.mock.calls[1][0]).toEqual([]);
});
