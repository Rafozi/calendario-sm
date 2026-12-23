import { CircleAlert, Download, FileUp, TriangleAlert, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  desfazerLote, importarRegional, listarLotes, listarRegionais, resumoDoLote, type LoteImportacao, type ResultadoImportacao,
} from '../../../dados/importacao';
import { anoDePlanejamento, deISO, formatarDataCurta, hojeBrasil } from '../../../dominio/datas';
import {
  CAMPOS, CAMPOS_OBRIGATORIOS, JEITOS, MAX_LINHAS, NOMES_CAMPO, NOMES_JEITO, alertasDaImportacao, dataSemAno, linhasParaGravar,
  mapeamentoParaSalvar, modeloCsv, montarPlanilha, montarPrevia, nomeDaColuna, resumirPrevia, sugerirMapeamento,
  type CampoImportacao, type Jeito, type LinhaPrevia, type MapaColunas, type Planilha,
} from '../../../dominio/importacao';
import { plural } from '../../../dominio/plural';
import type { Registro } from '../../../dominio/tipos';
import { useConfirmacao } from '../../componentes/Confirmacao';
import EstadoCarga from '../../componentes/EstadoCarga';
import { avisar } from '../../componentes/Retorno';
import { Voltar } from '../../componentes/Voltar';
import { comRede, mensagemDeFalha } from '../../erroDeRede';
import { ArquivoNaoAceito, lerPlanilha } from '../../lerPlanilha';
import { useSessao } from '../../sessao';
import { useCarregar } from '../../useCarregar';
import { useContextoAnos } from '../../useContextoAnos';

/** A planilha aberta e o que já foi ajustado na prévia. */
interface Rascunho {
  usuarioId: string | null;
  arquivoNome: string;
  planilha: Planilha;
  mapa: MapaColunas;
  jeitoPadrao: Jeito;
  ano: number;
  /** Jeito trocado à mão, por número de linha. */
  jeitos: Record<number, Jeito>;
  /** Linhas desmarcadas, por número de linha. */
  desmarcadas: number[];
}

/**
 * Fica na memória enquanto o app está aberto: os links da prévia ("Ver o dia") saem desta tela, e ao voltar a
 * planilha continua aqui. Some ao gravar, ao escolher outro arquivo ou ao fechar o app; não vai para o aparelho.
 */
let guardado: Rascunho | null = null;
/** Só para testes: esquece a planilha aberta. */
export function esquecerRascunhoDeImportacao(): void { guardado = null; }

function baixar(conteudo: string, nome: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const mudar = () => setOnline(navigator.onLine);
    addEventListener('online', mudar); addEventListener('offline', mudar);
    return () => { removeEventListener('online', mudar); removeEventListener('offline', mudar); };
  }, []);
  return online;
}

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const dataComAno = (d: string) => `${formatarDataCurta(d)}/${deISO(d).ano}`;
const ROTULO_SITUACAO: Record<LinhaPrevia['situacao'], string> = {
  nova: '', invalida: 'Não entra', ja_existe: 'Já existe, será pulado', repetida: 'Repetido no arquivo, será pulado',
};

