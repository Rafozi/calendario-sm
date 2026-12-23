import { useEffect, useId, useRef, useState } from 'react';
import type { ResultadoDoDia } from '../../dominio/motor/moverDia';
import type { DataISO, Registro } from '../../dominio/tipos';

/** O que a mudança causa: os alertas novos (obrigatórios primeiro) e os que ela resolve. */
export function PreviaDaMudanca({ resultado }: { resultado: ResultadoDoDia | undefined }) {
  if (!resultado || resultado.estado === 'origem') return null;
  if (resultado.estado === 'bloqueado') return <p className="previa-mover bloqueado">{resultado.motivo}</p>;
  const obrig = resultado.novos.filter((a) => a.forca === 'obrigatoria');
  const pref = resultado.novos.filter((a) => a.forca !== 'obrigatoria');
  return (
    <div className="previa-mover">
      {resultado.avisos.map((a) => <p key={a} className="nota">{a}</p>)}
      {resultado.novos.length === 0 && <p>Não cria alerta novo.</p>}
      {obrig.length > 0 && (
        <>
          <p className="titulo-previa obrigatorio">{obrig.length === 1 ? 'Cria 1 alerta obrigatório:' : `Cria ${obrig.length} alertas obrigatórios:`}</p>
          <ul>{obrig.map((a, i) => <li key={i}>{a.mensagem}</li>)}</ul>
        </>
      )}
      {pref.length > 0 && (
        <>
          <p className="titulo-previa">{pref.length === 1 ? 'Cria 1 alerta de preferência:' : `Cria ${pref.length} alertas de preferência:`}</p>
          <ul>{pref.map((a, i) => <li key={i}>{a.mensagem}</li>)}</ul>
        </>
      )}
      {resultado.resolvidos.length > 0 && (
        <>
          <p className="titulo-previa resolve">{resultado.resolvidos.length === 1 ? 'Resolve 1 alerta:' : `Resolve ${resultado.resolvidos.length} alertas:`}</p>
          <ul>{resultado.resolvidos.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </>
      )}
    </div>
  );
}

/**
 * "Mudar de dia" sem arrastar (teclado, leitor de tela): escolhe a data num campo, vê a mesma prévia dos alertas e
 * confirma. Só dentro do mesmo ano.
 */
export function SeletorDeDia({ registro, nome, ano, previa, aoEscolher, aoFechar }: {
  registro: Registro; nome: string; ano: number;
  previa(data: DataISO): ResultadoDoDia;
  aoEscolher(data: DataISO, resultado: ResultadoDoDia): void;
  aoFechar(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [data, setData] = useState(registro.data);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal?.();
    campo.current?.focus();
    return () => { if (d.open) d.close?.(); };
  }, []);
  const valida = /^\d{4}-\d{2}-\d{2}$/.test(data) && data.startsWith(`${ano}-`);
  const resultado = valida ? previa(data) : undefined;
  const pode = !!resultado && resultado.estado !== 'origem' && resultado.estado !== 'bloqueado';
  return (
    <dialog ref={ref} className="confirmacao seletor-dia" aria-labelledby={`${id}-t`}
      onCancel={(e) => { e.preventDefault(); aoFechar(); }}
      onClick={(e) => { if (e.target === ref.current) aoFechar(); }}>
      <h2 id={`${id}-t`}>Mudar {nome} de dia</h2>
      <div className="texto">
        <label htmlFor={`${id}-d`}>Nova data</label>
        <input ref={campo} id={`${id}-d`} type="date" value={data} min={`${ano}-01-01`} max={`${ano}-12-31`}
          onChange={(e) => setData(e.target.value)} />
        {!valida && <p className="previa-mover bloqueado">Escolha um dia de {ano}.</p>}
        {resultado?.estado === 'origem' && <p className="sutil">É o dia em que o registro já está.</p>}
        <div aria-live="polite"><PreviaDaMudanca resultado={resultado} /></div>
      </div>
      <div className="botoes">
        <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
        <button type="button" disabled={!pode} onClick={() => pode && aoEscolher(data, resultado!)}>
          {resultado?.estado === 'obrigatorio' ? 'Mover mesmo assim' : 'Mover'}
        </button>
      </div>
    </dialog>
  );
}
