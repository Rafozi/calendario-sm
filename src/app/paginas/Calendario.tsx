import { ChevronLeft, ChevronRight, ListFilter, Lock, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { disponivelEm, limiteVisivel, mesBloqueado } from '../../dominio/acesso';
import type { Registro } from '../../dominio/tipos';
import { DIAS_SEMANA_CURTOS, NOMES_MESES, deISO, diaDaSemana, formatarDataCurta, gradeDoMes, hojeBrasil } from '../../dominio/datas';
import { FILTRO_PADRAO, classificar, corDoRegistro, ehPendente, filtrar, type Filtro } from '../../dominio/visual';
import { idsParaGravar, ordenarDia, registrosPorDiaOrdenados } from '../../dominio/ordem';
import AvisoOffline from '../componentes/AvisoOffline';
import BuscaRegistros from '../componentes/BuscaRegistros';
import FolhaFiltros from '../componentes/FolhaFiltros';
import OfertaBiometria from '../componentes/OfertaBiometria';
import ListaOrdenavel from '../componentes/ListaOrdenavel';
import { useSessao } from '../sessao';
import { useDadosCalendario } from '../useDadosCalendario';
import { useOnline, useOrdemDoDia } from '../useOrdemDoDia';
import { plural } from '../../dominio/plural';
import { avisar } from '../componentes/Retorno';

const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];
const cor = (c: string) => ({ '--c': c }) as CSSProperties;
const doisDigitos = (n: number) => String(n).padStart(2, '0');
/** "sex, 01/01/2027": com o ano, porque o aviso fala de datas de outro ano. */
const dataComAno = (d: string) => `${formatarDataCurta(d)}/${deISO(d).ano}`;

/** Mês da URL (`?mes=2027-02`), se for um mês de verdade. */
function mesDaURL(v: string | null): { ano: number; mes: number } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(v ?? '');
  if (!m) return null;
  const ano = Number(m[1]);
  return ano >= 1900 && ano <= 2200 ? { ano, mes: Number(m[2]) } : null;
}
/** Dia da URL (`?dia=2027-02-13`), se for uma data de verdade. */
function diaDaURL(v: string | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v ? v : null;
}

/** O dia aparece na grade deste mês? (a grade inclui os dias vizinhos que completam as semanas) */
function diaNaGrade(dia: string, ano: number, mes: number): boolean {
  return gradeDoMes(ano, mes).some((semana) => semana.includes(dia));
}

