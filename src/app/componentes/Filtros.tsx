import { useEffect, useRef } from 'react';
import { agruparTipos, marcarTipos, type Filtro } from '../../dominio/visual';
import type { TipoRegistro } from '../../dominio/tipos';

/**
 * Painel de filtros. Os tipos vêm arrumados por família (Núcleo, Região, Outros) e, dentro dela, por tom (Sessões,
 * Eventos, Informações): o título de cada tom tem o ponto da cor, e assim os grupos já servem de legenda. Cada família
 * tem uma caixa que marca ou desmarca todos os seus tipos (fica "pela metade" quando só parte está marcada), e no topo
 * há "Marcar todos" e "Desmarcar todos".
 *
 * `embutido`: o mesmo painel dentro de outro cartão e só com os tipos, sem a escolha "Local e regional" (é assim que
 * Mais › Perfis de acesso marca o que cada perfil vê).
 */
export default function Filtros({ tipos, filtro, aoMudar, embutido = false, avisoVazio = 'Nenhum tipo marcado: o calendário fica vazio.' }: {
  tipos: TipoRegistro[]; filtro: Filtro; aoMudar(f: Filtro): void; embutido?: boolean; avisoVazio?: string;
}) {
  const familias = agruparTipos(tipos);
  const todos = tipos.map((t) => t.id);
  const marcados = todos.filter((id) => !filtro.tiposOcultos.has(id)).length;
  const pilula = (t: TipoRegistro, cor: string) => {
    const oculto = filtro.tiposOcultos.has(t.id);
    return (
      <label key={t.id} className={oculto ? 'oculto' : ''}>
        <input type="checkbox" checked={!oculto} onChange={() => aoMudar(marcarTipos(filtro, [t.id], oculto))} />
        <span className="ponto" style={{ background: cor }} aria-hidden />
        {t.nome}
      </label>
    );
  };
  return (
    <div className={embutido ? 'filtros-painel embutido' : 'cartao filtros-painel'}>
      <div className="topo">
        {!embutido && (
          <label className="origem">Mostrar
            <select value={filtro.origem} onChange={(e) => aoMudar({ ...filtro, origem: e.target.value as Filtro['origem'] })}>
              <option value="todos">Local e regional</option><option value="local">Só local</option><option value="regional">Só regional</option>
            </select>
          </label>
        )}
        <div className="marcar-todos">
          <button type="button" className="fantasma pequeno" disabled={marcados === todos.length}
            onClick={() => aoMudar(marcarTipos(filtro, todos, true))}>Marcar todos</button>
          <button type="button" className="fantasma pequeno" disabled={marcados === 0}
            onClick={() => aoMudar(marcarTipos(filtro, todos, false))}>Desmarcar todos</button>
        </div>
      </div>
      {todos.length > 0 && marcados === 0 && (
        <p className="sutil nenhum-tipo" role="status">{avisoVazio}</p>
      )}
      {familias.map((f) => {
        const ids = f.grupos.flatMap((g) => g.tipos.map((t) => t.id));
        const n = ids.filter((id) => !filtro.tiposOcultos.has(id)).length;
        return (
          <fieldset key={f.chave} className={`familia ${f.chave}`}>
            <legend>
              <CaixaFamilia nome={f.nome} marcados={n} total={ids.length}
                aoMudar={(marcar) => aoMudar(marcarTipos(filtro, ids, marcar))} />
            </legend>
            {f.titulos ? f.grupos.map((g) => (
              <div key={g.chave} className="tom">
                <span className="tom-titulo"><span className="ponto" style={{ background: g.cor }} aria-hidden />{g.grupo}</span>
                <div className="tipos" role="group" aria-label={`${f.nome}: ${g.grupo}`}>{g.tipos.map((t) => pilula(t, g.cor))}</div>
              </div>
            )) : (
              // "Outros" (lua e feriado): um tipo por tom, então sem títulos e tudo numa linha só
              <div className="tipos" role="group" aria-label={f.nome}>{f.grupos.flatMap((g) => g.tipos.map((t) => pilula(t, g.cor)))}</div>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}

/** Caixa da família: marcada se todos os tipos estão marcados, "pela metade" se só alguns. */
function CaixaFamilia({ nome, marcados, total, aoMudar }: { nome: string; marcados: number; total: number; aoMudar(marcar: boolean): void }) {
  const caixa = useRef<HTMLInputElement>(null);
  const parcial = marcados > 0 && marcados < total;
  useEffect(() => { if (caixa.current) caixa.current.indeterminate = parcial; }, [parcial]);
  return (
    <label className="familia-caixa">
      <input ref={caixa} type="checkbox" checked={marcados === total} aria-checked={parcial ? 'mixed' : undefined}
        onChange={() => aoMudar(marcados < total)} />
      {nome}
      <small>{marcados === total ? 'todos' : marcados === 0 ? 'nenhum' : `${marcados} de ${total}`}</small>
    </label>
  );
}
