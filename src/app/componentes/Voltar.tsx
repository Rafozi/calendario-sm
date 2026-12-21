import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

/**
 * "Voltar" no topo das subpáginas: no app instalado no iPhone não existe o botão voltar do navegador.
 * `historico`: volta para a tela de onde veio (se houver), senão vai para `para`.
 */
export function Voltar({ para, historico = false, antes }: {
  para: string; historico?: boolean;
  /** Pergunta antes de sair (formulário com alterações): só volta se responder true. */
  antes?: () => Promise<boolean>;
}) {
  const navegar = useNavigate();
  const ir = async () => {
    if (antes && !(await antes())) return;
    if (historico && window.history.state?.idx > 0) navegar(-1); else navegar(para);
  };
  return (
    <button type="button" className="fantasma voltar" onClick={ir}>
      <ChevronLeft aria-hidden />Voltar
    </button>
  );
}