export default function Calendario() {
  const hoje = hojeBrasil();
  const { nivel, editor } = useSessao();
  const navegar = useNavigate();
  // Mês e dia aberto ficam na URL (?mes=2027-02&dia=2027-02-13), não em estado da tela: o formulário é outra rota e
  // desmonta o Calendário; ao voltar dele (Salvar ou Cancelar) a tela reabre no mesmo mês e no mesmo dia, em vez de
  // no mês de hoje (auditoria 6, M3). Sem parâmetros é o mês de hoje, com o dia fechado.
  const [params, setParams] = useSearchParams();
  const mesParam = params.get('mes');
  const diaParam = diaDaURL(params.get('dia'));
  // O mês mostrado é o de `mes=`; sem ele, o do dia aberto (link com só `?dia=2027-02-10`); sem os dois, o de hoje.
  const { ano, mes } = useMemo(() => mesDaURL(mesParam) ?? deISO(diaParam ?? hoje), [mesParam, diaParam, hoje]);
  // O painel do dia só abre se o dia está na grade do mês mostrado: `?mes=2027-03&dia=2027-02-10` mostrava o painel
  // de fevereiro embaixo da grade de março (auditoria 7). Um dia vizinho que aparece na grade (30/01 em fevereiro) vale.
  const diaAberto = useMemo(() => (diaParam && diaNaGrade(diaParam, ano, mes) ? diaParam : null), [diaParam, ano, mes]);
  const mostrar = (m: { ano: number; mes: number }, dia: string | null) => {
    const p = new URLSearchParams();
    const atual = deISO(hoje);
    // sem `mes=` a tela segue o mês do dia aberto: um dia vizinho na grade (02/01 na grade de dezembro) precisa do mês escrito
    const diaDeOutroMes = dia !== null && (deISO(dia).ano !== m.ano || deISO(dia).mes !== m.mes);
    if (m.ano !== atual.ano || m.mes !== atual.mes || diaDeOutroMes) p.set('mes', `${m.ano}-${doisDigitos(m.mes)}`);
    if (dia) p.set('dia', dia);
    setParams(p, { replace: true });
  };
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_PADRAO);
  const [verFiltros, setVerFiltros] = useState(false);
  const [verBusca, setVerBusca] = useState(false);
  const [rolarParaDia, setRolarParaDia] = useState(false);
  const painelDia = useRef<HTMLDivElement>(null);

  const grade = useMemo(() => gradeDoMes(ano, mes), [ano, mes]);
  const { tipos, registros, carregando, offlineDesde, erro, recarregar } = useDadosCalendario(grade[0][0], grade.at(-1)![6]);
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);
  // a ordem escolhida para os dias com mais de um registro (src/dominio/ordem.ts): vale para a lista do dia, os chips e os pontos
  const { ordem, gravar: gravarOrdem } = useOrdemDoDia(grade[0][0], grade.at(-1)![6], registros);
  const online = useOnline();
  const porDia = useMemo(() => registrosPorDiaOrdenados(filtrar(registros, filtro), ordem), [registros, filtro, ordem]);
  const limite = nivel ? limiteVisivel(nivel, hoje) : null;
  const bloqueado = mesBloqueado(ano, mes, limite);
  const filtrando = filtro.tiposOcultos.size > 0 || filtro.origem !== 'todos';
  const ehMesAtual = deISO(hoje).ano === ano && deISO(hoje).mes === mes;

  const mudar = (delta: number) => {
    const t = ano * 12 + (mes - 1) + delta;
    mostrar({ ano: Math.floor(t / 12), mes: (t % 12) + 1 }, null);
  };
  const irParaHoje = () => mostrar(deISO(hoje), hoje);
  const doDia = diaAberto ? porDia.get(diaAberto) ?? [] : [];
  /** A pessoa arrumou a lista do dia: grava a ordem nova, mantendo no lugar o que os filtros escondem. */
  const mudarOrdem = (visiveis: string[]) => {
    if (!diaAberto) return;
    const todos = ordenarDia(registros.filter((r) => r.data === diaAberto), ordem.get(diaAberto)).map((r) => r.id);
    void gravarOrdem(diaAberto, idsParaGravar(todos, visiveis));
  };
  const escolherDaBusca = (r: Registro) => {
    // o resultado pode ser de um tipo ou de uma origem que os filtros escondem: o dia abriria com "Nada marcado".
    // Tira do filtro só o que esconde este registro, e avisa.
    const tipoOculto = filtro.tiposOcultos.has(r.tipo_id);
    const origemOculta = filtro.origem !== 'todos' && (filtro.origem === 'regional') !== (r.origem === 'regional');
    if (tipoOculto || origemOculta) {
      const tiposOcultos = new Set(filtro.tiposOcultos);
      tiposOcultos.delete(r.tipo_id);
      setFiltro({ tiposOcultos, origem: origemOculta ? 'todos' : filtro.origem });
      avisar('Filtro ajustado para mostrar o registro.');
    }
    mostrar(deISO(r.data), r.data); setVerBusca(false); setRolarParaDia(true);
  };
  // nível com horizonte (Parcial): o mês pode estar liberado só até um dia; os dias seguintes ainda não aparecem
  const alemDoLimite = (data: string) => limite !== null && data > limite;
  const parcial = !bloqueado && limite !== null && grade.flat().some((d) => deISO(d).mes === mes && d > limite);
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
      {verBusca && <div className="folha-fundo" aria-hidden onClick={() => setVerBusca(false)} />}
      {verBusca && (
        <div className="folha cheia">
          <BuscaRegistros aoEscolher={escolherDaBusca} aoFechar={() => setVerBusca(false)} />
        </div>
      )}
      {verFiltros && <FolhaFiltros tipos={tipos} filtro={filtro} aoMudar={setFiltro} aoFechar={() => setVerFiltros(false)} />}
      {bloqueado && nivel?.horizonte_meses != null ? (
        <div className="vazio">
          <Lock aria-hidden size={20} />
          <p>Este mês fica disponível a partir de {dataComAno(disponivelEm(ano, mes, nivel.horizonte_meses))}.</p>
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
                data === diaAberto && 'aberto', alemDoLimite(data) && 'indisponivel'].filter(Boolean).join(' ');
              return (
                <button type="button" key={data} className={classes} aria-pressed={data === diaAberto}
                  aria-label={`${formatarDataCurta(data)}${data === hoje ? ', hoje' : ''}${regs.length ? `, ${plural(regs.length, 'registro')}` : ''}${alemDoLimite(data) ? ', ainda não disponível' : ''}`}
                  onClick={() => mostrar({ ano, mes }, data === diaAberto ? null : data)}>
                  <span className="numero" aria-hidden>{dia}</span>
                  {regs.map((r) => {
                    const t = porTipo.get(r.tipo_id);
                    const info = t?.categoria === 'informacao';
                    return (
                      <span key={r.id} aria-hidden className={`chip${info ? ' info' : ''}${classificar(t, r.origem).endsWith('_sessao') ? ' sessao' : ''}${ehPendente(r) ? ' pendente' : ''}`}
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
          {/* só para quem vê pendentes (Edição): para os outros níveis tudo na grade é confirmado */}
          {nivel?.ve_nao_confirmados && (
            <div className="nota-grade" aria-hidden>
              <span><i className="conf" /> Confirmado</span>
              <span><i className="pend" /> A confirmar</span>
            </div>
          )}
          {parcial && limite && (
            <p className="sutil nota-limite"><Lock aria-hidden size={14} /> Os dias depois de {dataComAno(limite)} ainda não estão disponíveis.</p>
          )}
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
                ? <p className="vazio">{alemDoLimite(diaAberto) ? 'Este dia ainda não está disponível.' : 'Nada marcado neste dia.'}</p>
                : (
                  <ListaOrdenavel registros={doDia} porTipo={porTipo} podeOrdenar={editor}
                    semInternet={!online || offlineDesde !== null} aoMudar={mudarOrdem}
                    aoClicar={(r) => (editor && r.origem !== 'calculado' ? () => navegar(`/registrar/${r.id}`) : undefined)} />
                )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
