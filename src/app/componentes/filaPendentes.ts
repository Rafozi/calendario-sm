/** Aviso de que a fila de pendentes mudou (confirmar, descartar, salvar, gerar): o selo da aba Registrar recarrega. */
const EVENTO = 'calmr:fila-pendentes';

export function filaMudou() {
  window.dispatchEvent(new Event(EVENTO));
}

export function aoMudarFila(f: () => void): () => void {
  window.addEventListener(EVENTO, f);
  return () => window.removeEventListener(EVENTO, f);
}
