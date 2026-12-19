import { COR_REGIONAL, type Filtro } from '../../dominio/visual';
import type { TipoRegistro } from '../../dominio/tipos';

/** Painel de filtros: cada tipo é uma pílula com a sua cor (serve também de legenda). */
export default function Filtros({ tipos, filtro, aoMudar }: { tipos: TipoRegistro[]; filtro: Filtro; aoMudar(f: Filtro): void }) {
  const alternar = (id: string) => {
    const s = new Set(filtro.tiposOcultos);
    if (s.has(id)) s.delete(id); else s.add(id);
    aoMudar({ ...filtro, tiposOcultos: s });
  };
  const visiveis = tipos.filter((t) => t.codigo !== 'regional');
  return (
    <div className="cartao filtros-painel">
      <label className="origem">Mostrar
        <select value={filtro.origem} onChange={(e) => aoMudar({ ...filtro, origem: e.target.value as Filtro['origem'] })}>
          <option value="todos">Local e regional</option><option value="local">Só local</option><option value="regional">Só regional</option>
        </select>
        <span className="ponto" style={{ background: COR_REGIONAL }} aria-hidden /> <small>Regional</small>
      </label>
      <div className="tipos" role="group" aria-label="Tipos de registro">
        {visiveis.map((t) => {
          const oculto = filtro.tiposOcultos.has(t.id);
          return (
            <label key={t.id} className={oculto ? 'oculto' : ''}>
              <input type="checkbox" checked={!oculto} onChange={() => alternar(t.id)} />
              <span className="ponto" style={{ background: t.cor }} aria-hidden />
              {t.nome}
            </label>
          );
        })}
      </div>
    </div>
  );
}
