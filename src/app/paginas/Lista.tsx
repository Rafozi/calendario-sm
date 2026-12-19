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

  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>{verAnteriores ? 'Anteriores' : 'Próximos'}</h1>
      <AvisoOffline desde={offlineDesde} />
      <Filtros tipos={tipos} filtro={filtro} aoMudar={setFiltro} />
      <button className="secundario" onClick={() => setVerAnteriores(!verAnteriores)}>
        {verAnteriores ? 'Ver próximos' : 'Ver anteriores'}
      </button>
      {grupos.length === 0 && <p>Nenhum registro.</p>}
      {grupos.map((g) => (
        <div key={g.chave}>
          <h2 style={{ fontSize: '1rem', marginTop: '1.2rem' }}>{g.titulo}</h2>
          {g.itens.map((r) => (
            <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} hoje={hoje} mostrarData
              aoClicar={editor ? () => navegar(`/registrar/${r.id}`) : undefined} />
          ))}
        </div>
      ))}
    </section>
  );
}
