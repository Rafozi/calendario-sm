import type { Comparacao } from '../../dominio/motor/validar';
import ListaAlertas, { type PedidoSuspender, type ResumoRegistro } from './ListaAlertas';
import type { ConfigSugerir } from './SugerirDia';

export default function PainelAlertas({ comparacao, carregando, erro, aoSuspender, registros, atual, salvarAntes, sugerir }: {
  comparacao: Comparacao | null; carregando: boolean; erro: string; aoSuspender?(pedido: PedidoSuspender): void;
  registros?: ReadonlyMap<string, ResumoRegistro>; atual?: string; salvarAntes?: string;
  /** "Sugerir outro dia" nos alertas novos e nos que continuam (o formulário: preenche a data). */
  sugerir?: ConfigSugerir;
}) {
  if (!comparacao && !carregando && !erro) return null;
  const vazio = comparacao && !comparacao.novos.length && !comparacao.resolvidos.length && !comparacao.continuam.length;
  const lista = { registros, atual };
  return (
    <section className="painel-alertas" aria-live="polite">
      <h2>Alertas das premissas</h2>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {carregando && <p>Verificando premissas…</p>}
      {!carregando && vazio && <p>Nenhum alerta novo.</p>}
      {!carregando && comparacao && comparacao.novos.length > 0 && (<><h3>Novos</h3><ListaAlertas alertas={comparacao.novos} aoSuspender={aoSuspender} salvarAntes={salvarAntes} sugerir={sugerir} {...lista} /></>)}
      {!carregando && comparacao && comparacao.resolvidos.length > 0 && (<><h3>Resolvidos com esta mudança</h3><ListaAlertas alertas={comparacao.resolvidos} riscado {...lista} /></>)}
      {!carregando && comparacao && comparacao.continuam.length > 0 && (<><h3>Ainda valem para este registro</h3><ListaAlertas alertas={comparacao.continuam} aoSuspender={aoSuspender} salvarAntes={salvarAntes} sugerir={sugerir} {...lista} /></>)}
    </section>
  );
}
