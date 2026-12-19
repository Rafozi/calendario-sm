import { Link } from 'react-router-dom';
import type { Alerta } from '../../dominio/motor/tipos';
import { NOVO_ID } from '../../dominio/motor/validar';

export default function ListaAlertas({ alertas, riscado = false }: { alertas: Alerta[]; riscado?: boolean }) {
  return (
    <ul className="alertas">
      {alertas.map((a) => (
        <li key={a.chave} className={`alerta ${a.forca}${riscado ? ' resolvido' : ''}`}>
          <span aria-hidden>{riscado ? '✅' : a.forca === 'obrigatoria' ? '🔴' : '🟡'}</span>{' '}
          <span className="mensagem">{a.mensagem}</span>
          {!riscado && a.correcaoSugerida && <small className="correcao">{a.correcaoSugerida}</small>}
          {!riscado && a.registrosIds.filter((id) => id !== NOVO_ID).map((id) => (
            <Link key={id} className="abrir" to={`/registrar/${id}`}>Abrir</Link>
          ))}
        </li>
      ))}
    </ul>
  );
}
