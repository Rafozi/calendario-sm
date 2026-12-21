import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { deISO, formatarDataCurta } from '../../dominio/datas';
import { REGRA_SO_VALE_PARA_O_NOVO, type Impacto, type RegistroAfetado } from '../../dominio/impacto';
import type { Alerta } from '../../dominio/motor/tipos';
import { plural } from '../../dominio/plural';

/** Linhas à vista antes do "ver todos": no celular, a lista inteira empurraria os botões para fora da tela. */
const A_VISTA = 5;

const ROTULO: Record<RegistroAfetado['situacao'], string> = {
  sugestao: 'pendente', confirmado: 'confirmado', manual: 'lançado à mão',
};

/**
 * "Impacto da mudança": depois de mudar uma regra num ano já gerado, quais registros passam a ter alerta com ela.
 * Duas saídas: manter tudo como está, ou refazer só as sugestões que ainda estão pendentes.
 */
export default function ImpactoDaRegra({ impacto, regra, ocupado, erro, aoManter, aoRefazer }: {
  impacto: Impacto;
  /** Descrição da regra que mudou. */
  regra: string;
  /** Refazendo: os botões ficam desligados. */
  ocupado: boolean;
  erro?: string;
  aoManter(): void;
  aoRefazer(sugestoes: RegistroAfetado[], ficam: number): void;
}) {
  const pendentes = impacto.ganham.filter((r) => r.refazivel);
  const ficam = impacto.ganham.filter((r) => !r.refazivel);
  const total = impacto.ganham.length;
  return (
    <div className="cartao impacto-regra" role="region" aria-labelledby="impacto-titulo">
      <h2 id="impacto-titulo">Impacto da mudança</h2>
      <p>
        Regra salva: “{regra}”.{' '}
        {total > 0
          ? `${plural(total, 'registro')} de ${impacto.ano} ${total === 1 ? 'passa' : 'passam'} a ter alerta com ela.`
          : `Ela cria ${plural(impacto.novosSemRegistro.length, 'alerta')} em ${impacto.ano}.`}
      </p>
      <p className="sutil">{REGRA_SO_VALE_PARA_O_NOVO} O que já está no calendário não muda sozinho.</p>
      {pendentes.length > 0 && (
        <Grupo titulo={`Sugestões pendentes (${pendentes.length})`} ano={impacto.ano} registros={pendentes} />
      )}
      {ficam.length > 0 && (
        <Grupo titulo={`Confirmados: ajuste à mão se quiser (${ficam.length})`} ano={impacto.ano} registros={ficam} comSituacao />
      )}
      {impacto.novosSemRegistro.length > 0 && (
        <Avulsos titulo={`Outros alertas novos (${impacto.novosSemRegistro.length})`} alertas={impacto.novosSemRegistro} />
      )}
      {impacto.perdem.length > 0 && (
        <p className="sutil">{plural(impacto.perdem.length, 'registro')} {impacto.perdem.length === 1 ? 'deixa' : 'deixam'} de ter alerta.</p>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="grupo-botoes">
        {pendentes.length > 0 && (
          <button type="button" disabled={ocupado} onClick={() => aoRefazer(pendentes, ficam.length)}>
            {ocupado ? 'Refazendo…' : 'Refazer as sugestões pendentes'}
          </button>
        )}
        <button type="button" className="secundario" disabled={ocupado} onClick={aoManter}>Manter como está</button>
      </div>
      <p className="sutil">Mantendo, os alertas continuam aparecendo em Alertas de {impacto.ano}.</p>
    </div>
  );
}

function Icone({ forca }: { forca: Alerta['forca'] }) {
  return forca === 'obrigatoria'
    ? <CircleAlert aria-label="Obrigatória" size={16} color="var(--erro)" />
    : <TriangleAlert aria-label="Preferência" size={16} color="var(--atencao)" />;
}

function Grupo({ titulo, ano, registros, comSituacao = false }: {
  titulo: string; ano: number; registros: RegistroAfetado[]; comSituacao?: boolean;
}) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? registros : registros.slice(0, A_VISTA);
  // a data de um registro de outro ano (margem de dezembro ou janeiro) leva o ano, para não parecer deste
  const data = (r: RegistroAfetado) => (deISO(r.data).ano === ano ? formatarDataCurta(r.data) : `${formatarDataCurta(r.data)}/${deISO(r.data).ano}`);
  return (
    <div className="impacto-grupo">
      <h3>{titulo}</h3>
      <ul className="impacto-lista">
        {visiveis.map((r) => (
          <li key={r.id}>
            <Link to={`/registrar/${r.id}`}>{data(r)} · {r.tipoNome}</Link>
            {comSituacao && <small className="sutil"> ({ROTULO[r.situacao]})</small>}
            {r.alertas.map((a) => (
              <span key={a.chave} className="impacto-alerta"><Icone forca={a.forca} /> {a.mensagem}</span>
            ))}
          </li>
        ))}
      </ul>
      {registros.length > A_VISTA && (
        <button type="button" className="link" aria-expanded={todos} onClick={() => setTodos((v) => !v)}>
          {todos ? 'ver menos' : `ver todos (${registros.length})`}
        </button>
      )}
    </div>
  );
}

function Avulsos({ titulo, alertas }: { titulo: string; alertas: Alerta[] }) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? alertas : alertas.slice(0, A_VISTA);
  return (
    <div className="impacto-grupo">
      <h3>{titulo}</h3>
      <ul className="impacto-lista">
        {visiveis.map((a) => (
          <li key={a.chave}><span className="impacto-alerta"><Icone forca={a.forca} /> {a.mensagem}</span></li>
        ))}
      </ul>
      {alertas.length > A_VISTA && (
        <button type="button" className="link" aria-expanded={todos} onClick={() => setTodos((v) => !v)}>
          {todos ? 'ver menos' : `ver todos (${alertas.length})`}
        </button>
      )}
    </div>
  );
}
