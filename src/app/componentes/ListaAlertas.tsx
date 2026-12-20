import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatarDataCurta } from '../../dominio/datas';
import type { Alerta } from '../../dominio/motor/tipos';
import { NOVO_ID } from '../../dominio/motor/validar';

/** O que suspender e por quê (o motivo vem do próprio alerta, ex.: "privilegiar a Escala Anual próxima"). */
export interface PedidoSuspender { registroId: string; motivo?: string }

export default function ListaAlertas({ alertas, riscado = false, aoSuspender, datas, atual }: {
  alertas: Alerta[]; riscado?: boolean;
  /** Mostra "Suspender" nos alertas que trazem essa ação (ex.: Escala perto de uma Escala Anual). */
  aoSuspender?(pedido: PedidoSuspender): void;
  /** id → data dos registros, para os links dizerem "Abrir 07/01" em vez de "Abrir registro 1". */
  datas?: ReadonlyMap<string, string>;
  /** Registro aberto agora: não ganha link para si mesmo. */
  atual?: string;
}) {
  return (
    <ul className="alertas">
      {alertas.map((a) => {
        const ids = riscado ? [] : a.registrosIds.filter((id) => id !== NOVO_ID && id !== atual);
        const Icone = riscado ? CircleCheck : a.forca === 'obrigatoria' ? CircleAlert : TriangleAlert;
        const rotulo = (id: string, i: number) => {
          const data = datas?.get(id);
          if (data) return `Abrir ${formatarDataCurta(data)}`;
          return ids.length > 1 ? `Abrir registro ${i + 1}` : 'Abrir registro';
        };
        return (
          <li key={a.chave} className={`alerta ${a.forca}${riscado ? ' resolvido' : ''}`}>
            <Icone aria-label={riscado ? 'Resolvido' : a.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'} />
            <span className="mensagem">{a.mensagem}</span>
            {!riscado && a.correcaoSugerida && <small className="correcao">{a.correcaoSugerida}</small>}
            {!riscado && aoSuspender && a.acao?.tipo === 'suspender' && (
              <button type="button" className="secundario pequeno suspender"
                onClick={() => aoSuspender({ registroId: a.acao!.registroId, motivo: (a.acao as { motivo?: string }).motivo })}>
                Suspender
              </button>
            )}
            {ids.length > 0 && (
              <span className="links">
                {ids.map((id, i) => (
                  <Link key={id} className="abrir" to={`/registrar/${id}`}>{rotulo(id, i)}</Link>
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
