import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { listarTipos } from '../../dados/cadastros';
import { descartarRegistro } from '../../dados/geracao';
import { listarDescartadasDoAno } from '../../dados/refazer';
import type { DataDescartada } from '../../dominio/impacto';
import {
  ConflitoEdicao, RegistroInexistente, SOBRESCREVER, atualizarRegistro, buscarRegistro, criarRegistro, excluirRegistro,
  type DadosRegistro,
} from '../../dados/registros';
import { deISO, formatarDataCurta, hojeBrasil } from '../../dominio/datas';
import { descricaoComData } from '../../dominio/descricaoComData';
import { NOVO_ID, alertasDaMudanca, simularMudanca } from '../../dominio/motor/validar';
import type { ConfigSugerir } from '../componentes/SugerirDia';
import type { TipoRegistro } from '../../dominio/tipos';
import PainelAlertas from '../componentes/PainelAlertas';
import { useContextoAnos } from '../useContextoAnos';
import { Voltar } from '../componentes/Voltar';
import { avisar } from '../componentes/Retorno';
import { useConfirmacao } from '../componentes/Confirmacao';
import { useSuspender } from '../componentes/Suspender';
import type { PedidoSuspender } from '../componentes/ListaAlertas';
import { filaMudou } from '../componentes/filaPendentes';
import AvisoOffline from '../componentes/AvisoOffline';
import { comRede, ehErroDeRede, mensagemDeFalha } from '../erroDeRede';

/** Tipos que o app calcula (Gerar informações): não se criam à mão. */
const CALCULADOS = new Set(['lua', 'feriado', 'comemorativa', 'aniversario']);

/** O que impediu de abrir o formulário. Em nenhum desses casos ele aparece: salvaria por cima de um registro que a tela não leu. */
type Carga = 'carregando' | 'pronto' | 'inexistente' | 'sem-conexao' | 'falha';

/** Para comparar o formulário com o gravado: campo vazio ou só com espaços é o mesmo que nulo (é assim que é salvo). */
const semVazio = (v: string | null) => (typeof v === 'string' ? v.trim() || null : v ?? null);

const VAZIO = (data: string): DadosRegistro => ({ tipo_id: '', data, hora: null, titulo: '', descricao: null, status: 'confirmado' });

// A mesma instância seria reaproveitada ao ir de /registrar/:id para /registrar/novo
// (ou entre datas diferentes); a chave força um formulário novo.
export default function Registrar() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return <Formulario key={id ?? `novo:${params.get('data') ?? ''}`} />;
}

