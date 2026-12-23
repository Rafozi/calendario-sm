import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatarDataCurta } from '../../dominio/datas';
import { janelaDaBusca, sugerirDias, type SugestaoDeDia } from '../../dominio/motor/sugerirDia';
import type { Alerta, ContextoAno } from '../../dominio/motor/tipos';
import { NOVO_ID } from '../../dominio/motor/validar';
import type { Registro } from '../../dominio/tipos';

/** O que a tela passa para os alertas oferecerem "Sugerir outro dia". */
export interface ConfigSugerir {
  /** O contexto com que os alertas foram calculados (o ano e os registros que a tela mostra). */
  ctx: ContextoAno;
  /** A pessoa escolheu um dia. Premissas: confirma e grava; formulário: só preenche a data. */
  aoEscolher(s: SugestaoDeDia): void | Promise<void>;
  /** Sem internet: o botão fica desabilitado, com a dica. */
  offline?: boolean;
  /** Gravando uma mudança: as opções ficam desabilitadas. */
  ocupado?: boolean;
  /** Só oferece mudar este registro (o formulário: o registro aberto). */
  somente?: string;
  /** Descartados do ano: o mesmo tipo nunca volta para esses dias. */
  descartadas?: readonly Pick<Registro, 'tipo_id' | 'data'>[];
  /** Começo do texto do botão de cada opção: "Mover para" (padrão) ou "Usar". */
  verbo?: string;
  /** Mostra o link "Escolher outra data" para o formulário do registro. Padrão: sim. */
  outraData?: boolean;
}

export const DICA_OFFLINE = 'Precisa de internet para mudar a data.';

/** As até 3 opções de dia, logo abaixo do alerta. Calcula uma vez, quando abre. */
export function OpcoesDeDia({ alerta, config }: { alerta: Alerta; config: ConfigSugerir }) {
  const { ctx, somente, descartadas, verbo = 'Mover para', outraData = true, ocupado, offline } = config;
  const opcoes = useMemo(() => sugerirDias(ctx, alerta, { somente, descartadas }), [ctx, alerta, somente, descartadas]);
  const porId = useMemo(() => new Map(ctx.registros.map((r) => [r.id, r])), [ctx.registros]);
  // o alvo do link "Escolher outra data" e o intervalo do "não achei"
  const primeiroAlvo = opcoes[0]?.registroId
    ?? [...(alerta.acao ? [alerta.acao.registroId] : []), ...alerta.registrosIds]
      .find((id) => (!somente || id === somente) && porId.has(id));
  const alvo = primeiroAlvo ? porId.get(primeiroAlvo) : undefined;
  const varios = new Set(opcoes.map((o) => o.registroId)).size > 1;
  const link = outraData && alvo && alvo.id !== NOVO_ID
    ? <Link className="abrir" to={`/registrar/${alvo.id}`}>Escolher outra data</Link> : null;

  if (opcoes.length === 0) {
    const janela = alvo ? janelaDaBusca(ctx, alvo.data) : null;
    return (
      <div className="opcoes-dia" role="group" aria-label="Outros dias">
        <p className="sem-opcao">
          {janela
            ? `Não achei outro dia, entre ${formatarDataCurta(janela.de)} e ${formatarDataCurta(janela.ate)}, que resolva sem criar alerta obrigatório.`
            : 'Não achei outro dia que resolva sem criar alerta obrigatório.'}
        </p>
        {link}
      </div>
    );
  }
  return (
    <div className="opcoes-dia" role="group" aria-label="Outros dias">
      <ul>
        {opcoes.map((o) => {
          const dia = formatarDataCurta(o.data);
          const quem = varios ? `${porId.get(o.registroId)?.titulo ?? 'Registro'} de ${formatarDataCurta(o.deData)} para ${dia}` : dia;
          const efeito = o.preferenciasNovas.length === 0 ? 'resolve; sem alerta novo'
            : o.preferenciasNovas.length === 1 ? `resolve; fica 1 preferência: ${o.preferenciasNovas[0]}`
              : `resolve; ficam ${o.preferenciasNovas.length} preferências: ${o.preferenciasNovas.join(' · ')}`;
          return (
            <li key={`${o.registroId}:${o.data}`}>
              <span>{quem} — {efeito}</span>
              <button type="button" className="secundario pequeno" disabled={ocupado || offline}
                title={offline ? DICA_OFFLINE : undefined} onClick={() => config.aoEscolher(o)}>
                {verbo} {dia}
              </button>
            </li>
          );
        })}
      </ul>
      {link}
    </div>
  );
}
