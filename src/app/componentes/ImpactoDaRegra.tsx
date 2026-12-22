import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { deISO, formatarDataCurta } from '../../dominio/datas';
import {
  REGRA_SO_VALE_PARA_O_NOVO, anosPorExtenso, gruposDoImpacto, type AlcanceDoRefazer, type Impacto, type RegistroAfetado,
} from '../../dominio/impacto';
import type { Alerta } from '../../dominio/motor/tipos';
import { plural } from '../../dominio/plural';

/** Linhas à vista antes do "ver todos": no celular, a lista inteira empurraria o resto para fora da tela. */
const A_VISTA = 3;

const ROTULO: Record<RegistroAfetado['situacao'], string> = {
  sugestao: 'pendente', confirmado: 'confirmado', manual: 'lançado à mão',
};

/** O impacto num ano e o que o Refazer desse ano tiraria do calendário. */
export interface BlocoDeImpacto { impacto: Impacto; alcance: AlcanceDoRefazer }

/**
 * "Impacto da mudança": depois de mudar uma regra, quais registros já gerados passam a ter alerta com ela, em cada
 * ano gerado que ela alcança (o da tela e os vizinhos). Cada ano tem as suas duas saídas: manter como está, ou
 * refazer as sugestões que ainda estão pendentes.
 */
export default function ImpactoDaRegra({ blocos, regra, ocupado, refazendo, erro, aoManter, aoRefazer }: {
  blocos: BlocoDeImpacto[];
  /** Descrição da regra que mudou. */
  regra: string;
  /** Alguma gravação em andamento: os botões ficam desligados. */
  ocupado: boolean;
  /** Ano cujo Refazer está em andamento. */
  refazendo: number | null;
  /** Erro do Refazer que não mexeu em nada, junto do ano dele. */
  erro?: { ano: number; texto: string } | null;
  aoManter(ano: number): void;
  aoRefazer(ano: number): void;
}) {
  const varios = blocos.length > 1;
  return (
    <div className="cartao impacto-regra" role="region" aria-labelledby="impacto-titulo" id="impacto-da-regra" tabIndex={-1}>
      <h2 id="impacto-titulo">Impacto da mudança</h2>
      <p>
        Regra salva: “{regra}”.
        {varios && ` Ela cria alertas em ${anosPorExtenso(blocos.map((b) => b.impacto.ano))}. Decida um ano de cada vez.`}
      </p>
      <p className="sutil">{REGRA_SO_VALE_PARA_O_NOVO} O que já está no calendário não muda sozinho.</p>
      {blocos.map((b) => (
        <Bloco key={b.impacto.ano} bloco={b} comAno={varios} ocupado={ocupado} refazendo={refazendo === b.impacto.ano}
          erro={erro?.ano === b.impacto.ano ? erro.texto : ''} aoManter={aoManter} aoRefazer={aoRefazer} />
      ))}
    </div>
  );
}

function Bloco({ bloco, comAno, ocupado, refazendo, erro, aoManter, aoRefazer }: {
  bloco: BlocoDeImpacto; comAno: boolean; ocupado: boolean; refazendo: boolean; erro: string;
  aoManter(ano: number): void; aoRefazer(ano: number): void;
}) {
  const { impacto, alcance } = bloco;
  const { ano } = impacto;
  const { pendentes, ficam, deOutroAno } = gruposDoImpacto(impacto);
  const total = impacto.ganham.length;
  const aRefazer = alcance.sugestoes.length;
  const outrosAnos = [...new Set(deOutroAno.map((r) => r.anoGerado).filter((a): a is number => a !== null))].sort();
  return (
    <section className="impacto-ano" aria-label={`Impacto em ${ano}`}>
      <h3>{ano}</h3>
      <p>
        {total > 0
          ? `${plural(total, 'registro')} de ${ano} ${total === 1 ? 'passa' : 'passam'} a ter alerta com ela.`
          : `Ela cria ${plural(impacto.novosSemRegistro.length, 'alerta')} em ${ano}.`}
      </p>
      {/* os botões vêm antes das listas: no celular, a decisão fica na primeira tela */}
      <div className="grupo-botoes">
        {aRefazer > 0 && (
          <button type="button" disabled={ocupado} onClick={() => aoRefazer(ano)}>
            {refazendo ? 'Refazendo…' : `Refazer as sugestões pendentes${comAno ? ` de ${ano}` : ''}`}
          </button>
        )}
        <button type="button" className="secundario" disabled={ocupado} onClick={() => aoManter(ano)}>
          {comAno ? `Manter ${ano} como está` : 'Manter como está'}
        </button>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {aRefazer > 0 && (
        <p className="sutil">
          O Refazer troca todas as sugestões pendentes do tipo afetado, do primeiro conflito até o fim do ano
          {' '}({alcance.porTipo.map((t) => `${t.tipoNome}: ${t.quantidade} a partir de ${formatarDataCurta(t.desde)}`).join('; ')}).
          Antes de aplicar, a tela mostra o resultado previsto.
        </p>
      )}
      <p className="sutil">Mantendo, os alertas continuam aparecendo em Alertas de {ano}.</p>
      {pendentes.length > 0 && (
        <Grupo titulo={`Sugestões pendentes (${pendentes.length})`} ano={ano} registros={pendentes} />
      )}
      {ficam.length > 0 && (
        <Grupo titulo={`Confirmados: ajuste à mão se quiser (${ficam.length})`} ano={ano} registros={ficam} comSituacao />
      )}
      {deOutroAno.length > 0 && (
        <Grupo titulo={`Sugestões pendentes de ${anosPorExtenso(outrosAnos) || 'outro ano'} (${deOutroAno.length})`} ano={ano} registros={deOutroAno}
          nota={`São sugestões de outro ano perto da virada. O Refazer de ${ano} não mexe nelas.`} />
      )}
      {impacto.novosSemRegistro.length > 0 && (
        <Avulsos titulo={`Outros alertas novos (${impacto.novosSemRegistro.length})`} alertas={impacto.novosSemRegistro} />
      )}
      {impacto.perdem.length > 0 && (
        <p className="sutil">{plural(impacto.perdem.length, 'registro')} {impacto.perdem.length === 1 ? 'deixa' : 'deixam'} de ter alerta.</p>
      )}
    </section>
  );
}

function Icone({ forca }: { forca: Alerta['forca'] }) {
  return forca === 'obrigatoria'
    ? <CircleAlert aria-label="Obrigatória" size={16} color="var(--erro)" />
    : <TriangleAlert aria-label="Preferência" size={16} color="var(--atencao)" />;
}

function Grupo({ titulo, ano, registros, comSituacao = false, nota }: {
  titulo: string; ano: number; registros: RegistroAfetado[]; comSituacao?: boolean; nota?: string;
}) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? registros : registros.slice(0, A_VISTA);
  // a data de um registro de outro ano (margem de dezembro ou janeiro) leva o ano, para não parecer deste
  const data = (r: RegistroAfetado) => (deISO(r.data).ano === ano ? formatarDataCurta(r.data) : `${formatarDataCurta(r.data)}/${deISO(r.data).ano}`);
  return (
    <div className="impacto-grupo">
      <h4>{titulo}</h4>
      {nota && <p className="sutil">{nota}</p>}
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
      <h4>{titulo}</h4>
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
