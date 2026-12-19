import { CalendarDays } from 'lucide-react';
import type { ReactNode } from 'react';

/** Moldura das telas sem login: marca no topo e conteúdo centralizado. */
export default function TelaEntrada({ titulo, subtitulo, children }: { titulo: string; subtitulo?: ReactNode; children: ReactNode }) {
  return (
    <main className="tela-entrada">
      <div className="caixa">
        <div className="marca">
          <span className="selo-marca" aria-hidden><CalendarDays /></span>
          <h1>{titulo}</h1>
          {subtitulo && <p>{subtitulo}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
