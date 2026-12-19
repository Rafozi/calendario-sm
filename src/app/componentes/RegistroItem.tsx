import { formatarDataCurta } from '../../dominio/datas';
import { rotuloDistancia } from '../../dominio/lista';
import { corDoRegistro, ehPendente } from '../../dominio/visual';
import type { DataISO, Registro, TipoRegistro } from '../../dominio/tipos';

export default function RegistroItem({ registro: r, tipo, hoje, mostrarData, aoClicar }: {
  registro: Registro; tipo?: TipoRegistro; hoje?: DataISO; mostrarData?: boolean; aoClicar?(): void;
}) {
  const cor = corDoRegistro(r, tipo);
  const info = tipo?.categoria === 'informacao';
  return (
    <div className={`item ${ehPendente(r) ? 'pendente' : ''}`} onClick={aoClicar}
      style={{ borderLeft: `4px ${info ? 'dotted' : 'solid'} ${cor}`, padding: '.5rem .7rem', background: '#fff',
        borderRadius: 6, marginBottom: 6, cursor: aoClicar ? 'pointer' : 'default', color: info ? '#6b7280' : undefined }}>
      {mostrarData && (
        <small>{formatarDataCurta(r.data)}{hoje && ` · ${rotuloDistancia(hoje, r.data)}`}</small>
      )}
      <div>
        {r.hora && <strong>{r.hora.replace(':', 'h')} · </strong>}
        {r.titulo}
        {ehPendente(r) && <span className="selo">a confirmar</span>}
      </div>
      <small style={{ color: cor }}>{r.origem === 'regional' ? 'Regional' : tipo?.nome}</small>
      {r.descricao && <p style={{ margin: '.25rem 0 0', fontSize: '.85rem' }}>{r.descricao}</p>}
    </div>
  );
}
