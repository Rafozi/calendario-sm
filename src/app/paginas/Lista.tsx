import { ListFilter, Search, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { filtrarPorNome } from '../../dominio/busca';
import { hojeBrasil, somarDias } from '../../dominio/datas';
import { anteriores, proximos } from '../../dominio/lista';
import { FILTRO_PADRAO, filtrar, type Filtro } from '../../dominio/visual';
import AvisoOffline from '../componentes/AvisoOffline';
import FolhaFiltros from '../componentes/FolhaFiltros';
import RegistroItem from '../componentes/RegistroItem';
import { useSessao } from '../sessao';
import { useDadosCalendario } from '../useDadosCalendario';

export default function Lista() {
  const hoje = hojeBrasil();
  const { editor } = useSessao();
  const navegar = useNavigate();
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_PADRAO);
  const [verAnteriores, setVerAnteriores] = useState(false);
  const { tipos, registros, carregando, offlineDesde, erro, recarregar } = useDadosCalendario(somarDias(hoje, -366), somarDias(hoje, 800));
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);
  const [termo, setTermo] = useState('');
  const termoAdiado = useDeferredValue(termo);
  const visiveis = useMemo(() => filtrarPorNome(filtrar(registros, filtro), termoAdiado), [registros, filtro, termoAdiado]);
  const buscando = termo.trim() !== '';
  const grupos = verAnteriores ? anteriores(visiveis, hoje) : proximos(visiveis, hoje);

  const filtrando = filtro.tiposOcultos.size > 0 || filtro.origem !== 'todos';
  const [verFiltros, setVerFiltros] = useState(false);

  return (
    <section>
      <header className="cabecalho">
        <h1>Lista</h1>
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
      <div className="busca-lista" role="search">
        <Search aria-hidden />
        <input type="search" value={termo} onChange={(e) => setTermo(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setTermo(''); }}
          placeholder="Buscar pelo nome" aria-label="Buscar registro pelo nome" enterKeyHint="search" autoComplete="off" />
        {buscando && (
          <button type="button" className="fantasma pequeno icone" onClick={() => setTermo('')} aria-label="Limpar busca"><X aria-hidden /></button>
        )}
      </div>
      {/* no celular abre numa folha por cima da lista, como no Calendário */}
      {verFiltros && <FolhaFiltros tipos={tipos} filtro={filtro} aoMudar={setFiltro} aoFechar={() => setVerFiltros(false)} />}
      {registros.length === 0 && carregando && <p className="carregando" role="status">Carregando…</p>}
      {registros.length === 0 && !carregando && (offlineDesde || erro) && (
        <p className="vazio">
          {offlineDesde ? 'Não foi possível carregar os registros. Confira a internet.' : 'Não foi possível carregar os registros.'}{' '}
          <button type="button" className="link" onClick={recarregar}>Tentar de novo</button>
        </p>
      )}
      {grupos.length === 0 && !(registros.length === 0 && (carregando || offlineDesde || erro)) && (
        <p className="vazio">
          {buscando
            ? <>Nada encontrado para “{termo.trim()}” {verAnteriores ? 'nos anteriores' : 'nos próximos'}.{' '}
              <button type="button" className="link" onClick={() => setVerAnteriores((v) => !v)}>
                Procurar {verAnteriores ? 'nos próximos' : 'nos anteriores'}
              </button></>
            : <>Nenhum registro {verAnteriores ? 'anterior' : 'daqui para frente'}.</>}
        </p>
      )}
      {grupos.map((g) => (
        <section key={g.chave} className="grupo-mes">
          <div className="cabecalho-grupo"><h2>{g.titulo}</h2></div>
          <div className="lista-linhas">
            {g.itens.map((r) => (
              <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} hoje={hoje}
                aoClicar={editor && r.origem !== 'calculado' ? () => navegar(`/registrar/${r.id}`) : undefined} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
