import { ChevronLeft, ChevronRight, ListFilter, Lock, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { disponivelEm, limiteVisivel, mesBloqueado } from '../../dominio/acesso';
import type { Registro } from '../../dominio/tipos';
import { DIAS_SEMANA_CURTOS, NOMES_MESES, deISO, diaDaSemana, formatarDataCurta, gradeDoMes, hojeBrasil } from '../../dominio/datas';
import { FILTRO_PADRAO, corDoRegistro, ehPendente, filtrar, registrosPorDia, type Filtro } from '../../dominio/visual';
import AvisoOffline from '../componentes/AvisoOffline';
import BuscaRegistros from '../componentes/BuscaRegistros';
import Filtros from '../componentes/Filtros';
import OfertaBiometria from '../componentes/OfertaBiometria';
import RegistroItem from '../componentes/RegistroItem';
import { useSessao } from '../sessao';
import { useDadosCalendario } from '../useDadosCalendario';
import { plural } from '../../dominio/plural';

const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];
const cor = (c: string) => ({ '--c': c }) as CSSProperties;

export default function Calendario() {
  const hoje = hojeBrasil();
  const { nivel, editor } = useSessao();
  const navegar = useNavigate();
  const [{ ano, mes }, setMes] = useState(() => deISO(hoje));
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_PADRAO);
  const [verFiltros, setVerFiltros] = useState(false);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const [verBusca, setVerBusca] = useState(false);
  const [rolarParaDia, setRolarParaDia] = useState(false);
  const painelDia = useRef<HTMLDivElement>(null);

  const grade = useMemo(() => gradeDoMes(ano, mes), [ano, mes]);
  const { tipos, registros, carregando, offlineDesde, erro, recarregar } = useDadosCalendario(grade[0][0], grade.at(-1)![6]);
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);
  const porDia = useMemo(() => registrosPorDia(filtrar(registros, filtro)), [registros, filtro]);
  const limite = nivel ? limiteVisivel(nivel, hoje) : null;
  const bloqueado = mesBloqueado(ano, mes, limite);
  const filtrando = filtro.tiposOcultos.size > 0 || filtro.origem !== 'todos';
  const ehMesAtual = deISO(hoje).ano === ano && deISO(hoje).mes === mes;

  const mudar = (delta: number) => {
    const t = ano * 12 + (mes - 1) + delta;
    setMes({ ano: Math.floor(t / 12), mes: (t % 12) + 1, dia: 1 });
    setDiaAberto(null);
  };
  const irParaHoje = () => { setMes(deISO(hoje)); setDiaAberto(hoje); };
  const doDia = diaAberto ? porDia.get(diaAberto) ?? [] : [];
  const escolherDaBusca = (r: Registro) => {
    setMes(deISO(r.data)); setDiaAberto(r.data); setVerBusca(false); setRolarParaDia(true);
  };
  useEffect(() => {
    if (!rolarParaDia || !painelDia.current) return;
    painelDia.current.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    setRolarParaDia(false);
  }, [rolarParaDia, diaAberto]);

  return (
    <section>
      <OfertaBiometria />
      <header className="cabecalho">
        <h1>{NOMES_MESES[mes - 1]} <span className="ano">{ano}</span></h1>
        <div className="acoes">
          <button type="button" className={`secundario pequeno icone${verBusca ? ' ativo' : ''}`} aria-label="Buscar"
            aria-expanded={verBusca} onClick={() => { setVerBusca((v) => !v); setVerFiltros(false); }}>
            <Search aria-hidden />
          </button>
          <button type="button" className={`secundario pequeno${filtrando ? ' ativo' : ''}`} aria-expanded={verFiltros}
            onClick={() => { setVerFiltros((v) => !v); setVerBusca(false); }}>
            <ListFilter aria-hidden /> Filtros{filtrando && ' •'}
          </button>
          <div className="mes-nav">
            <button type="button" className="fantasma pequeno icone" onClick={() => mudar(-1)} aria-label="Mês anterior"><ChevronLeft aria-hidden /></button>
            <button type="button" className="secundario pequeno hoje-btn" onClick={irParaHoje} disabled={ehMesAtual && diaAberto === hoje}>Hoje</button>
            <button type="button" className="fantasma pequeno icone" onClick={() => mudar(1)} aria-label="Próximo mês"><ChevronRight aria-hidden /></button>
          </div>
        </div>
      </header>
      <AvisoOffline desde={offlineDesde} />
      {erro && !carregando && (
        <p className="erro" role="alert">
          Não foi possível carregar os registros deste mês.{' '}
          <button type="button" className="link" onClick={recarregar}>Tentar de novo</button>
        </p>
      )}
      {/* no celular, busca e filtros abrem por cima da grade (tela cheia e folha inferior) em vez de empurrá-la */}
      {(verBusca || verFiltros) && <div className="folha-fundo" aria-hidden onClick={() => { setVerBusca(false); setVerFiltros(false); }} />}
      {verBusca && (
        <div className="folha cheia">
          <BuscaRegistros aoEscolher={escolherDaBusca} aoFechar={() => setVerBusca(false)} />
        </div>
      )}
      {verFiltros && (
        <div className="folha" role="dialog" aria-label="Filtros" onKeyDown={(e) => { if (e.key === 'Escape') setVerFiltros(false); }}>
          <div className="folha-topo">
            <strong>Filtros</strong>
            <button type="button" className="fantasma pequeno" onClick={() => setVerFiltros(false)}>Pronto</button>
          </div>
          <Filtros tipos={tipos} filtro={filtro} aoMudar={setFiltro} />
        </div>
      )}
      {bloqueado && nivel?.horizonte_meses != null ? (
        <div className="vazio">
          <Lock aria-hidden size={20} />
          <p>Este mês fica disponível a partir de {formatarDataCurta(disponivelEm(ano, mes, nivel.horizonte_meses))}.</p>
        </div>
      ) : (
        <>
          <div className="grade" role="group" aria-label={`${NOMES_MESES[mes - 1]} de ${ano}`} aria-busy={carregando}>
            {ORDEM_SEMANA.map((d) => <div key={d} className="semana" aria-hidden>{DIAS_SEMANA_CURTOS[d]}</div>)}
            {grade.flat().map((data) => {
              const regs = porDia.get(data) ?? [];
              const { dia, mes: m } = deISO(data);
              const ds = diaDaSemana(data);
              const classes = ['dia', m !== mes && 'fora', data === hoje && 'hoje', (ds === 0 || ds === 6) && 'fim-de-semana',
                data === diaAberto && 'aberto'].filter(Boolean).join(' ');
              return (
                <button type="button" key={data} className={classes} aria-pressed={data === diaAberto}
                  aria-label={`${formatarDataCurta(data)}${data === hoje ? ', hoje' : ''}${regs.length ? `, ${plural(regs.length, 'registro')}` : ''}`}
                  onClick={() => setDiaAberto(data === diaAberto ? null : data)}>
                  <span className="numero" aria-hidden>{dia}</span>
                  {regs.map((r) => {
                    const t = porTipo.get(r.tipo_id);
                    const info = t?.categoria === 'informacao';
                    return (
                      <span key={r.id} aria-hidden className={`chip${info ? ' info' : ''}${ehPendente(r) ? ' pendente' : ''}`}
                        style={cor(corDoRegistro(r, t))} title={r.titulo}>
                        {r.hora && `${r.hora.slice(0, 5).replace(':', 'h')} `}{r.titulo}
                      </span>
                    );
                  })}
                  <span className="pontos" aria-hidden>
                    {regs.slice(0, 4).map((r) => (
                      <span key={r.id} className={`ponto${ehPendente(r) ? ' pendente' : ''}`}
                        style={cor(corDoRegistro(r, porTipo.get(r.tipo_id)))} />
                    ))}
                    {regs.length > 4 && <span className="mais">+</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="nota-grade" aria-hidden>
            <span><i className="conf" /> Confirmado</span>
            <span><i className="pend" /> A confirmar</span>
          </div>
          {diaAberto && (
            <div className="dia-aberto" ref={painelDia}>
              <div className="cabecalho">
                <h2>{formatarDataCurta(diaAberto)}</h2>
                {editor && (
                  <button type="button" className="secundario pequeno" onClick={() => navegar(`/registrar/novo?data=${diaAberto}`)}>
                    <Plus aria-hidden /> Novo registro neste dia
                  </button>
                )}
              </div>
              {doDia.length === 0
                ? <p className="vazio">Nada marcado neste dia.</p>
                : (
                  <div className="lista-linhas">
                    {doDia.map((r) => (
                      <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} semData
                        aoClicar={editor && r.origem !== 'calculado' ? () => navegar(`/registrar/${r.id}`) : undefined} />
                    ))}
                  </div>
                )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