function Formulario() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  // aberto por link direto não há página anterior no app: vai para o Calendário
  const voltar = () => (window.history.state?.idx > 0 ? navegar(-1) : navegar("/"));
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  // como o formulário novo começa: para saber se a pessoa já mexeu em alguma coisa
  const [inicial] = useState<DadosRegistro>(() => VAZIO(params.get('data') ?? hojeBrasil()));
  const [d, setD] = useState<DadosRegistro>(inicial);
  const campoTitulo = useRef<HTMLInputElement>(null);
  const [tituloInvalido, setTituloInvalido] = useState(false);
  const [versao, setVersao] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  // outra pessoa mexeu no registro enquanto ele estava aberto aqui: salvou uma versão nova, ou excluiu
  const [conflito, setConflito] = useState<null | 'alterado' | 'excluido'>(null);
  const [salvando, setSalvando] = useState(false);
  // trava na hora (o estado só vale no próximo desenho): dois envios no mesmo instante gravariam dois registros
  const enviando = useRef(false);
  const [carga, setCarga] = useState<Carga>('carregando');
  const pedido = useRef(0);
  // data com que o registro foi aberto: se a edição mudar o ano, o ano antigo também é validado
  const [dataOriginal, setDataOriginal] = useState<string | null>(null);
  // como o registro estava gravado: com o formulário alterado, suspender este registro perderia a edição
  const [gravado, setGravado] = useState<DadosRegistro | null>(null);
  // sessão criada pelo Gerar: excluir faria o Gerar sugerir de novo, então vira "Descartar"
  const [gerado, setGerado] = useState(false);
  // lua, feriado, data comemorativa ou aniversário: calculado, só leitura
  const [calculado, setCalculado] = useState(false);
  // veio de uma planilha da agenda regional: edita-se e exclui-se como qualquer outro, um a um
  const [regional, setRegional] = useState(false);
  const [dialogo, confirmar] = useConfirmacao();
  const [suspendendo, setSuspendendo] = useState(false);

  // Tipos e registro chegam juntos, e o formulário só aparece com os dois. Se um falhar não há formulário: antes, a
  // falha de um liberava a tela vazia, e Salvar gravava por cima do registro que não tinha sido lido (auditoria 6, A1).
  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    setCarga('carregando');
    try {
      const [ts, r] = await comRede(() => Promise.all([listarTipos(), id ? buscarRegistro(id) : null]));
      if (meu !== pedido.current) return;
      setTipos(ts);
      if (r) {
        const lido = { tipo_id: r.tipo_id, data: r.data, hora: r.hora, titulo: r.titulo, descricao: r.descricao, status: r.status };
        setD(lido);
        setGravado(lido);
        setVersao(r.atualizado_em);
        setDataOriginal(r.data);
        setGerado(r.origem === 'motor' && r.chave_geracao !== null);
        setCalculado(r.origem === 'calculado');
        setRegional(r.origem === 'regional');
      }
      setErro(''); setConflito(null);
      setCarga('pronto');
    } catch (e) {
      if (meu !== pedido.current) return;
      setCarga(e instanceof RegistroInexistente ? 'inexistente' : ehErroDeRede(e) ? 'sem-conexao' : 'falha');
    }
  }, [id]);
  useEffect(() => {
    carregar();
    const p = pedido;
    return () => { p.current++; };
  }, [carregar]);

  const tipo = tipos.find((t) => t.id === d.tipo_id);
  const mudar = (p: Partial<DadosRegistro>) => setD((x) => ({ ...x, ...p }));

  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(d.data);
  // array estável: useContextoAnos só recarrega quando o intervalo de anos muda
  const anos = useMemo(() => {
    if (!dataValida) return [];
    const a = [deISO(d.data).ano];
    if (dataOriginal) a.push(deISO(dataOriginal).ano);
    return [...new Set(a)];
  }, [d.data, dataOriginal, dataValida]);
  const contexto = useContextoAnos(anos);
  const comparacao = useMemo(() => {
    if (!d.tipo_id || !dataValida || contexto.carregando || contexto.erro) return null;
    return alertasDaMudanca(
      { premissas: contexto.premissas, tipos: contexto.tipos, registros: contexto.registros },
      { id: id ?? null, tipo_id: d.tipo_id, data: d.data, hora: d.hora, status: tipo?.categoria === 'informacao' ? null : (d.status ?? 'confirmado') },
      anos,
    );
  }, [d.tipo_id, d.data, d.hora, d.status, tipo, id, anos, dataValida,
    contexto.carregando, contexto.erro, contexto.premissas, contexto.tipos, contexto.registros]);

  // descartados do ano da data do formulário: o "Sugerir outro dia" não oferece esses dias ao tipo
  const anoDaData = dataValida ? deISO(d.data).ano : null;
  const [descartadas, setDescartadas] = useState<{ ano: number; lista: DataDescartada[] } | null>(null);
  useEffect(() => {
    if (anoDaData === null) return;
    let vale = true;
    comRede(() => listarDescartadasDoAno(anoDaData))
      .then((lista) => { if (vale) setDescartadas({ ano: anoDaData, lista }); })
      .catch(() => { /* sem a lista, a sugestão segue sem ela */ });
    return () => { vale = false; };
  }, [anoDaData]);
  const descartadasDoAno = descartadas?.ano === anoDaData ? descartadas.lista : undefined;

  // "Sugerir outro dia" nos alertas do painel: só para o registro aberto, e o dia escolhido vai para o campo Data (grava
  // quando a pessoa tocar em Salvar). O contexto é o do formulário como está agora.
  const sugerir = useMemo<ConfigSugerir | undefined>(() => {
    if (!d.tipo_id || !dataValida || contexto.carregando || contexto.erro || calculado) return undefined;
    const status = tipo?.categoria === 'informacao' ? null : (d.status ?? 'confirmado');
    return {
      ctx: { ano: deISO(d.data).ano, premissas: contexto.premissas, tipos: contexto.tipos,
        registros: simularMudanca(contexto.registros, { id: id ?? null, tipo_id: d.tipo_id, data: d.data, hora: d.hora, status }) },
      somente: id && contexto.registros.some((r) => r.id === id) ? id : NOVO_ID,
      verbo: 'Usar', outraData: false, descartadas: descartadasDoAno,
      aoEscolher: (s) => {
        mudar({ data: s.data });
        avisar(`Data trocada para ${formatarDataCurta(s.data)}. Toque em Salvar para gravar.`);
      },
    };
  }, [d.tipo_id, d.data, d.hora, d.status, tipo, id, dataValida, calculado, descartadasDoAno,
    contexto.carregando, contexto.erro, contexto.premissas, contexto.tipos, contexto.registros]);

  async function salvar(sobrescrever = false) {
    // sem a versão lida do registro não se grava (a camada de dados também recusa)
    if (enviando.current || (id && !versao)) return;
    // só espaços passa pelo "obrigatório" do navegador, e o banco recusaria com um erro que manda tentar de novo
    if (!d.titulo.trim()) {
      // leva o cursor ao campo: o foco ficava no Salvar e nada marcava o que faltou
      setErro('Informe o título.'); setTituloInvalido(true); campoTitulo.current?.focus();
      return;
    }
    enviando.current = true;
    setSalvando(true); setErro(''); setConflito(null);
    // A data mudou e a pessoa não mexeu na descrição nesta edição: a descrição acompanha (onde citava a data antiga
    // passa a citar a nova). Se ela editou a descrição, vale o que digitou.
    const descricaoIntacta = !!id && !!gravado && semVazio(d.descricao) === semVazio(gravado.descricao);
    const descricao = descricaoIntacta && dataOriginal && dataValida && d.data !== dataOriginal
      ? descricaoComData(d.descricao, dataOriginal, d.data) : d.descricao;
    const dados = { ...d, titulo: d.titulo.trim(), descricao: descricao?.trim() || null,
      status: tipo?.categoria === 'informacao' ? null : (d.status ?? 'confirmado') };
    try {
      if (id) await comRede(() => atualizarRegistro(id, dados, sobrescrever ? SOBRESCREVER : versao!));
      else await comRede(() => criarRegistro(dados));
      avisar(id ? 'Registro salvo.' : 'Registro criado.');
      filaMudou();
      voltar();
    } catch (e) {
      if (e instanceof ConflitoEdicao) setConflito('alterado');
      else if (e instanceof RegistroInexistente) setConflito('excluido');
      else setErro(ehErroDeRede(e) ? 'Sem conexão. Seus dados continuam no formulário.' : 'Não foi possível salvar. Tente de novo.');
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!id || !versao) return;
    const ok = await confirmar({
      titulo: `Excluir ${d.titulo || 'este registro'}?`,
      texto: 'O registro sai do calendário. Não dá para desfazer.',
      acao: 'Excluir',
    });
    if (!ok) return;
    try { await comRede(() => excluirRegistro(id)); avisar('Registro excluído.'); filaMudou(); voltar(); }
    catch (e) { setErro(mensagemDeFalha(e, 'Não foi possível excluir.')); }
  }

  async function descartar() {
    if (!id || !versao) return;
    const ok = await confirmar({
      titulo: `Descartar ${d.titulo || 'este registro'}?`,
      texto: <>
        <p>Foi criado pelo Gerar. Descartado, ele sai do calendário e o Gerar não sugere de novo neste ano.</p>
        <p>É definitivo neste ano: ele não aparece mais nas telas. No ano que vem o Gerar segue as premissas normalmente.</p>
      </>,
      acao: 'Descartar',
    });
    if (!ok) return;
    try {
      if (!(await comRede(() => descartarRegistro(id)))) { setConflito('excluido'); return; }
      avisar('Registro descartado.'); filaMudou(); voltar();
    } catch (e) { setErro(mensagemDeFalha(e, 'Não foi possível descartar. Tente de novo.')); }
  }

  // alerta "pode ser suspensa" (ex.: Escala a até 2 dias de uma Escala Anual): suspender este ou outro registro
  const [dialogoSuspender, suspenderId] = useSuspender(async (alvo) => {
    if (alvo === id) voltar(); else await contexto.recarregar();
  });
  async function suspender(pedido: PedidoSuspender) {
    setSuspendendo(true); setErro('');
    try { await suspenderId(pedido); } catch (e) { setErro(mensagemDeFalha(e, 'Não foi possível suspender. Tente de novo.')); }
    finally { setSuspendendo(false); }
  }
  // registros do contexto, para os links dos alertas ("Abrir 07/01") e o nome da sessão no diálogo de Suspender
  const registros = useMemo(() => new Map(contexto.registros.map((r) => [r.id, r])), [contexto.registros]);
  const difere = (base: DadosRegistro) => (Object.keys(base) as (keyof DadosRegistro)[]).some((k) => semVazio(base[k]) !== semVazio(d[k]));
  const alterado = !!id && !!gravado && difere(gravado);
  // Cancelar e Voltar perguntam antes de jogar fora o que foi digitado (registro novo: qualquer campo preenchido)
  const sujo = id ? alterado : difere(inicial);
  const podeSair = async () => !sujo || confirmar({
    titulo: 'Descartar as alterações?',
    texto: 'O que você mudou neste formulário ainda não foi salvo.',
    acao: 'Descartar',
    desistir: 'Continuar editando',
  });
  const cancelar = async () => { if (await podeSair()) voltar(); };

  const enviar = (e: FormEvent) => { e.preventDefault(); salvar(); };
  // informações que se criam à mão (as calculadas vêm do Gerar informações); o tipo atual fica, se for o caso
  const infoManuais = tipos.filter((t) => t.categoria === 'informacao' && (!CALCULADOS.has(t.codigo ?? '') || t.id === d.tipo_id));

  // Sem tipos e registro lidos não há formulário, nem Salvar, nem Excluir: só a mensagem e as saídas.
  if (carga !== 'pronto') {
    const oQue = id ? 'o registro' : 'o formulário';
    return (
      <section>
        <Voltar para="/registrar" historico />
        <h1>{id ? 'Editar registro' : 'Novo registro'}</h1>
        {carga === 'carregando' && <p className="carregando" role="status">Carregando…</p>}
        {carga === 'inexistente' && (
          <>
            <p className="erro" role="alert">Registro não encontrado.</p>
            <p className="sutil">Ele pode ter sido excluído. Use o Voltar para sair desta tela.</p>
          </>
        )}
        {(carga === 'sem-conexao' || carga === 'falha') && (
          <>
            <p className="erro" role="alert">
              {carga === 'sem-conexao' ? `Sem conexão. Não foi possível abrir ${oQue}.` : `Não foi possível carregar ${oQue}.`}
            </p>
            <button type="button" onClick={carregar}>Tentar de novo</button>
          </>
        )}
      </section>
    );
  }

  if (calculado) {
    const aniversario = tipo?.codigo === 'aniversario';
    return (
      <section>
        <Voltar para="/registrar" historico />
        <h1>{d.titulo}</h1>
        <dl className="so-leitura">
          <dt>Tipo</dt><dd>{tipo?.nome ?? 'Informação'}</dd>
          <dt>Data</dt><dd>{formatarDataCurta(d.data)}/{deISO(d.data).ano}</dd>
          {d.descricao && <><dt>Descrição</dt><dd>{d.descricao}</dd></>}
        </dl>
        <p className="sutil">
          Calculado automaticamente{aniversario ? '. Para mudar ou tirar um aniversário, edite em Mais › Aniversários e rode “Gerar informações” de novo.' : ' a partir do calendário; não pode ser editado.'}
        </p>
      </section>
    );
  }

  return (
    <section>
      {dialogo}
      {dialogoSuspender}
      <Voltar para="/registrar" historico antes={podeSair} />
      <h1>{id ? 'Editar registro' : 'Novo registro'}</h1>
      <form onSubmit={enviar}>
        <label>Tipo
          <select required value={d.tipo_id} onChange={(e) => mudar({ tipo_id: e.target.value })}>
            <option value="" disabled>Escolha…</option>
            <optgroup label="Eventos">{tipos.filter((t) => t.categoria === 'evento').map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>
            {infoManuais.length > 0 && (
              <optgroup label="Informações">{infoManuais.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>
            )}
          </select>
        </label>
        <label>Data<input type="date" required value={d.data} onChange={(e) => mudar({ data: e.target.value })} /></label>
        <label>Hora (opcional)<input type="time" value={d.hora ?? ''} onChange={(e) => mudar({ hora: e.target.value || null })} /></label>
        <label>Título<input ref={campoTitulo} required value={d.titulo} aria-invalid={tituloInvalido || undefined}
          onChange={(e) => { mudar({ titulo: e.target.value }); setTituloInvalido(false); }} /></label>
        <label>Descrição<textarea rows={3} value={d.descricao ?? ''} onChange={(e) => mudar({ descricao: e.target.value })} /></label>
        {tipo?.categoria !== 'informacao' && (
          <label>Status
            <select value={d.status ?? 'confirmado'} onChange={(e) => mudar({ status: e.target.value as DadosRegistro['status'] })}>
              <option value="confirmado">Confirmado</option><option value="pendente">Pendente (a confirmar)</option>
            </select>
          </label>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        {conflito === 'alterado' && (
          <div className="aviso" role="alert">
            <span>Este registro foi alterado por outra pessoa. Recarregue para ver como ficou; o que você mudou aqui não é gravado.</span>
            <button type="button" onClick={carregar}>Recarregar</button>
            <button type="button" className="secundario" disabled={salvando} onClick={() => salvar(true)}>Sobrescrever</button>
          </div>
        )}
        {conflito === 'excluido' && (
          <div className="aviso" role="alert">
            <span>Este registro foi excluído por outra pessoa. Não há mais o que salvar aqui.</span>
            <button type="button" onClick={voltar}>Fechar</button>
          </div>
        )}
        {d.tipo_id && <AvisoOffline desde={contexto.offlineDesde} />}
        {d.tipo_id && (
          <PainelAlertas comparacao={comparacao} carregando={dataValida && contexto.carregando} erro={contexto.erro}
            aoSuspender={suspendendo ? undefined : suspender} registros={registros} atual={id}
            salvarAntes={alterado ? id : undefined} sugerir={sugerir} />
        )}
        <div className="acoes-form">
          <button disabled={salvando || conflito === 'excluido'}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" className="secundario" onClick={cancelar}>Cancelar</button>
          {id && !gerado && conflito !== 'excluido' && <button type="button" className="perigo empurra" onClick={excluir}>Excluir</button>}
          {id && gerado && d.status !== 'descartado' && conflito !== 'excluido' && (
            <button type="button" className="perigo empurra" onClick={descartar}>Descartar</button>
          )}
        </div>
        {id && regional && (
          <p className="sutil">Veio da agenda regional (importado). Aqui você edita ou exclui só este registro; para tirar a planilha inteira, use Mais › Importar regional.</p>
        )}
        {id && gerado && (
          <p className="sutil">Criado pelo Gerar: em vez de excluir, descarte. Descartado, ele não volta no próximo Gerar deste ano.</p>
        )}
      </form>
    </section>
  );
}
