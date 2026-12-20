import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Alerta } from '../../dominio/motor/tipos';
import { NOVO_ID } from '../../dominio/motor/validar';

export default function ListaAlertas({ alertas, riscado = false, aoSuspender }: {
  alertas: Alerta[]; riscado?: boolean;
  /** Mostra "Suspender" nos alertas que trazem essa ação (ex.: Escala perto de uma Escala Anual). */
  aoSuspender?(registroId: string): void;
}) {
  return (
    <ul className="alertas">
      {alertas.map((a) => {
        const ids = riscado ? [] : a.registrosIds.filter((id) => id !== NOVO_ID);
        const Icone = riscado ? CircleCheck : a.forca === 'obrigatoria' ? CircleAlert : TriangleAlert;
        return (
          <li key={a.chave} className={`alerta ${a.forca}${riscado ? ' resolvido' : ''}`}>
            <Icone aria-label={riscado ? 'Resolvido' : a.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'} />
            <span className="mensagem">{a.mensagem}</span>
            {!riscado && a.correcaoSugerida && <small className="correcao">{a.correcaoSugerida}</small>}
            {!riscado && aoSuspender && a.acao?.tipo === 'suspender' && (
              <button type="button" className="secundario pequeno suspender" onClick={() => aoSuspender(a.acao!.registroId)}>
                Suspender
              </button>
            )}
            {ids.length > 0 && (
              <span className="links">
                {ids.map((id, i) => (
                  <Link key={id} className="abrir" to={`/registrar/${id}`}>
                    {ids.length > 1 ? `Abrir registro ${i + 1}` : 'Abrir registro'}
                  </Link>
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
