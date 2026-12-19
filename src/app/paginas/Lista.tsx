import { ListFilter } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hojeBrasil, somarDias } from '../../dominio/datas';
import { anteriores, proximos } from '../../dominio/lista';
import { FILTRO_PADRAO, filtrar, type Filtro } from '../../dominio/visual';
import AvisoOffline from '../componentes/AvisoOffline';
import Filtros from '../componentes/Filtros';
import RegistroItem from '../componentes/RegistroItem';
import { useSessao } from '../sessao';
import { useDadosCalendario } from '../useDadosCalendario';

export default function Lista() {
  const hoje = hojeBrasil();
  const { editor } = useSessao();
  const navegar = useNavigate();
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_PADRAO);
  const [verAnteriores, setVerAnteriores] = useState(false);
  const { tipos, registros, offlineDesde } = useDadosCalendario(somarDias(hoje, -366), somarDias(hoje, 800));
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);
  const visiveis = useMemo(() => filtrar(registros, filtro), [registros, filtro]);
  const grupos = verAnteriores ? anteriores(visiveis, hoje) : proximos(visiveis, hoje);

  const filtrando = filtro.tiposOcultos.size > 0 || filtro.origem !== 'todos';
  const [verFiltros, setVerFiltros] = useState(false);

  return (
    <section>
      <header className="cabecalho">
        <h1>{verAnteriores ? 'Anteriores' : 'Próximos'}</h1>
        <div className="acoes">
          <button type="button" className={`secundario pequeno${filtrando ? ' ativo' : ''}`} aria-expanded={verFiltros}
            onClick={() => setVerFiltros((v) => !v)}>
            <ListFilter aria-hidden /> Filtros{filtrando && ' •'}
          </button>
          <div className="alternador" role="group" aria-label="Período">
            <button type="button" aria-pressed={!verAnteriores} onClick={() => setVerAnteriores(false)}>Próximos</button>
            <button type="button" aria-pressed={verAnteriores} onClick={() => setVerAnteriores(true)}>Anteriores</button>
          </div>
        </div>
      </header>
      <AvisoOffline desde={offlineDesde} />
      {verFiltros && <Filtros tipos={tipos} filtro={filtro} aoMudar={setFiltro} />}
      {grupos.length === 0 && <p className="vazio">Nenhum registro {verAnteriores ? 'anterior' : 'daqui para frente'}.</p>}
      {grupos.map((g) => (
        <section key={g.chave} className="grupo-mes">
          <div className="cabecalho-grupo"><h2>{g.titulo}</h2></div>
          <div className="lista-linhas">
            {g.itens.map((r) => (
              <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} hoje={hoje}
                aoClicar={editor ? () => navegar(`/registrar/${r.id}`) : undefined} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
