import type { ReactNode } from 'react';

/** Moldura das telas sem login: marca no topo e conteúdo centralizado. */
export default function TelaEntrada({ titulo, subtitulo, children }: { titulo: string; subtitulo?: ReactNode; children: ReactNode }) {
  return (
    <main className="tela-entrada">
      <div className="caixa">
        <div className="marca">
          <img className="selo-marca" src={`${import.meta.env.BASE_URL}icone.svg`} alt="" width={112} height={112} />
          <h1>{titulo}</h1>
          {subtitulo && <p>{subtitulo}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
