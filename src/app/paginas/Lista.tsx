import { ListFilter, Lock, Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { filtrarPorNome } from '../../dominio/busca';
import { limiteVisivel, tiposVisiveis } from '../../dominio/acesso';
import { deISO, formatarDataCurta, hojeBrasil, somarDias } from '../../dominio/datas';
import { anteriores, proximos } from '../../dominio/lista';
import { FILTRO_PADRAO, filtrar, type Filtro } from '../../dominio/visual';
import { aplicarOrdemNaLista } from '../../dominio/ordem';
import AvisoOffline from '../componentes/AvisoOffline';
import FolhaFiltros from '../componentes/FolhaFiltros';
import RegistroItem from '../componentes/RegistroItem';
import { useSessao } from '../sessao';
import { useDadosCalendario } from '../useDadosCalendario';
import { useOrdemDoDia } from '../useOrdemDoDia';

/** O que fica guardado na entrada do histórico, como texto, para comparar. */
const chaveDoEstado = (termo: string, verAnteriores: boolean): string => (termo || verAnteriores ? JSON.stringify([termo, verAnteriores]) : '');

export default function Lista() {
  const hoje = hojeBrasil();
  const { editor, nivel } = useSessao();
  // perfil com horizonte: a lista acaba no limite; a nota no fim diz que há mais depois
  const limite = nivel ? limiteVisivel(nivel, hoje) : null;
  const navegar = useNavigate();
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_PADRAO);
  // Busca e período ficam guardados na entrada do histórico desta tela: abrir um registro e voltar devolve a Lista
  // como estava (auditoria 6, B8); chegar pela aba começa do zero. Não vai para a URL: o que se digita não fica no endereço.
  const local = useLocation();
  const guardado = local.state as { termo?: unknown; verAnteriores?: unknown } | null;
  const [verAnteriores, setVerAnteriores] = useState(guardado?.verAnteriores === true);
  const { tipos, registros, carregando, offlineDesde, erro, recarregar } = useDadosCalendario(somarDias(hoje, -366), somarDias(hoje, 800));
  // dentro de cada dia, a mesma ordem do calendário (a que quem edita escolheu)
  const { ordem } = useOrdemDoDia(somarDias(hoje, -366), somarDias(hoje, 800), registros);
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);
  const [termo, setTermo] = useState(typeof guardado?.termo === 'string' ? guardado.termo : '');
  // Só regrava a entrada do histórico quando a busca ou o período MUDAM. Antes regravava também ao abrir a tela, e
  // esse "substituir" atrasado podia cair em cima de uma navegação feita logo em seguida: o endereço voltava para a
  // Lista (era a causa do teste de tela instável de versao.spec.ts, auditoria 8, M5).
  const guardadoAgora = useRef(chaveDoEstado(typeof guardado?.termo === 'string' ? guardado.termo : '', guardado?.verAnteriores === true));
  useEffect(() => {
    const chave = chaveDoEstado(termo, verAnteriores);
    if (chave === guardadoAgora.current) return;
    guardadoAgora.current = chave;
    navegar('.', { replace: true, state: termo || verAnteriores ? { termo, verAnteriores } : null });
  }, [termo, verAnteriores, navegar]);
  const campoBusca = useRef<HTMLInputElement>(null);
  /** Limpa a busca e deixa o cursor no campo, pronto para digitar de novo. */
  const limparBusca = () => { setTermo(''); campoBusca.current?.focus(); };
  const termoAdiado = useDeferredValue(termo);
  const visiveis = useMemo(() => filtrarPorNome(filtrar(registros, filtro), termoAdiado), [registros, filtro, termoAdiado]);
  const buscando = termo.trim() !== '';
  const grupos = (verAnteriores ? anteriores(visiveis, hoje) : proximos(visiveis, hoje))
    .map((g) => ({ ...g, itens: aplicarOrdemNaLista(g.itens, ordem) }));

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
        <input ref={campoBusca} type="search" value={termo} onChange={(e) => setTermo(e.target.value)}
          // Esc limpa o texto e o foco fica no campo (preventDefault: em alguns navegadores o Esc tira o foco do campo de busca)
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); limparBusca(); } }}
          placeholder="Buscar pelo nome" aria-label="Buscar registro pelo nome" enterKeyHint="search" autoComplete="off" />
        {buscando && (
          <button type="button" className="fantasma pequeno icone" onClick={limparBusca} aria-label="Limpar busca"><X aria-hidden /></button>
        )}
      </div>
      {/* no celular abre numa folha por cima da lista, como no Calendário */}
      {verFiltros && <FolhaFiltros tipos={tiposVisiveis(tipos, nivel)} filtro={filtro} aoMudar={setFiltro} aoFechar={() => setVerFiltros(false)} />}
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
      {limite && !verAnteriores && !carregando && !erro && !offlineDesde && (
        <p className="sutil nota-limite">
          <Lock aria-hidden size={14} /> As datas depois de {formatarDataCurta(limite)}/{deISO(limite).ano} ainda não estão disponíveis para o seu perfil.
        </p>
      )}
    </section>
  );
}
