import { useCallback, type ReactNode } from 'react';
import { descartarRegistro } from '../../dados/geracao';
import { formatarDataCurta } from '../../dominio/datas';
import { fraseDoMotivo } from '../../dominio/pendentes';
import { useConfirmacao } from './Confirmacao';
import type { PedidoSuspender } from './ListaAlertas';
import { filaMudou } from './filaPendentes';
import { avisar } from './Retorno';
import { comRede } from '../erroDeRede';

/** "a Sessão de Escala de sex, 08/01" (sem título, "a sessão de …"; sem data, "esta sessão"). */
function qual({ titulo, data }: PedidoSuspender): string {
  if (!data) return 'esta sessão';
  const nome = titulo ? (/^sess[ãa]o\b/i.test(titulo) ? `a ${titulo}` : titulo) : 'a sessão';
  return `${nome} de ${formatarDataCurta(data)}`;
}

/**
 * Suspender uma sessão que um alerta indica (Escala perto de uma Escala Anual, reserva de Casal que sobrou…).
 * O diálogo nomeia a sessão e diz o porquê numa frase ("Para privilegiar a Sessão de Escala Anual de 06/01.").
 * Pede confirmação, grava como descartada, avisa "Sessão suspensa." e chama `depois` com o id.
 * Devolve [diálogo para renderizar, suspender(pedido)]. Lança se a gravação falhar.
 */
export function useSuspender(depois: (id: string) => void | Promise<void>): [ReactNode, (pedido: PedidoSuspender) => Promise<void>] {
  const [dialogo, confirmar] = useConfirmacao();
  const suspender = useCallback(async (pedido: PedidoSuspender) => {
    const motivo = fraseDoMotivo(pedido.motivo);
    const nome = qual(pedido);
    const ok = await confirmar({
      titulo: `Suspender ${nome}?`,
      texto: <>
        {motivo && <p>{motivo}</p>}
        <p>Ela sai do calendário, e o Gerar não a cria de novo neste ano.</p>
      </>,
      acao: 'Suspender',
    });
    if (!ok) return;
    // sessão escolhida pelo editor, confirmada ou não; sem internet falha na hora
    await comRede(() => descartarRegistro(pedido.registroId));
    avisar('Sessão suspensa.');
    filaMudou();
    await depois(pedido.registroId);
  }, [confirmar, depois]);
  return [dialogo, suspender];
}
