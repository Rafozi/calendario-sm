import { useCallback, type ReactNode } from 'react';
import { definirStatus } from '../../dados/geracao';
import { useConfirmacao } from './Confirmacao';
import { filaMudou } from './filaPendentes';
import { avisar } from './Retorno';

/**
 * Suspender uma sessão confirmada que um alerta indica (ex.: Escala a até 2 dias de uma Escala Anual).
 * Pede confirmação, grava como descartada, avisa "Sessão suspensa." e chama `depois` com o id.
 * Devolve [diálogo para renderizar, suspender(id)]. `suspender` lança se a gravação falhar.
 */
export function useSuspender(depois: (id: string) => void | Promise<void>): [ReactNode, (id: string) => Promise<void>] {
  const [dialogo, confirmar] = useConfirmacao();
  const suspender = useCallback(async (id: string) => {
    const ok = await confirmar({
      titulo: 'Suspender esta sessão?',
      texto: 'Ela sai do calendário para privilegiar a Escala Anual próxima, e o Gerar não a cria de novo neste ano.',
      acao: 'Suspender',
    });
    if (!ok) return;
    await definirStatus([id], 'descartado');
    avisar('Sessão suspensa.');
    filaMudou();
    await depois(id);
  }, [confirmar, depois]);
  return [dialogo, suspender];
}
