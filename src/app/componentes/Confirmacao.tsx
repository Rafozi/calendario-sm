import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

export interface PedidoConfirmacao {
  titulo: string;
  /** O que acontece, em uma ou duas frases. */
  texto?: ReactNode;
  /** Texto do botão de ação, com o efeito quantificado: "Excluir 61 sessões". */
  acao: string;
  /** Ações que apagam ou não têm volta ficam em vermelho. Padrão: true. */
  perigo?: boolean;
  /** Texto do botão que desiste. Padrão: "Cancelar" (troque quando a própria ação for um cancelamento). */
  desistir?: string;
}

/**
 * Diálogo de confirmação do app, no lugar do window.confirm (que no iPhone mostra o endereço e não tem estilo).
 * Foco inicial em "Cancelar", Esc fecha. Uso:
 *   const [dialogo, confirmar] = useConfirmacao();
 *   if (!(await confirmar({ titulo, texto, acao }))) return;
 *   ... e renderizar {dialogo} na tela.
 */
export function useConfirmacao(): [ReactNode, (p: PedidoConfirmacao) => Promise<boolean>] {
  const [pedido, setPedido] = useState<(PedidoConfirmacao & { responder(ok: boolean): void }) | null>(null);
  const confirmar = useCallback((p: PedidoConfirmacao) => new Promise<boolean>((resolve) => {
    setPedido({ ...p, responder: (ok) => { setPedido(null); resolve(ok); } });
  }), []);
  return [pedido ? <Dialogo key={pedido.titulo} {...pedido} /> : null, confirmar];
}

function Dialogo({ titulo, texto, acao, perigo = true, desistir = 'Cancelar', responder }: PedidoConfirmacao & { responder(ok: boolean): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    cancelar.current?.focus();
    return () => { if (d.open) d.close(); };
  }, []);
  return (
    <dialog ref={ref} className="confirmacao" aria-labelledby="confirmacao-titulo"
      onCancel={(e) => { e.preventDefault(); responder(false); }}
      onClick={(e) => { if (e.target === ref.current) responder(false); }}>
      <h2 id="confirmacao-titulo">{titulo}</h2>
      {texto && <div className="texto">{texto}</div>}
      <div className="botoes">
        <button ref={cancelar} type="button" className="secundario" onClick={() => responder(false)}>{desistir}</button>
        <button type="button" className={perigo ? 'perigo-cheio' : ''} onClick={() => responder(true)}>{acao}</button>
      </div>
    </dialog>
  );
}
