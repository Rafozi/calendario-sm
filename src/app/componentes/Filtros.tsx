import type { Filtro } from '../../dominio/visual';
import type { TipoRegistro } from '../../dominio/tipos';

export default function Filtros({ tipos, filtro, aoMudar }: { tipos: TipoRegistro[]; filtro: Filtro; aoMudar(f: Filtro): void }) {
  const alternar = (id: string) => {
    const s = new Set(filtro.tiposOcultos);
    if (s.has(id)) s.delete(id); else s.add(id);
    aoMudar({ ...filtro, tiposOcultos: s });
  };
  return (
    <details className="filtros">
      <summary>Filtros</summary>
      <label>Origem
        <select value={filtro.origem} onChange={(e) => aoMudar({ ...filtro, origem: e.target.value as Filtro['origem'] })}>
          <option value="todos">Local e regional</option><option value="local">Só local</option><option value="regional">Só regional</option>
        </select>
      </label>
      {tipos.map((t) => (
        <label key={t.id} style={{ display: 'flex', gap: '.4rem' }}>
          <input type="checkbox" checked={!filtro.tiposOcultos.has(t.id)} onChange={() => alternar(t.id)} />
          <span className="ponto" style={{ background: t.cor }} /> {t.nome}
        </label>
      ))}
    </details>
  );
}
