import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatarDataCurta } from '../../dominio/datas';
import type { Alerta } from '../../dominio/motor/tipos';
import { NOVO_ID } from '../../dominio/motor/validar';
import type { Registro } from '../../dominio/tipos';

/** O que suspender e por quê (o motivo vem do próprio alerta, ex.: "privilegiar a Escala Anual próxima"). */
export interface PedidoSuspender {
  registroId: string; motivo?: string;
  /** Título e data da sessão, para o diálogo dizer qual ("Suspender a Sessão de Escala de sex, 08/01?"). */
  titulo?: string; data?: string;
}

/** Do registro, o que os alertas usam: a data nos links ("Abrir qua, 06/01") e o título no diálogo de Suspender. */
export type ResumoRegistro = Pick<Registro, 'data' | 'titulo'>;

export default function ListaAlertas({ alertas, riscado = false, aoSuspender, registros, atual, salvarAntes }: {
  alertas: Alerta[]; riscado?: boolean;
  /** Mostra "Suspender" nos alertas que trazem essa ação (ex.: Escala perto de uma Escala Anual). */
  aoSuspender?(pedido: PedidoSuspender): void;
  /** id → registro, para os links dizerem "Abrir 07/01" em vez de "Abrir registro 1". */
  registros?: ReadonlyMap<string, ResumoRegistro>;
  /** Registro aberto agora: não ganha link para si mesmo. */
  atual?: string;
  /**
   * Registro aberto com alterações não salvas: suspendê-lo agora gravaria a versão antiga (na data antiga) e perderia
   * a edição. No lugar do botão aparece "Salve antes de suspender".
   */
  salvarAntes?: string;
}) {
  return (
    <ul className="alertas">
      {alertas.map((a) => {
        const ids = riscado ? [] : a.registrosIds.filter((id) => id !== NOVO_ID && id !== atual);
        const Icone = riscado ? CircleCheck : a.forca === 'obrigatoria' ? CircleAlert : TriangleAlert;
        const rotulo = (id: string, i: number) => {
          const data = registros?.get(id)?.data;
          if (data) return `Abrir ${formatarDataCurta(data)}`;
          return ids.length > 1 ? `Abrir registro ${i + 1}` : 'Abrir registro';
        };
        // registro ainda não salvo ("Novo registro") não tem o que suspender: o natural é não criá-lo
        const alvo = !riscado && aoSuspender && a.acao?.tipo === 'suspender' && a.acao.registroId !== NOVO_ID ? a.acao : null;
        return (
          <li key={a.chave} className={`alerta ${a.forca}${riscado ? ' resolvido' : ''}`}>
            <Icone aria-label={riscado ? 'Resolvido' : a.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'} />
            <span className="mensagem">{a.mensagem}</span>
            {!riscado && a.correcaoSugerida && <small className="correcao">{a.correcaoSugerida}</small>}
            {alvo && alvo.registroId === salvarAntes && <small className="correcao">Salve antes de suspender.</small>}
            {alvo && alvo.registroId !== salvarAntes && (
              <button type="button" className="secundario pequeno suspender"
                onClick={() => aoSuspender!({ registroId: alvo.registroId, motivo: alvo.motivo,
                  titulo: registros?.get(alvo.registroId)?.titulo, data: registros?.get(alvo.registroId)?.data })}>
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
