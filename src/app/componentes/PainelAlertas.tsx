import type { Comparacao } from '../../dominio/motor/validar';
import ListaAlertas from './ListaAlertas';

export default function PainelAlertas({ comparacao, carregando, erro, aoSuspender }:
  { comparacao: Comparacao | null; carregando: boolean; erro: string; aoSuspender?(registroId: string): void }) {
  if (!comparacao && !carregando && !erro) return null;
  const vazio = comparacao && !comparacao.novos.length && !comparacao.resolvidos.length && !comparacao.continuam.length;
  return (
    <section className="painel-alertas" aria-live="polite">
      <h2>Alertas das premissas</h2>
      {erro && <p className="erro">{erro}</p>}
      {carregando && <p>Verificando premissas…</p>}
      {!carregando && vazio && <p>Nenhum alerta novo.</p>}
      {!carregando && comparacao && comparacao.novos.length > 0 && (<><h3>Novos</h3><ListaAlertas alertas={comparacao.novos} aoSuspender={aoSuspender} /></>)}
      {!carregando && comparacao && comparacao.resolvidos.length > 0 && (<><h3>Resolvidos com esta mudança</h3><ListaAlertas alertas={comparacao.resolvidos} riscado /></>)}
      {!carregando && comparacao && comparacao.continuam.length > 0 && (<><h3>Ainda valem para este registro</h3><ListaAlertas alertas={comparacao.continuam} aoSuspender={aoSuspender} /></>)}
    </section>
  );
}
