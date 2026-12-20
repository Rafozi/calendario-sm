import { useCallback, type ReactNode } from 'react';
import { definirStatus } from '../../dados/geracao';
import { useConfirmacao } from './Confirmacao';
import type { PedidoSuspender } from './ListaAlertas';
import { filaMudou } from './filaPendentes';
import { avisar } from './Retorno';

/**
 * Suspender uma sessão que um alerta indica (Escala perto de uma Escala Anual, reserva de Casal que sobrou…).
 * O motivo do diálogo vem do próprio alerta. Pede confirmação, grava como descartada, avisa "Sessão suspensa."
 * e chama `depois` com o id. Devolve [diálogo para renderizar, suspender(pedido)]. Lança se a gravação falhar.
 */
export function useSuspender(depois: (id: string) => void | Promise<void>): [ReactNode, (pedido: PedidoSuspender) => Promise<void>] {
  const [dialogo, confirmar] = useConfirmacao();
  const suspender = useCallback(async ({ registroId, motivo }: PedidoSuspender) => {
    const ok = await confirmar({
      titulo: 'Suspender esta sessão?',
      texto: <>
        {motivo && <p>{motivo}</p>}
        <p>Ela sai do calendário, e o Gerar não a cria de novo neste ano.</p>
      </>,
      acao: 'Suspender',
    });
    if (!ok) return;
    await definirStatus([registroId], 'descartado');
    avisar('Sessão suspensa.');
    filaMudou();
    await depois(registroId);
  }, [confirmar, depois]);
  return [dialogo, suspender];
}
