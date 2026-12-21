import { Check, CalendarClock, ChevronDown, CircleAlert, Info, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { listarTipos } from '../../dados/cadastros';
import { decidirPendentes, listarConfirmadosDoTipo, listarPendentes, tamanhoDaFila, voltarParaPendente } from '../../dados/geracao';
import { DIAS_SEMANA_CURTOS, NOMES_MESES, deISO, diaDaSemana, formatarDataCurta } from '../../dominio/datas';
import { proximos } from '../../dominio/lista';
import type { Registro, TipoRegistro } from '../../dominio/tipos';
import { corDoRegistro } from '../../dominio/visual';
import { plural } from '../../dominio/plural';
import { listarPremissas } from '../../dados/premissas';
import { escolhasDeCasal, motivoSemTitulo, tipoCasal } from '../../dominio/pendentes';
import { useConfirmacao } from '../componentes/Confirmacao';
import { filaMudou } from '../componentes/filaPendentes';
import { comRede, mensagemDeFalha } from '../erroDeRede';


/** Quanto tempo o "Desfazer" fica na tela depois de confirmar ou descartar. */
const DESFAZER_MS = 8000;

export default function Pendentes() {
  const navegar = useNavigate();
  const [pendentes, setPendentes] = useState<Registro[]>([]);
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [tiposProntos, setTiposProntos] = useState(false);
  const [erro, setErro] = useState(false);
  const [erroSalvar, setErroSalvar] = useState('');
  // parte do que o editor mandou confirmar ou descartar já tinha sido decidida por outra pessoa (a fila estava velha)
  const [jaDecididos, setJaDecididos] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [dialogo, confirmar] = useConfirmacao();
  // o que a última ação mudou, para o Desfazer (a escolha do Casal confirma uma e descarta as outras)
  const [desfazer, setDesfazer] = useState<{ partes: { ids: string[]; status: 'confirmado' | 'descartado' }[]; rotulo: string } | null>(null);
  // cartões de escolha da Casal começam recolhidos (uma linha por semestre), para a fila aparecer na primeira tela
  const [casalAberto, setCasalAberto] = useState<Set<string>>(new Set());
  const alternarCasal = (chave: string) => setCasalAberto((s) => {
    const n = new Set(s);
    if (n.has(chave)) n.delete(chave); else n.add(chave);
    return n;
  });
  const relogio = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(relogio.current), []);

  const recarregar = useCallback(async () => {
    try {
      const lista = await comRede(listarPendentes);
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
    comRede(listarTipos).then(setTipos).catch(() => setTipos([])).finally(() => setTiposProntos(true));
    recarregar();
  }, [recarregar]);
  // depois de uma ação: sem internet a fila fica como está (a mensagem da ação já diz "Sem conexão"), em vez de sumir
  const atualizarFila = async () => { if (navigator.onLine) await recarregar(); };
  const tentarDeNovo = () => { setCarregando(true); setErro(false); recarregar(); };
  const FALHA_SALVAR = 'Não foi possível salvar. Tente de novo.';

  // semestres com mais de um 5º sábado reservado para a Sessão de Casal: o editor escolhe o mês
  // as Casais já confirmadas tiram o semestre da pergunta
  // o tipo da Casal vem da premissa que só reserva datas (não do nome, que pode ser trocado em Mais › Tipos)
  const [casaisConfirmadas, setCasaisConfirmadas] = useState<Registro[]>([]);
  const [idCasal, setIdCasal] = useState<string | undefined>();
  useEffect(() => {
    let vivo = true;
    comRede(listarPremissas).then((ps) => { if (vivo) setIdCasal(tipoCasal(ps)); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  useEffect(() => {
    if (!idCasal) return;
    let vivo = true;
    comRede(() => listarConfirmadosDoTipo(idCasal)).then((l) => { if (vivo) setCasaisConfirmadas(l); }).catch(() => {});
    return () => { vivo = false; };
  }, [idCasal, pendentes]);
  const escolhas = useMemo(() => escolhasDeCasal(pendentes, idCasal, casaisConfirmadas), [pendentes, idCasal, casaisConfirmadas]);
  // as reservas de Casal que estão num cartão de escolha saem da fila comum (e de "Confirmar o mês" e da seleção):
  // confirmar uma por fora deixaria duas Casais no mesmo semestre
  const emEscolha = useMemo(() => new Set(escolhas.flatMap((e) => e.opcoes.map((r) => r.id))), [escolhas]);
  const fila = useMemo(() => pendentes.filter((r) => !emEscolha.has(r.id)), [pendentes, emEscolha]);
  // a fila tem datas passadas e futuras: '' fica antes de qualquer data, então entra tudo, por data
  const grupos = useMemo(() => proximos(fila, ''), [fila]);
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
    setSalvando(true); setJaDecididos(0); setErroSalvar('');
    try {
      // só muda quem ainda está pendente: o que outra pessoa já confirmou ou descartou fica como ela deixou
      const mudados = await comRede(() => decidirPendentes(ids, status));
      setErroSalvar('');
      setSelecionados((s) => new Set([...s].filter((id) => !ids.includes(id))));
      setJaDecididos(ids.length - mudados.length);
      // o Desfazer só volta o que esta ação mudou
      if (mudados.length > 0) lembrarDesfazer([{ ids: mudados, status }], plural(mudados.length, status === 'confirmado' ? 'confirmado' : 'descartado'));
      else { clearTimeout(relogio.current); setDesfazer(null); }
      filaMudou();
    } catch (e) {
      setErroSalvar(mensagemDeFalha(e, FALHA_SALVAR));
    } finally {
      setSalvando(false);
      await atualizarFila();
    }
  }

  function lembrarDesfazer(partes: { ids: string[]; status: 'confirmado' | 'descartado' }[], rotulo: string) {
    clearTimeout(relogio.current);
    setDesfazer({ partes, rotulo });
    relogio.current = window.setTimeout(() => setDesfazer(null), DESFAZER_MS);
  }

  /** Casal: confirma o mês escolhido e descarta os outros 5º sábados do semestre. */
  async function escolherCasal(escolhida: Registro, opcoes: Registro[]) {
    const outras = opcoes.filter((r) => r.id !== escolhida.id).map((r) => r.id);
    setSalvando(true); setJaDecididos(0); setErroSalvar('');
    try {
      const confirmada = await comRede(() => decidirPendentes([escolhida.id], 'confirmado'));
      // outra pessoa já decidiu esta reserva: não descarta as outras por conta de uma escolha que não valeu
      if (confirmada.length === 0) { setJaDecididos(1); clearTimeout(relogio.current); setDesfazer(null); return; }
      let descartadas: string[];
      try {
        descartadas = await decidirPendentes(outras, 'descartado');
      } catch (e) {
        // não deixa a escolha pela metade: volta a escolhida para pendente
        await voltarParaPendente([escolhida.id], 'confirmado').catch(() => {});
        throw e;
      }
      setErroSalvar('');
      setSelecionados((s) => new Set([...s].filter((id) => id !== escolhida.id && !outras.includes(id))));
      lembrarDesfazer([{ ids: [escolhida.id], status: 'confirmado' }, { ids: descartadas, status: 'descartado' }],
        `Casal em ${formatarDataCurta(escolhida.data)}`);
      filaMudou();
    } catch (e) {
      setErroSalvar(mensagemDeFalha(e, FALHA_SALVAR));
    } finally {
      setSalvando(false);
      await atualizarFila();
    }
  }

  async function desfazerUltima() {
    if (!desfazer) return;
    clearTimeout(relogio.current);
    const { partes } = desfazer;
    setDesfazer(null);
    setSalvando(true); setJaDecididos(0); setErroSalvar('');
    try {
      await comRede(async () => { for (const p of partes) await voltarParaPendente(p.ids, p.status); });
      setErroSalvar(''); filaMudou();
    } catch (e) { setErroSalvar(mensagemDeFalha(e, FALHA_SALVAR)); }
    finally { setSalvando(false); await atualizarFila(); }
  }

  function alternar(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  const sel = [...selecionados].filter((id) => !emEscolha.has(id));

  return (
    <section>
      {dialogo}
      <header className="cabecalho">
        <h1>Registrar</h1>
        <button type="button" onClick={() => navegar('/registrar/novo')}><Plus aria-hidden /> Novo registro</button>
      </header>

      <h2 className="sem-topo pendentes-titulo">Pendentes <span className="sutil num">{carregando || erro ? '' : tamanhoDaFila(pendentes.length, escolhas)}</span></h2>
      <p className="sutil ajuda-pendentes">Sugestões do motor e registros a confirmar. Confirme, mova para outra data ou descarte.</p>
      {carregando || !tiposProntos ? <p className="carregando">Carregando…</p>
        : erro ? (
          <p className="erro" role="alert">
            Não foi possível carregar os pendentes. Confira a internet.{' '}
            <button type="button" className="link" onClick={tentarDeNovo}>Tentar de novo</button>
          </p>
        )
        : pendentes.length === 0 ? <p className="vazio">Nenhum registro pendente. Para criar as sugestões do ano, use “Gerar” na aba Premissas.</p>
        : <>
          {escolhas.map((e) => {
            const chave = `${e.ano}:${e.semestre}`;
            const aberto = casalAberto.has(chave);
            const meses = e.opcoes.map((r) => NOMES_MESES[deISO(r.data).mes - 1].toLowerCase());
            return (
              <div key={chave} className={`cartao escolha-casal${aberto ? ' aberto' : ''}`}>
                {/* recolhido: uma linha com o semestre e os meses em jogo; o toque abre os botões */}
                <button type="button" className="escolha-casal-topo" aria-expanded={aberto} aria-controls={`casal-${chave}`}
                  onClick={() => alternarCasal(chave)}>
                  <span className="cresce">
                    <strong>{tipoDe(idCasal ?? '')?.nome ?? 'Sessão de Casal'} do {e.semestre}º semestre de {e.ano}</strong>
                    <span className="pergunta">Escolha o mês: {meses.slice(0, -1).join(', ')} ou {meses.at(-1)}</span>
                  </span>
                  <ChevronDown aria-hidden />
                </button>
                {aberto && (
                  <div id={`casal-${chave}`} className="escolha-casal-corpo">
                    <p className="sutil">Há mais de um 5º sábado no semestre. O escolhido fica confirmado e os outros são descartados.</p>
                    <div className="grupo-botoes">
                      {e.opcoes.map((r) => (
                        <button key={r.id} type="button" className="secundario" disabled={salvando} onClick={() => escolherCasal(r, e.opcoes)}>
                          {/* todo 5º sábado é sábado: só o mês e, embaixo, o dia */}
                          <span className="mes">{NOMES_MESES[deISO(r.data).mes - 1]}</span>
                          <span className="sutil num">{r.data.slice(8, 10)}/{r.data.slice(5, 7)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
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
                  const motivo = motivoSemTitulo(r.titulo, r.descricao, tipoDe(r.tipo_id)?.nome);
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
        </>}
      {/*
        Barras de baixo, presas acima da navegação: ficam à vista em qualquer ponto da fila. O erro de salvar e o
        aviso "já decidido por outra pessoa" aparecem aqui, junto do Desfazer: no topo da tela ficavam fora da vista
        de quem agiu numa linha lá embaixo, e uma falha de rede parecia que o botão não tinha feito nada (auditoria 7).
        Fora da lista: se confirmar esvaziar a fila, o Desfazer continua na tela.
      */}
      <div className="barras-pendentes">
        {erroSalvar && (
          <div className="barra-selecao recado erro-salvar" role="alert">
            <CircleAlert aria-hidden />
            <span>{erroSalvar}</span>
            <button type="button" className="secundario pequeno icone" aria-label="Fechar o aviso" onClick={() => setErroSalvar('')}><X aria-hidden /></button>
          </div>
        )}
        {jaDecididos > 0 && (
          <div className="barra-selecao recado" role="status">
            <Info aria-hidden />
            <span>
              {jaDecididos === 1
                ? '1 registro já tinha sido confirmado ou descartado por outra pessoa e ficou como ela deixou.'
                : `${jaDecididos} registros já tinham sido confirmados ou descartados por outra pessoa e ficaram como ela deixou.`}
              {' '}A fila está atualizada.
            </span>
            <button type="button" className="secundario pequeno icone" aria-label="Fechar o aviso" onClick={() => setJaDecididos(0)}><X aria-hidden /></button>
          </div>
        )}
        {sel.length > 0 && !carregando && !erro && (
          <div className="barra-selecao" role="region" aria-label="Seleção">
            <span>{plural(sel.length, 'selecionado')}</span>
            <button type="button" className="pequeno" disabled={salvando} onClick={() => aplicar(sel, 'confirmado')}
              aria-label={`Confirmar ${plural(sel.length, 'selecionado')}`}>Confirmar</button>
            <button type="button" className="secundario pequeno" disabled={salvando} onClick={() => aplicar(sel, 'descartado')}
              aria-label={`Descartar ${plural(sel.length, 'selecionado')}`}>Descartar</button>
          </div>
        )}
        {desfazer && sel.length === 0 && (
          <div className="barra-selecao desfazer" role="status">
            <span>{desfazer.rotulo}</span>
            <button type="button" className="secundario pequeno" disabled={salvando} onClick={desfazerUltima}>Desfazer</button>
          </div>
        )}
      </div>
    </section>
  );
}
