import { Check, CalendarClock, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { listarTipos } from '../../dados/cadastros';
import { definirStatus, listarPendentes, voltarParaPendente } from '../../dados/geracao';
import { DIAS_SEMANA_CURTOS, deISO, diaDaSemana, formatarDataCurta } from '../../dominio/datas';
import { proximos } from '../../dominio/lista';
import type { Registro, TipoRegistro } from '../../dominio/tipos';
import { corDoRegistro } from '../../dominio/visual';
import { plural } from '../../dominio/plural';
import { motivoSemTitulo } from '../../dominio/pendentes';
import { useConfirmacao } from '../componentes/Confirmacao';
import { filaMudou } from '../componentes/filaPendentes';


/** Quanto tempo o "Desfazer" fica na tela depois de confirmar ou descartar. */
const DESFAZER_MS = 8000;

export default function Pendentes() {
  const navegar = useNavigate();
  const [pendentes, setPendentes] = useState<Registro[]>([]);
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [tiposProntos, setTiposProntos] = useState(false);
  const [erro, setErro] = useState(false);
  const [erroSalvar, setErroSalvar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [dialogo, confirmar] = useConfirmacao();
  const [desfazer, setDesfazer] = useState<{ ids: string[]; status: 'confirmado' | 'descartado' } | null>(null);
  const relogio = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(relogio.current), []);

  const recarregar = useCallback(async () => {
    try {
      const lista = await listarPendentes();
      setPendentes(lista);
      setSelecionados((s) => new Set([...s].filter((id) => lista.some((r) => r.id === id))));
      setErro(false);
    } catch {
      setErro(true);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    // espera os tipos para não mostrar "Registro" no lugar do tipo por um instante
    listarTipos().then(setTipos).catch(() => setTipos([])).finally(() => setTiposProntos(true));
    recarregar();
  }, [recarregar]);

  // a fila tem datas passadas e futuras: '' fica antes de qualquer data, então entra tudo, por data
  const grupos = useMemo(() => proximos(pendentes, ''), [pendentes]);
  const tipoDe = (id: string) => tipos.find((t) => t.id === id);

  async function aplicar(ids: string[], status: 'confirmado' | 'descartado') {
    if (ids.length === 0) return;
    if (status === 'descartado') {
      const um = ids.length === 1 ? pendentes.find((r) => r.id === ids[0]) : undefined;
      const ok = await confirmar({
        titulo: um ? `Descartar ${um.titulo} de ${formatarDataCurta(um.data)}?` : `Descartar ${plural(ids.length, 'registro')}?`,
        texto: 'Sai do calendário e o Gerar não sugere a mesma data de novo neste ano. Dá para desfazer logo em seguida.',
        acao: ids.length === 1 ? 'Descartar' : `Descartar ${plural(ids.length, 'registro')}`,
      });
      if (!ok) return;
    }
    setSalvando(true);
    try {
      await definirStatus(ids, status);
      setErroSalvar(false);
      setSelecionados((s) => new Set([...s].filter((id) => !ids.includes(id))));
      clearTimeout(relogio.current);
      setDesfazer({ ids, status });
      relogio.current = window.setTimeout(() => setDesfazer(null), DESFAZER_MS);
      filaMudou();
    } catch {
      setErroSalvar(true);
    } finally {
      setSalvando(false);
      await recarregar();
    }
  }

  async function desfazerUltima() {
    if (!desfazer) return;
    clearTimeout(relogio.current);
    const { ids, status } = desfazer;
    setDesfazer(null);
    setSalvando(true);
    try { await voltarParaPendente(ids, status); setErroSalvar(false); filaMudou(); } catch { setErroSalvar(true); }
    finally { setSalvando(false); await recarregar(); }
  }

  function alternar(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  const sel = [...selecionados];

  return (
    <section>
      {dialogo}
      <header className="cabecalho">
        <h1>Registrar</h1>
        <button type="button" onClick={() => navegar('/registrar/novo')}><Plus aria-hidden /> Novo registro</button>
      </header>

      <h2 className="sem-topo pendentes-titulo">Pendentes <span className="sutil num">{carregando ? '' : pendentes.length}</span></h2>
      <p className="sutil ajuda-pendentes">Sugestões do motor e registros a confirmar. Confirme, mova para outra data ou descarte.</p>
      {erroSalvar && <p className="erro" role="alert">Não foi possível salvar. Tente de novo.</p>}
      {carregando || !tiposProntos ? <p className="carregando">Carregando…</p>
        : erro ? <p className="erro" role="alert">Não foi possível carregar os pendentes. Confira a internet.</p>
        : pendentes.length === 0 ? <p className="vazio">Nenhum registro pendente. Para criar as sugestões do ano, use “Gerar” na aba Premissas.</p>
        : <>
          {grupos.map((g) => (
            <section key={g.chave} className="grupo-mes">
              <div className="cabecalho-grupo">
                <h2>{g.titulo}</h2>
                <button type="button" className="fantasma pequeno" disabled={salvando}
                  onClick={() => aplicar(g.itens.map((r) => r.id), 'confirmado')}><Check aria-hidden /> Confirmar o mês</button>
              </div>
              <div className="lista-linhas">
                {g.itens.map((r) => {
                  const dataCurta = formatarDataCurta(r.data);
                  const estilo = { '--c': corDoRegistro(r, tipoDe(r.tipo_id)) } as CSSProperties;
                  const nomeTipo = tipoDe(r.tipo_id)?.nome ?? 'Registro';
                  // título igual ao tipo ("Sessão de Escala / Sessão de Escala"): só a bolinha de cor, junto do título
                  const mesmoNome = nomeTipo === r.titulo;
                  const motivo = motivoSemTitulo(r.titulo, r.descricao);
                  return (
                    <div key={r.id} className={`pendente-linha registro${mesmoNome ? ' mesmo-tipo' : ''}`} style={estilo}>
                      <label className="alvo-toque">
                        <input type="checkbox" checked={selecionados.has(r.id)} onChange={() => alternar(r.id)}
                          aria-label={`Selecionar ${r.titulo} em ${dataCurta}`} />
                      </label>
                      <span className="data" aria-hidden>
                        <strong>{deISO(r.data).dia}</strong><span>{DIAS_SEMANA_CURTOS[diaDaSemana(r.data)]}</span>
                      </span>
                      {/* no celular o item inteiro abre o registro (mover/editar); o botão Mover fica no computador */}
                      <button type="button" className="corpo" onClick={() => navegar(`/registrar/${r.id}`)}
                        aria-label={`Abrir ${r.titulo} em ${dataCurta}`}>
                        <span className="titulo">{r.titulo}</span>
                        {(r.hora || !mesmoNome) && (
                          <span className="meta">
                            {r.hora && <span className="num">{r.hora.slice(0, 5).replace(':', 'h')}</span>}
                            {!mesmoNome && <span className="tipo">{nomeTipo}</span>}
                          </span>
                        )}
                        {motivo && <span className="motivo" title={motivo}>{motivo}</span>}
                      </button>
                      <span className="acoes">
                        <button type="button" className="fantasma pequeno confirmar" disabled={salvando} onClick={() => aplicar([r.id], 'confirmado')}>
                          <Check aria-hidden /><span className="rotulo">Confirmar</span>
                        </button>
                        <button type="button" className="fantasma pequeno mover" onClick={() => navegar(`/registrar/${r.id}`)}>
                          <CalendarClock aria-hidden /><span className="rotulo">Mover</span>
                        </button>
                        <button type="button" className="fantasma pequeno" disabled={salvando} onClick={() => aplicar([r.id], 'descartado')}>
                          <X aria-hidden /><span className="rotulo">Descartar</span>
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          {sel.length > 0 && (
            <div className="barra-selecao" role="region" aria-label="Seleção">
              <span>{plural(sel.length, 'selecionado')}</span>
              <button type="button" className="pequeno" disabled={salvando} onClick={() => aplicar(sel, 'confirmado')}>Confirmar selecionados ({sel.length})</button>
              <button type="button" className="secundario pequeno" disabled={salvando} onClick={() => aplicar(sel, 'descartado')}>Descartar selecionados ({sel.length})</button>
            </div>
          )}
        </>}
      {/* fora da lista: se confirmar esvaziar a fila, o Desfazer continua na tela */}
      {desfazer && sel.length === 0 && (
        <div className="barra-selecao desfazer" role="status">
          <span>{plural(desfazer.ids.length, desfazer.status === 'confirmado' ? 'confirmado' : 'descartado')}</span>
          <button type="button" className="secundario pequeno" disabled={salvando} onClick={desfazerUltima}>Desfazer</button>
        </div>
      )}
    </section>
  );
}
