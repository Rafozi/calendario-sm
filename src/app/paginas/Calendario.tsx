import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { disponivelEm, limiteVisivel, mesBloqueado } from '../../dominio/acesso';
import { DIAS_SEMANA_CURTOS, NOMES_MESES, deISO, formatarDataCurta, gradeDoMes, hojeBrasil } from '../../dominio/datas';
import { FILTRO_PADRAO, corDoRegistro, ehPendente, filtrar, registrosPorDia, type Filtro } from '../../dominio/visual';
import AvisoOffline from '../componentes/AvisoOffline';
import Filtros from '../componentes/Filtros';
import Legenda from '../componentes/Legenda';
import OfertaBiometria from '../componentes/OfertaBiometria';
import RegistroItem from '../componentes/RegistroItem';
import { useSessao } from '../sessao';
import { useDadosCalendario } from '../useDadosCalendario';

const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];

export default function Calendario() {
  const hoje = hojeBrasil();
  const { nivel, editor } = useSessao();
  const navegar = useNavigate();
  const [{ ano, mes }, setMes] = useState(() => deISO(hoje));
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_PADRAO);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);

  const grade = useMemo(() => gradeDoMes(ano, mes), [ano, mes]);
  const { tipos, registros, offlineDesde } = useDadosCalendario(grade[0][0], grade.at(-1)![6]);
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);
  const porDia = useMemo(() => registrosPorDia(filtrar(registros, filtro)), [registros, filtro]);
  const limite = nivel ? limiteVisivel(nivel, hoje) : null;
  const bloqueado = mesBloqueado(ano, mes, limite);

  const mudar = (delta: number) => {
    const t = ano * 12 + (mes - 1) + delta;
    setMes({ ano: Math.floor(t / 12), mes: (t % 12) + 1, dia: 1 });
    setDiaAberto(null);
  };

  return (
    <section>
      <OfertaBiometria />
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="secundario" onClick={() => mudar(-1)} aria-label="Mês anterior">‹</button>
        <h1 style={{ fontSize: '1.3rem' }}>{NOMES_MESES[mes - 1]} de {ano}</h1>
        <button className="secundario" onClick={() => mudar(1)} aria-label="Próximo mês">›</button>
      </header>
      <AvisoOffline desde={offlineDesde} />
      <Filtros tipos={tipos} filtro={filtro} aoMudar={setFiltro} />
      <Legenda tipos={tipos} />
      {bloqueado && nivel?.horizonte_meses != null ? (
        <p className="aviso">Este mês fica disponível a partir de {formatarDataCurta(disponivelEm(ano, mes, nivel.horizonte_meses))}.</p>
      ) : (
        <>
          <div className="grade">
            {ORDEM_SEMANA.map((d) => <strong key={d} style={{ textAlign: 'center', fontSize: '.75rem' }}>{DIAS_SEMANA_CURTOS[d]}</strong>)}
            {grade.flat().map((data) => {
              const regs = porDia.get(data) ?? [];
              const fora = deISO(data).mes !== mes;
              return (
                <div key={data} className={`dia ${fora ? 'fora' : ''} ${data === hoje ? 'hoje' : ''}`} onClick={() => setDiaAberto(data)}>
                  <small>{deISO(data).dia}</small>
                  {regs.map((r) => {
                    const t = porTipo.get(r.tipo_id);
                    const cor = corDoRegistro(r, t);
                    const pendente = ehPendente(r);
                    // .pendente usa `border: 2px dashed currentColor !important`, que anula o
                    // borderLeftColor inline; em pendentes a cor vai em `color` para a borda
                    // tracejada manter a cor do tipo (ou COR_REGIONAL).
                    return (
                      <span key={r.id} className={`chip ${t?.categoria === 'informacao' ? 'info' : ''} ${pendente ? 'pendente' : ''}`}
                        style={pendente ? { color: cor } : { borderLeftColor: cor }}>
                        {r.hora && `${r.hora.replace(':', 'h')} · `}{r.titulo}
                        {pendente && <span className="selo">a confirmar</span>}
                      </span>
                    );
                  })}
                  <span className="pontos">
                    {regs.map((r) => <span key={r.id} className="ponto" style={{ background: corDoRegistro(r, porTipo.get(r.tipo_id)) }} />)}
                  </span>
                </div>
              );
            })}
          </div>
          {diaAberto && (
            <div className="dia-aberto" style={{ marginTop: '1rem' }}>
              <h2 style={{ fontSize: '1.05rem' }}>{formatarDataCurta(diaAberto)}</h2>
              {(porDia.get(diaAberto) ?? []).map((r) => (
                <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)}
                  aoClicar={editor ? () => navegar(`/registrar/${r.id}`) : undefined} />
              ))}
              {(porDia.get(diaAberto) ?? []).length === 0 && <p>Nenhum registro.</p>}
              {editor && <button onClick={() => navegar(`/registrar/novo?data=${diaAberto}`)}>Novo registro neste dia</button>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
