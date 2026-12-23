import { FILTRO_PADRAO, LEGENDA, PALETA, corDoTipo, type Filtro } from '../../dominio/visual';
import type { TipoRegistro } from '../../dominio/tipos';

/**
 * Painel de filtros. A legenda explica as cores (a cor diz se é do núcleo ou da região; o tom, se é sessão, evento ou
 * informação) e cada tipo é uma pílula com a cor calculada.
 */
export default function Filtros({ tipos, filtro, aoMudar }: { tipos: TipoRegistro[]; filtro: Filtro; aoMudar(f: Filtro): void }) {
  const alternar = (id: string) => {
    const s = new Set(filtro.tiposOcultos);
    if (s.has(id)) s.delete(id); else s.add(id);
    aoMudar({ ...filtro, tiposOcultos: s });
  };
  const filtrando = filtro.tiposOcultos.size > 0 || filtro.origem !== 'todos';
  const visiveis = tipos.filter((t) => t.codigo !== 'regional');
  return (
    <div className="cartao filtros-painel">
      <div className="topo">
        <label className="origem">Mostrar
          <select value={filtro.origem} onChange={(e) => aoMudar({ ...filtro, origem: e.target.value as Filtro['origem'] })}>
            <option value="todos">Local e regional</option><option value="local">Só local</option><option value="regional">Só regional</option>
          </select>
        </label>
        {filtrando && (
          <button type="button" className="fantasma pequeno" onClick={() => aoMudar(FILTRO_PADRAO)}>Mostrar tudo</button>
        )}
      </div>
      <dl className="legenda-cores" aria-label="O que as cores querem dizer">
        {LEGENDA.map((f) => (
          <div key={f.nome}>
            <dt>{f.nome}</dt>
            {f.itens.map((i) => (
              <dd key={i.chave}><span className="ponto" style={{ background: PALETA[i.chave] }} aria-hidden />{i.nome}</dd>
            ))}
          </div>
        ))}
      </dl>
      <div className="tipos" role="group" aria-label="Tipos de registro">
        {visiveis.map((t) => {
          const oculto = filtro.tiposOcultos.has(t.id);
          return (
            <label key={t.id} className={oculto ? 'oculto' : ''}>
              <input type="checkbox" checked={!oculto} onChange={() => alternar(t.id)} />
              <span className="ponto" style={{ background: corDoTipo(t) }} aria-hidden />
              {t.nome}
            </label>
          );
        })}
      </div>
    </div>
  );
}