export default function ImportarRegional() {
  const { usuario } = useSessao();
  const online = useOnline();
  const [dialogo, confirmar] = useConfirmacao();
  const lotes = useCarregar(listarLotes);
  const ultimoMapeamento = lotes.dados?.find((l) => l.mapeamento)?.mapeamento ?? null;

  const [r, setR] = useState<Rascunho | null>(() => (guardado && guardado.usuarioId === (usuario?.id ?? null) ? guardado : null));
  useEffect(() => { guardado = r; }, [r]);
  const mudar = (p: Partial<Rascunho>) => setR((x) => (x ? { ...x, ...p } : x));

  const [lendo, setLendo] = useState(false);
  const [erroArquivo, setErroArquivo] = useState('');
  const [erro, setErro] = useState('');
  const [gravando, setGravando] = useState(false);
  const [resultado, setResultado] = useState<(ResultadoImportacao & { naoGravadas: number; primeiraData: string | null }) | null>(null);
  const campoArquivo = useRef<HTMLInputElement>(null);
  // o mapeamento do último lote chega depois da tela: vale para o próximo arquivo escolhido
  const sugestao = useRef(ultimoMapeamento);
  useEffect(() => { sugestao.current = ultimoMapeamento; }, [ultimoMapeamento]);

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    setErroArquivo(''); setErro(''); setResultado(null); setLendo(true);
    try {
      const planilha = montarPlanilha(await lerPlanilha(arquivo));
      if (planilha.linhas.length === 0) throw new ArquivoNaoAceito('A planilha está vazia: precisa de uma linha com os nomes das colunas e, abaixo dela, uma linha por data.');
      if (planilha.linhas.length > MAX_LINHAS) throw new ArquivoNaoAceito(`A planilha tem ${planilha.linhas.length} linhas. O máximo é ${MAX_LINHAS} por vez: divida em duas.`);
      setR({
        usuarioId: usuario?.id ?? null, arquivoNome: arquivo.name, planilha,
        mapa: sugerirMapeamento(planilha.cabecalho, sugestao.current),
        jeitoPadrao: sugestao.current?.jeitoPadrao ?? 'evento', ano: anoDePlanejamento(), jeitos: {}, desmarcadas: [],
      });
    } catch (e2) {
      setR(null);
      setErroArquivo(e2 instanceof ArquivoNaoAceito ? e2.message : 'Não foi possível ler o arquivo. Confira se é uma planilha .xlsx ou .csv.');
    } finally {
      setLendo(false);
      // escolher o mesmo arquivo de novo (depois de corrigir a planilha) precisa disparar o evento
      e.target.value = '';
    }
  }

  const colunas = useMemo(() => {
    if (!r) return [];
    const largura = Math.max(r.planilha.cabecalho.length, ...r.planilha.linhas.slice(0, 50).map((l) => l.celulas.length));
    return Array.from({ length: largura }, (_, i) => nomeDaColuna(r.planilha.cabecalho, i));
  }, [r]);
  const mapaCompleto = !!r && CAMPOS_OBRIGATORIOS.every((c) => r.mapa[c] !== null);
  const pedeAno = !!r && r.mapa.data !== null && r.planilha.linhas.some((l) => dataSemAno(l.celulas[r.mapa.data!]));

  // 1ª passada, sem o banco: só para saber de que período pedir os registros regionais já gravados
  const periodo = useMemo(() => {
    if (!r || !mapaCompleto) return null;
    const datas = montarPrevia(r.planilha, r.mapa, { anoPadrao: r.ano, jeitoPadrao: r.jeitoPadrao }, [])
      .map((l) => l.data).filter((d): d is string => d !== null).sort();
    return datas.length ? { de: datas[0], ate: datas[datas.length - 1] } : null;
  }, [r, mapaCompleto]);
  const chavePeriodo = periodo ? `${periodo.de}:${periodo.ate}` : '';
  const [existentes, setExistentes] = useState<{ chave: string; lista: Pick<Registro, 'data' | 'titulo'>[] } | null>(null);
  const [erroExistentes, setErroExistentes] = useState('');
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!chavePeriodo) return;
    let vale = true;
    const [de, ate] = chavePeriodo.split(':');
    setErroExistentes('');
    comRede(() => listarRegionais(de, ate))
      .then((lista) => { if (vale) setExistentes({ chave: chavePeriodo, lista }); })
      .catch((e) => { if (vale) setErroExistentes(mensagemDeFalha(e, 'Não foi possível conferir o que já está no calendário.')); });
    return () => { vale = false; };
  }, [chavePeriodo, online, tentativa]);
  const conferido = !!chavePeriodo && existentes?.chave === chavePeriodo;

  const previa = useMemo(() => (r && mapaCompleto
    ? montarPrevia(r.planilha, r.mapa, { anoPadrao: r.ano, jeitoPadrao: r.jeitoPadrao, jeitos: r.jeitos }, conferido ? existentes!.lista : [])
    : []), [r, mapaCompleto, conferido, existentes]);
  const desmarcadas = useMemo(() => new Set(r?.desmarcadas ?? []), [r]);
  const resumo = useMemo(() => resumirPrevia(previa, desmarcadas), [previa, desmarcadas]);
  const paraGravar = useMemo(() => linhasParaGravar(previa, desmarcadas), [previa, desmarcadas]);

  // alertas: as premissas do(s) ano(s) dos eventos, com e sem os eventos novos
  const anos = useMemo(() => [...new Set(paraGravar.filter((l) => l.jeito !== 'informacao').map((l) => deISO(l.data).ano))].sort(), [paraGravar]);
  const contexto = useContextoAnos(anos);
  const alertas = useMemo(() => {
    if (anos.length === 0 || contexto.carregandoInicial || contexto.erro) return [];
    const tipoEvento = contexto.tipos.find((t) => t.codigo === 'regional')?.id ?? null;
    return alertasDaImportacao({ premissas: contexto.premissas, tipos: contexto.tipos, registros: contexto.registros }, paraGravar, tipoEvento);
  }, [anos, contexto.carregandoInicial, contexto.erro, contexto.premissas, contexto.tipos, contexto.registros, paraGravar]);

  function marcar(n: number, marcada: boolean) {
    if (!r) return;
    mudar({ desmarcadas: marcada ? r.desmarcadas.filter((x) => x !== n) : [...r.desmarcadas, n] });
  }

  async function gravar() {
    if (!r || gravando || paraGravar.length === 0 || !conferido) return;
    const ok = await confirmar({
      titulo: `Gravar ${plural(paraGravar.length, 'registro regional', 'registros regionais')}?`,
      texto: <>
        <p>Eles entram no calendário de todos. {alertas.length > 0 && `${plural(alertas.length, 'sessão do núcleo fica', 'sessões do núcleo ficam')} com alerta.`}</p>
        <p>Se precisar, dá para desfazer a planilha inteira depois, aqui mesmo.</p>
      </>,
      acao: 'Gravar', perigo: false,
    });
    if (!ok) return;
    setGravando(true); setErro('');
    try {
      const res = await comRede(() => importarRegional(r.arquivoNome, mapeamentoParaSalvar(r.planilha.cabecalho, r.mapa, r.jeitoPadrao), paraGravar));
      const primeiraData = paraGravar.map((l) => l.data).sort()[0] ?? null;
      setResultado({ ...res, pulados: res.pulados + resumo.jaExistem + resumo.repetidas, naoGravadas: resumo.invalidas + (resumo.novas - resumo.marcadas), primeiraData });
      avisar(`${plural(res.gravados, 'registro gravado', 'registros gravados')}.`);
      setR(null); setExistentes(null);
      await lotes.recarregar();
    } catch (e) {
      setErro(mensagemDeFalha(e, 'Não foi possível gravar. Nada foi gravado: confira a prévia e tente de novo.'));
    } finally {
      setGravando(false);
    }
  }

  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const [erroLote, setErroLote] = useState<{ id: string; texto: string } | null>(null);
  async function desfazer(lote: LoteImportacao) {
    setErroLote(null); setDesfazendo(lote.id);
    try {
      const { total, editados } = await comRede(() => resumoDoLote(lote));
      const ok = await confirmar({
        titulo: `Desfazer "${lote.arquivo_nome}"?`,
        texto: <>
          <p>{total === 0
            ? 'Os registros desta planilha já foram excluídos um a um. Só a linha do histórico sai.'
            : `${plural(total, 'registro regional sai', 'registros regionais saem')} do calendário. Não dá para desfazer.`}</p>
          {editados > 0 && <p>{editados === 1 ? '1 deles foi editado' : `${editados} deles foram editados`} à mão depois da importação e também {editados === 1 ? 'sai' : 'saem'}.</p>}
        </>,
        acao: total === 0 ? 'Tirar do histórico' : `Excluir ${plural(total, 'registro')}`,
      });
      if (!ok) return;
      const apagados = await comRede(() => desfazerLote(lote.id));
      avisar(`Planilha desfeita: ${plural(apagados, 'registro excluído', 'registros excluídos')}.`);
      setResultado(null); setExistentes(null); setTentativa((t) => t + 1);
      await Promise.all([lotes.recarregar(), contexto.recarregar()]);
    } catch (e) {
      setErroLote({ id: lote.id, texto: mensagemDeFalha(e, 'Não foi possível desfazer. Tente de novo.') });
    } finally {
      setDesfazendo(null);
    }
  }

  const opcoesDeColuna = (campo: CampoImportacao) => (
    <>
      <option value="">{CAMPOS_OBRIGATORIOS.includes(campo) ? 'Escolha…' : 'Não tem'}</option>
      {colunas.map((nome, i) => <option key={i} value={i}>{nome}</option>)}
    </>
  );
  const anoAtual = deISO(hojeBrasil()).ano;

  return (
    <section className="importar">
      {dialogo}
      <Voltar para="/mais" />
      <h1>Importar regional</h1>
      <p className="sutil">
        Traz para o calendário as datas da agenda regional, a partir de uma planilha (.xlsx ou .csv). A planilha é lida
        neste aparelho; só vai para o banco o que você confirmar na prévia.
      </p>
      {!online && (
        <p className="aviso" role="status"><WifiOff aria-hidden /><span>Sem conexão. Dá para abrir a planilha e conferir, mas só é possível gravar ou desfazer com internet.</span></p>
      )}

      {resultado && (
        <div className="cartao resultado-importacao" role="status">
          <h2>{resultado.gravados === 0 ? 'Nada novo para gravar' : 'Planilha gravada'}</h2>
          <p>
            <strong>{plural(resultado.gravados, 'gravado', 'gravados')}</strong>, {plural(resultado.pulados, 'pulado', 'pulados')} (já existiam).
            {resultado.naoGravadas > 0 && ` ${plural(resultado.naoGravadas, 'linha ficou', 'linhas ficaram')} de fora (com problema ou desmarcadas).`}
          </p>
          {resultado.gravados > 0 && resultado.primeiraData && (
            <p><Link to={`/?dia=${resultado.primeiraData}`}>Ver no calendário</Link></p>
          )}
        </div>
      )}

      <h2>1. Planilha</h2>
      <div className="grupo-botoes">
        <button type="button" onClick={() => campoArquivo.current?.click()} disabled={lendo || gravando}>
          <FileUp aria-hidden /> {r ? 'Escolher outro arquivo' : 'Escolher arquivo'}
        </button>
        <button type="button" className="secundario" onClick={() => baixar(modeloCsv(anoDePlanejamento()), 'modelo-agenda-regional.csv')}>
          <Download aria-hidden /> Baixar modelo de planilha
        </button>
      </div>
      <input ref={campoArquivo} className="arquivo-escondido" type="file" aria-label="Arquivo da planilha"
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={escolher} />
      {lendo && <p className="carregando" role="status">Lendo a planilha…</p>}
      {erroArquivo && <p className="erro" role="alert">{erroArquivo}</p>}
      {!r && !lendo && (
        <p className="sutil mt-1">
          A primeira linha tem os nomes das colunas. Precisa de uma coluna de data e uma de título; hora, descrição e
          jeito (evento, sessão ou informação) são opcionais. O modelo mostra como fica.
        </p>
      )}

      {r && (
        <>
          <p className="mt-1"><strong>{r.arquivoNome}</strong> · {plural(r.planilha.linhas.length, 'linha')}</p>

          <h2>2. Colunas</h2>
          <p className="sutil">Diga qual coluna da planilha é cada coisa. O app já sugere pelos nomes.</p>
          <div className="mapa-colunas">
            {CAMPOS.map((campo) => (
              <label key={campo}>{NOMES_CAMPO[campo]}{!CAMPOS_OBRIGATORIOS.includes(campo) && ' (opcional)'}
                <select value={r.mapa[campo] ?? ''} aria-invalid={CAMPOS_OBRIGATORIOS.includes(campo) && r.mapa[campo] === null}
                  onChange={(e) => mudar({ mapa: { ...r.mapa, [campo]: e.target.value === '' ? null : Number(e.target.value) }, jeitos: {} })}>
                  {opcoesDeColuna(campo)}
                </select>
              </label>
            ))}
            <label>{r.mapa.jeito === null ? 'Jeito das linhas deste arquivo' : 'Jeito quando a célula está vazia'}
              <select value={r.jeitoPadrao} onChange={(e) => mudar({ jeitoPadrao: e.target.value as Jeito })}>
                <option value="evento">Evento (gera alerta se cair em dia de sessão)</option>
                <option value="sessao">Sessão regional (gera alerta, como o evento)</option>
                <option value="informacao">Informação (só aparece no dia)</option>
              </select>
            </label>
            {pedeAno && (
              <label>Ano das datas sem ano (dd/mm)
                <select value={r.ano} onChange={(e) => mudar({ ano: Number(e.target.value) })}>
                  {[anoAtual - 1, anoAtual, anoAtual + 1, anoAtual + 2, anoAtual + 3].map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
            )}
          </div>
          {!mapaCompleto && <p className="erro" role="alert">Escolha a coluna da data e a do título para ver a prévia.</p>}

          {mapaCompleto && (
            <>
              <h2>3. Prévia</h2>
              <p className="resumo-importacao" role="status">
                <strong>{plural(resumo.marcadas, 'linha será gravada', 'linhas serão gravadas')}</strong>
                {resumo.jaExistem + resumo.repetidas > 0 && <> · {plural(resumo.jaExistem + resumo.repetidas, 'já existe e será pulada', 'já existem e serão puladas')}</>}
                {resumo.invalidas > 0 && <> · {plural(resumo.invalidas, 'com problema', 'com problema')}</>}
                {resumo.novas - resumo.marcadas > 0 && <> · {plural(resumo.novas - resumo.marcadas, 'desmarcada', 'desmarcadas')}</>}
              </p>
              {erroExistentes && (
                <p className="erro" role="alert">
                  {erroExistentes} Sem isso não dá para saber o que é repetido.{' '}
                  {online && <button type="button" className="link" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button>}
                </p>
              )}
              {!conferido && !erroExistentes && periodo && <p className="sutil" role="status">Conferindo o que já está no calendário…</p>}

              {alertas.length > 0 && (
                <div className="painel-alertas alertas-importacao">
                  <h3>{plural(alertas.length, 'sessão do núcleo fica', 'sessões do núcleo ficam')} com alerta</h3>
                  <ul className="alertas">
                    {alertas.map((a) => {
                      const Icone = a.forca === 'obrigatoria' ? CircleAlert : TriangleAlert;
                      return (
                        <li key={a.chave} className={`alerta ${a.forca}`}>
                          <Icone aria-label={a.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'} />
                          <span className="mensagem">{a.mensagem}</span>
                          <span className="links"><Link className="abrir" to={`/?dia=${a.sessao.data}`}>Ver o dia {dataComAno(a.sessao.data)}</Link></span>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="sutil">O alerta não impede gravar. Para um evento ou uma sessão regional não gerar alerta, troque o jeito da linha para Informação ou desmarque a linha.</p>
                </div>
              )}
              {anos.length > 0 && contexto.erro && <p className="sutil" role="status">Não foi possível conferir os alertas agora ({contexto.erro})</p>}

              <ul className="previa-importacao">
                {previa.map((l) => {
                  const nova = l.situacao === 'nova';
                  const id = `linha-${l.n}`;
                  return (
                    <li key={l.n} className={`linha-previa ${l.situacao}`}>
                      <input type="checkbox" id={id} checked={nova && !desmarcadas.has(l.n)} disabled={!nova || gravando}
                        aria-label={`Gravar a linha ${l.n}: ${l.titulo || 'sem título'}`} onChange={(e) => marcar(l.n, e.target.checked)} />
                      <label htmlFor={id} className="corpo">
                        <span className="titulo">{l.titulo || <em>sem título</em>}</span>
                        <span className="meta">
                          <span className="num">{l.data ? dataComAno(l.data) : 'sem data'}</span>
                          {l.hora && <span className="num"> · {l.hora.replace(':', 'h')}</span>}
                          <span> · linha {l.n}</span>
                        </span>
                        {l.situacao !== 'nova' && (
                          <span className={`situacao ${l.situacao}`}>{ROTULO_SITUACAO[l.situacao]}{l.motivo ? `: ${l.motivo}` : ''}</span>
                        )}
                        {l.nota && <span className="situacao nota">{l.nota}</span>}
                      </label>
                      {nova && (
                        <select className="jeito" aria-label={`Jeito da linha ${l.n}`} value={l.jeito} disabled={gravando}
                          onChange={(e) => mudar({ jeitos: { ...r.jeitos, [l.n]: e.target.value as Jeito } })}>
                          {JEITOS.map((j) => <option key={j} value={j}>{NOMES_JEITO[j]}</option>)}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>

              {erro && <p className="erro" role="alert">{erro}</p>}
              <div className="acoes-form">
                <button type="button" onClick={gravar} disabled={!online || gravando || !conferido || paraGravar.length === 0}>
                  {gravando ? 'Gravando…' : `Gravar ${plural(paraGravar.length, 'registro')}`}
                </button>
                <button type="button" className="secundario" disabled={gravando} onClick={() => { setR(null); setErro(''); }}>Cancelar</button>
              </div>
              {!online && <p className="sutil">Sem conexão: o botão Gravar volta quando a internet voltar.</p>}
              {online && conferido && paraGravar.length === 0 && <p className="sutil">Nada novo nesta planilha: tudo já está no calendário, tem problema ou foi desmarcado.</p>}
            </>
          )}
        </>
      )}

      <h2>Planilhas já gravadas</h2>
      <EstadoCarga carregando={lotes.carregando} erro={lotes.erro} vazio={(lotes.dados ?? []).length === 0} oQue="o histórico"
        textoVazio="Nenhuma planilha gravada ainda." aoTentarDeNovo={lotes.tentarDeNovo}>
        <div className="lista-linhas lotes-importacao">
          {(lotes.dados ?? []).map((l) => (
            <div key={l.id} className="linha-com-erro">
              <div className="linha">
                <span className="cresce">
                  <span className="arquivo">{l.arquivo_nome}</span>
                  <small><span className="num">{quando(l.criado_em)}</span> · {plural(l.quantidade, 'registro')}{l.quem ? ` · ${l.quem}` : ''}</small>
                </span>
                <button type="button" className="fantasma pequeno perigo" disabled={!online || desfazendo !== null || gravando}
                  onClick={() => desfazer(l)}>{desfazendo === l.id ? 'Aguarde…' : 'Desfazer lote'}</button>
              </div>
              {erroLote?.id === l.id && <p className="erro" role="alert">{erroLote.texto}</p>}
            </div>
          ))}
        </div>
      </EstadoCarga>
    </section>
  );
}
