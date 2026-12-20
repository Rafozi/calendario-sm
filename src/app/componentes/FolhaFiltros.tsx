import { useEffect, useRef } from 'react';
import type { Filtro } from '../../dominio/visual';
import type { TipoRegistro } from '../../dominio/tipos';
import Filtros from './Filtros';

/** Celular: abaixo desta largura a folha cobre a tela (estilo.css, bloco ".folha"). */
const CELULAR = '(max-width: 899px)';

/**
 * Filtros do Calendário e da Lista. No computador ficam no fluxo, logo abaixo do cabeçalho; no celular abrem numa
 * folha inferior por cima do conteúdo, com fundo escurecido e "Pronto", em vez de empurrar a grade ou a lista.
 * Renderize só quando aberta.
 */
export default function FolhaFiltros({ tipos, filtro, aoMudar, aoFechar }: {
  tipos: TipoRegistro[]; filtro: Filtro; aoMudar(f: Filtro): void; aoFechar(): void;
}) {
  const pronto = useRef<HTMLButtonElement>(null);
  const celular = typeof matchMedia === 'function' && matchMedia(CELULAR).matches;
  // no celular a folha é modal: o foco vai para o "Pronto", para o leitor de tela começar dentro dela
  useEffect(() => { if (celular) pronto.current?.focus(); }, [celular]);
  return (
    <>
      <div className="folha-fundo" aria-hidden onClick={aoFechar} />
      <div className="folha" role="dialog" aria-label="Filtros" aria-modal={celular || undefined}
        onKeyDown={(e) => { if (e.key === 'Escape') aoFechar(); }}>
        <div className="folha-topo">
          <strong>Filtros</strong>
          <button ref={pronto} type="button" className="fantasma pequeno" onClick={aoFechar}>Pronto</button>
        </div>
        <Filtros tipos={tipos} filtro={filtro} aoMudar={aoMudar} />
      </div>
    </>
  );
}
