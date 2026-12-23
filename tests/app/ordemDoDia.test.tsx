/**
 * Lista do dia aberto com a alça de mudar a ordem: só para o nível Edição, com internet e com dois ou mais registros.
 * As setas na alça movem o registro, avisam a tela (que grava) e o leitor de tela ouve a nova posição. Dados fictícios.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ListaOrdenavel from '../../src/app/componentes/ListaOrdenavel';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';
import { desmontarTudo, montar, prepararNavegador } from './apoio/tela';

const tipo = { id: 't', codigo: null, nome: 'Evento de teste', categoria: 'evento', cor: '#000', e_sessao: false } as TipoRegistro;
const porTipo = new Map([[tipo.id, tipo]]);
const reg = (id: string, titulo: string): Registro => ({
  id, tipo_id: 't', data: '2031-03-12', hora: null, titulo, descricao: null, status: 'confirmado', origem: 'manual',
  chave_geracao: null, atualizado_em: '2031-01-01T00:00:00Z',
} as Registro);
const dois = [reg('a', 'Primeiro fictício'), reg('b', 'Segundo fictício')];

beforeEach(prepararNavegador);
afterEach(desmontarTudo);

const alcas = (onde: HTMLElement) => [...onde.querySelectorAll<HTMLButtonElement>('button.alca')];
const props = { porTipo, aoClicar: () => undefined };

describe('alça de mudar a ordem', () => {
  it('editor, com internet e dois registros: uma alça por registro, com nome e posição', async () => {
    const onde = await montar(<ListaOrdenavel {...props} registros={dois} podeOrdenar semInternet={false} aoMudar={() => {}} />);
    expect(alcas(onde)).toHaveLength(2);
    expect(alcas(onde)[0].getAttribute('aria-label')).toBe('Mudar a ordem de Primeiro fictício, 1º de 2');
  });
  it('quem só visualiza não vê alça', async () => {
    const onde = await montar(<ListaOrdenavel {...props} registros={dois} podeOrdenar={false} semInternet={false} aoMudar={() => {}} />);
    expect(alcas(onde)).toHaveLength(0);
    expect(onde.textContent).not.toContain('mudar a ordem');
  });
  it('com um registro só, não há o que ordenar', async () => {
    const onde = await montar(<ListaOrdenavel {...props} registros={[dois[0]]} podeOrdenar semInternet={false} aoMudar={() => {}} />);
    expect(alcas(onde)).toHaveLength(0);
  });
  it('sem internet: sem alça, com a dica', async () => {
    const onde = await montar(<ListaOrdenavel {...props} registros={dois} podeOrdenar semInternet aoMudar={() => {}} />);
    expect(alcas(onde)).toHaveLength(0);
    expect(onde.textContent).toContain('Sem internet: a ordem não pode ser mudada agora.');
  });

  it('seta para baixo e para cima movem o registro, chamam a gravação e anunciam a posição', async () => {
    const aoMudar = vi.fn();
    const onde = await montar(<ListaOrdenavel {...props} registros={dois} podeOrdenar semInternet={false} aoMudar={aoMudar} />);
    const teclar = async (b: HTMLButtonElement, key: string) => {
      await act(async () => { b.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    };
    await teclar(alcas(onde)[0], 'ArrowDown');
    expect(aoMudar).toHaveBeenLastCalledWith(['b', 'a']);
    const vivo = onde.querySelector('[aria-live="polite"]')!;
    expect(vivo.textContent).toBe('Primeiro fictício: agora é o 2º de 2.');
    await teclar(alcas(onde)[1], 'ArrowUp');
    expect(aoMudar).toHaveBeenLastCalledWith(['b', 'a']);
    // no topo, seta para cima não move: só repete a posição
    aoMudar.mockClear();
    await teclar(alcas(onde)[0], 'ArrowUp');
    expect(aoMudar).not.toHaveBeenCalled();
    expect(vivo.textContent).toBe('Primeiro fictício: agora é o 1º de 2.');
    // outras teclas não fazem nada
    await teclar(alcas(onde)[0], 'Enter');
    expect(aoMudar).not.toHaveBeenCalled();
  });
});
