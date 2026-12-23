import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, ChevronLeft, ChevronRight, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { listarAniversarios } from '../../dados/cadastros';
import { aplicarConversoes } from '../../dados/conversoes';
import { excluirGeracaoDoAno, gravarSugestoes, listarChavesGeracao, resumoGeracaoDoAno, type ResumoGeracao } from '../../dados/geracao';
import {
  ConflitoPremissa, PremissaInexistente, definirAtiva, listarPremissas, versaoDaPremissa, type PremissaLida,
} from '../../dados/premissas';
import { listarDescartadasDoAno, removerSugestoesPendentes } from '../../dados/refazer';
import { ConflitoEdicao, RegistroInexistente, comDataGerada, gravarInformacoes, listarRegistros, moverRegistro } from '../../dados/registros';
import { informacoesDoAno } from '../../dominio/calculadoras/informacoesDoAno';
import { anoDePlanejamento, formatarDataCurta } from '../../dominio/datas';
import {
  REGRA_SO_VALE_PARA_O_NOVO, alcanceDoRefazer, anosPorExtenso, contarAno, impactoDaMudanca, impactosDaMudanca, linhasDoSaldo,
  premissasAntes, preverRefazer, saldoDoRefazer, semDatasDescartadas, semImpacto, sugestoesMovidas, type SugestaoMovida,
} from '../../dominio/impacto';
import { gerar } from '../../dominio/motor/gerar';
import type { DataDescartada } from '../../dominio/impacto';
import { ehModeloConhecido, nomeDoModelo } from '../../dominio/motor/formulario';
import { atualizarERecarregar } from '../atualizarApp';
import { appEstaDesatualizado, conferirVersao, useAppDesatualizado, useMotivoDoBloqueio } from '../useVersaoMinima';
import { NOMES_FORCA, type Alerta, type Premissa } from '../../dominio/motor/tipos';
import { validar } from '../../dominio/motor/validar';
import { useConfirmacao } from '../componentes/Confirmacao';
import { filaMudou } from '../componentes/filaPendentes';
import ListaAlertas, { type PedidoSuspender } from '../componentes/ListaAlertas';
import { useSuspender } from '../componentes/Suspender';
import type { ConfigSugerir } from '../componentes/SugerirDia';
import { nomeDoRegistro, type SugestaoDeDia } from '../../dominio/motor/sugerirDia';
import { useOnline } from '../useOrdemDoDia';
import { plural } from '../../dominio/plural';
import { useContextoAnos } from '../useContextoAnos';
import AvisoOffline from '../componentes/AvisoOffline';
import ImpactoDaRegra, { type BlocoDeImpacto } from '../componentes/ImpactoDaRegra';
import { SEM_CONEXAO, comRede, mensagemDeFalha } from '../erroDeRede';

/**
 * Uma regra que acabou de mudar (salva no formulário, ou ligada/desligada na lista): `antes` é a premissa como era,
 * ou null se acabou de ser criada. A lista confere o que a mudança causa nos registros já gerados do `ano` e dos
 * anos vizinhos.
 */
export interface MudancaDeRegra { ano: number; id: string; antes: Premissa | null }

/**
 * A mudança enquanto o editor não decidiu o que fazer com ela. `anos`: os anos gerados em que ela cria alerta e que
 * ainda esperam "Manter" ou "Refazer"; null enquanto não foi conferida. Fica guardada na sessão do navegador: abrir
 * um registro da lista do painel e voltar não a perde (auditoria 8).
 */
interface Pendencia extends MudancaDeRegra { anos: number[] | null; daLista?: boolean }

const CHAVE_PENDENCIA = 'premissas:impacto';

const ehMudanca = (m: unknown): m is MudancaDeRegra => typeof m === 'object' && m !== null
  && Number.isFinite((m as MudancaDeRegra).ano) && typeof (m as MudancaDeRegra).id === 'string';

const mudancaDaNavegacao = (estado: unknown): MudancaDeRegra | null => {
  const m = (estado as { mudanca?: unknown } | null)?.mudanca;
  return ehMudanca(m) ? m : null;
};

function lerPendencia(): Pendencia | null {
  try {
    const p: unknown = JSON.parse(sessionStorage.getItem(CHAVE_PENDENCIA) ?? 'null');
    if (!ehMudanca(p)) return null;
    const anos = (p as Pendencia).anos;
    return { ...(p as Pendencia), anos: Array.isArray(anos) && anos.every((a) => Number.isFinite(a)) ? anos : null };
  } catch { return null; }
}

function guardarPendencia(p: Pendencia | null): void {
  try {
    if (p) sessionStorage.setItem(CHAVE_PENDENCIA, JSON.stringify(p)); else sessionStorage.removeItem(CHAVE_PENDENCIA);
  } catch { /* sem lugar para guardar (modo privado cheio): o painel vale só enquanto a tela estiver aberta */ }
}

const FALHA_NO_MEIO = 'O ano pode ter ficado incompleto. Toque em Gerar de novo: nada é duplicado.';
const BLOQUEADO = 'O Gerar está bloqueado (veja o aviso no topo da tela). Nada foi alterado.';
/** Quantas sugestões movidas o diálogo do Refazer lista pelo nome antes do "e mais N". */
const MOVIDAS_A_VISTA = 5;

/** O que a tela diz junto do interruptor que a pessoa tocou. */
interface RetornoDaLinha { id: string; tipo: 'erro' | 'ok' | 'impacto'; texto: string }
/** O que a tela diz depois de um Refazer que mexeu (ou pode ter mexido) no ano. */
interface RetornoDoRefazer { ano: number; tipo: 'ok' | 'erro'; linhas: string[] }

export default function Premissas() {
  const navegar = useNavigate();
  const local = useLocation();
  // Regra que mudou e ainda espera a decisão do editor. Vinda do formulário (depois de salvar) começa sem conferir;
  // a que já estava guardada volta como estava (a pessoa abriu um registro do painel e voltou).
  const [pendencia, setPendenciaEstado] = useState<Pendencia | null>(() => {
    const m = mudancaDaNavegacao(local.state);
    if (!m) return lerPendencia();
    const nova: Pendencia = { ...m, anos: null };
    guardarPendencia(nova);
    return nova;
  });
  const definirPendencia = useCallback((p: Pendencia | null) => { guardarPendencia(p); setPendenciaEstado(p); }, []);
  // abre no ano em que a pessoa estava (no formulário, ou na lista quando saiu com o painel aberto)
  const [ano, setAno] = useState(() => pendencia?.ano ?? anoDePlanejamento());
  const [dialogo, confirmar] = useConfirmacao();
  // o ano da tela e os vizinhos: uma regra mudada pode criar alerta nos três (o contexto traz a margem de cada um)
  const anos = useMemo(() => [ano - 1, ano, ano + 1], [ano]);
  const { premissas, tipos, registros, carregandoInicial, erro, recarregar, offlineDesde, doServidor } = useContextoAnos(anos);
  const [gerando, setGerando] = useState(false);
  const [erroGerar, setErroGerar] = useState('');
  const [resultado, setResultado] = useState<{
    ano: number; novas: number; confirmadas: number; novasInfos: number; naoSugeridas: Alerta[]; avisos: string[];
  } | null>(null);
  const [resumoLido, setResumoLido] = useState<(ResumoGeracao & { ano: number }) | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [aviso, setAviso] = useState('');
  const [avisoRegra, setAvisoRegra] = useState('');
  const [refazendo, setRefazendo] = useState<number | null>(null);
  const [erroRefazer, setErroRefazer] = useState<{ ano: number; texto: string } | null>(null);
  const [retornoRefazer, setRetornoRefazer] = useState<RetornoDoRefazer | null>(null);
  // interruptores: o valor que a pessoa escolheu vale na tela enquanto grava; o retorno aparece junto da linha tocada
  const [otimista, setOtimista] = useState<Record<string, boolean>>({});
  const [retornoLinha, setRetornoLinha] = useState<RetornoDaLinha | null>(null);
  // descartados do ano da tela (descartar vale para o ano inteiro): o "Sugerir outro dia" não oferece esses dias ao tipo.
  // Lidos ao trocar de ano e depois de suspender uma sessão, não a cada toque.
  const [descartadas, setDescartadas] = useState<{ ano: number; lista: DataDescartada[] } | null>(null);
  const [leituraDescartadas, setLeituraDescartadas] = useState(0);
  useEffect(() => {
    let vale = true;
    comRede(() => listarDescartadasDoAno(ano))
      .then((lista) => { if (vale) setDescartadas({ ano, lista }); })
      .catch(() => { /* sem internet: o botão já fica desabilitado; a lista vem na próxima leitura */ });
    return () => { vale = false; };
  }, [ano, leituraDescartadas]);
  const [dialogoSuspender, suspender] = useSuspender(async () => { setLeituraDescartadas((n) => n + 1); await recarregar(); });
  const [erroSuspender, setErroSuspender] = useState('');
  const aoSuspender = (pedido: PedidoSuspender) => {
    setErroSuspender('');
    suspender(pedido).catch((e) => setErroSuspender(mensagemDeFalha(e, 'Não foi possível suspender. Tente de novo.')));
  };
  // registros por id, para os links dos alertas ("Abrir 07/01") e o nome da sessão no diálogo de Suspender
  const porId = useMemo(() => new Map(registros.map((r) => [r.id, r])), [registros]);
  // o banco exige um app mais novo, ou há regra que este app não conhece: gerar agora erraria o ano
  const versaoVelha = useAppDesatualizado();
  const motivoDoBloqueio = useMotivoDoBloqueio();
  const desatualizado = versaoVelha || premissas.some((p) => !ehModeloConhecido(p.modelo));

  // O resumo "Já gerado" leva o ano a que se refere: a resposta de um ano que a pessoa já deixou (troca rápida de
  // ano) não aparece no cartão de outro (auditoria 8, B2).
  const anoNaTela = useRef(ano);
  useLayoutEffect(() => { anoNaTela.current = ano; }, [ano]);
  const carregarResumo = useCallback(async () => {
    try {
      const r = await comRede(() => resumoGeracaoDoAno(ano));
      if (anoNaTela.current === ano) setResumoLido({ ...r, ano });
    } catch { setResumoLido((v) => (v?.ano === ano ? null : v)); }
  }, [ano]);
  useEffect(() => { setAviso(''); carregarResumo(); }, [carregarResumo]);
  const resumo = resumoLido?.ano === ano ? resumoLido : null;

  // a mudança que veio do formulário já está guardada: sai do histórico, para voltar a esta tela não a criar de novo
  useEffect(() => {
    if (mudancaDaNavegacao(local.state)) navegar('.', { replace: true, state: null });
  }, [local.state, navegar]);

  // Regra mudada: com as premissas e os registros de agora, quem passa a ter alerta com ela, no ano da tela e nos
  // vizinhos já gerados? Roda uma vez por mudança; os anos com alerta novo ficam esperando a decisão do editor.
  useEffect(() => {
    if (!pendencia || pendencia.anos !== null || !doServidor) return;
    const agora = premissas.find((p) => p.id === pendencia.id);
    if (pendencia.ano !== ano || !agora) { definirPendencia(null); return; }
    const impactos = impactosDaMudanca({
      ano, tipos, registros, antes: premissasAntes(premissas, pendencia.id, pendencia.antes), depois: premissas,
    });
    setErroRefazer(null);
    if (impactos.length === 0) { definirPendencia(null); return; } // nada gerado por perto: nada a conferir
    const comAlerta = impactos.filter((i) => !semImpacto(i)).map((i) => i.ano);
    if (comAlerta.length === 0) {
      definirPendencia(null);
      const texto = `Regra salva. Nenhum registro de ${anosPorExtenso(impactos.map((i) => i.ano))} entra em conflito com ela.`;
      if (pendencia.daLista) setRetornoLinha({ id: pendencia.id, tipo: 'ok', texto }); else setAvisoRegra(texto);
      return;
    }
    definirPendencia({ ...pendencia, anos: comAlerta });
    if (pendencia.daLista) {
      setRetornoLinha({ id: pendencia.id, tipo: 'impacto', texto: `Regra salva. Ela cria alertas em ${anosPorExtenso(comAlerta)}.` });
    }
  }, [pendencia, doServidor, premissas, registros, tipos, ano, definirPendencia]);

  // O painel é refeito com os dados de agora: um registro ajustado à mão sai da lista quando a pessoa volta.
  const regraPendente = pendencia ? premissas.find((p) => p.id === pendencia.id) : undefined;
  const blocos = useMemo<BlocoDeImpacto[]>(() => {
    if (!pendencia?.anos || pendencia.ano !== ano || carregandoInicial || !regraPendente) return [];
    const antes = premissasAntes(premissas, pendencia.id, pendencia.antes);
    return pendencia.anos
      .map((a) => impactoDaMudanca({ ano: a, tipos, registros, antes, depois: premissas }))
      .filter((i) => !semImpacto(i))
      .map((i) => ({ impacto: i, alcance: alcanceDoRefazer(i, registros) }));
  }, [pendencia, ano, carregandoInicial, regraPendente, premissas, tipos, registros]);
  // nada mais em conflito (tudo ajustado à mão, ano excluído, regra apagada): não há o que decidir
  useEffect(() => {
    if (pendencia?.anos && pendencia.ano === ano && doServidor && blocos.length === 0) definirPendencia(null);
  }, [pendencia, ano, doServidor, blocos, definirPendencia]);

  const resolverAno = (a: number) => {
    setErroRefazer(null);
    if (!pendencia?.anos) return;
    const resto = pendencia.anos.filter((x) => x !== a);
    definirPendencia(resto.length > 0 ? { ...pendencia, anos: resto } : null);
  };

  const mudarAno = (passo: number) => {
    setAvisoRegra(''); setErroRefazer(null); setRetornoLinha(null); setRetornoMover(null);
    if (pendencia && pendencia.anos === null) definirPendencia(null);
    setAno((a) => a + passo);
  };

  const ctxDoAno = useMemo(() => ({ ano, premissas, tipos, registros }), [ano, premissas, tipos, registros]);
  const alertas = useMemo(() => validar(ctxDoAno), [ctxDoAno]);

  // ---------- "Sugerir outro dia" num alerta ----------
  const online = useOnline();
  const [movendo, setMovendo] = useState(false);
  const [retornoMover, setRetornoMover] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const mover = useCallback(async (s: SugestaoDeDia) => {
    const r = registros.find((x) => x.id === s.registroId);
    if (!r || movendo) return;
    setRetornoMover(null);
    const nome = nomeDoRegistro(r.titulo);
    const ok = await confirmar({
      titulo: `Mover ${nome} de ${formatarDataCurta(r.data)} para ${formatarDataCurta(s.data)}?`,
      texto: <p>Só a data muda. {r.status === 'pendente' ? 'Continua aguardando confirmação.' : 'A confirmação continua valendo.'}</p>,
      acao: 'Mover', perigo: false,
    });
    if (!ok) return;
    setMovendo(true);
    try {
      // a mesma gravação do formulário: só grava se o registro ainda está como a tela leu
      // (a descrição acompanha: onde citava a data antiga passa a citar a nova)
      await comRede(() => moverRegistro(r, s.data));
      filaMudou();
      const inicial = nome.charAt(0).toUpperCase() + nome.slice(1);
      setRetornoMover({ tipo: 'ok', texto: `${inicial} foi para ${formatarDataCurta(s.data)}.` });
    } catch (e) {
      setRetornoMover({ tipo: 'erro', texto: e instanceof ConflitoEdicao
        ? 'Outra pessoa alterou este registro. A lista foi atualizada: confira e tente de novo.'
        : e instanceof RegistroInexistente ? 'Este registro foi excluído por outra pessoa. A lista foi atualizada.'
          : mensagemDeFalha(e, 'Não foi possível mover. Tente de novo.') });
    } finally {
      await recarregar();
      setMovendo(false);
    }
  }, [registros, movendo, confirmar, recarregar]);
  const descartadasDoAno = descartadas?.ano === ano ? descartadas.lista : undefined;
  const sugerir = useMemo<ConfigSugerir>(() => ({
    ctx: ctxDoAno, aoEscolher: mover, offline: !online, ocupado: movendo, descartadas: descartadasDoAno,
  }), [ctxDoAno, mover, online, movendo, descartadasDoAno]);
  const avisoMover = retornoMover && (
    <p className={`retorno-linha ${retornoMover.tipo}`} role={retornoMover.tipo === 'erro' ? 'alert' : 'status'}>{retornoMover.texto}</p>
  );
  const obrig = alertas.filter((a) => a.forca === 'obrigatoria').length;
  const grupos = premissas
    .map((p) => ({ p, lista: alertas.filter((a) => a.premissaId === p.id) }))
    .filter((g) => g.lista.length > 0);
  const porTipo = useMemo(() => {
    const mapa = new Map<string, PremissaLida[]>();
    for (const p of premissas) {
      const k = p.tipo_alvo_id ?? '';
      mapa.set(k, [...(mapa.get(k) ?? []), p]);
    }
    const menor = (l: Premissa[]) => Math.min(...l.map((p) => p.ordem));
    const comTipo = [...mapa.entries()].filter(([k]) => k !== '')
      .map(([k, lista]) => ({ chave: k, nome: tipos.find((t) => t.id === k)?.nome ?? '(tipo removido)', lista }))
      .sort((a, b) => menor(a.lista) - menor(b.lista));
    const semTipo = mapa.get('');
    return semTipo ? [...comTipo, { chave: '__varias__', nome: 'Várias sessões', lista: semTipo }] : comTipo;
  }, [premissas, tipos]);

  // ---------- interruptor da lista ----------
  // O que a gravação precisa ler na hora em que roda (os toques entram numa fila, um de cada vez).
  const atual = useRef({ premissas, doServidor, ano });
  useLayoutEffect(() => { atual.current = { premissas, doServidor, ano }; }, [premissas, doServidor, ano]);
  const fila = useRef<Promise<void>>(Promise.resolve());
  // A linha tocada fica onde estava na tela quando algo aparece acima dela (o painel de impacto, um aviso).
  const ancora = useRef<{ id: string; topo: number } | null>(null);
  const linhaDa = (id: string) => document.querySelector<HTMLElement>(`[data-premissa="${id}"]`);
  useLayoutEffect(() => {
    const a = ancora.current;
    const el = a && linhaDa(a.id);
    if (!a || !el) return;
    const desvio = el.getBoundingClientRect().top - a.topo;
    if (Math.abs(desvio) > 1) window.scrollBy(0, desvio);
  });
  useEffect(() => {
    // a pessoa rolou a tela: a âncora acompanha, para não puxar a tela de volta
    const aoRolar = () => {
      const a = ancora.current;
      const el = a && linhaDa(a.id);
      if (a && el) a.topo = el.getBoundingClientRect().top;
    };
    addEventListener('scroll', aoRolar, { passive: true });
    return () => removeEventListener('scroll', aoRolar);
  }, []);

  /**
   * Liga ou desliga a premissa. O interruptor muda na hora e a lista continua na tela, sem "Carregando…"; se a
   * gravação falha ele volta ao que era e o motivo aparece junto da linha (auditoria 8, M2).
   */
  function alternar(id: string, ativa: boolean) {
    const el = linhaDa(id);
    ancora.current = el ? { id, topo: el.getBoundingClientRect().top } : null;
    setOtimista((o) => ({ ...o, [id]: ativa }));
    setRetornoLinha(null); setAvisoRegra('');
    fila.current = fila.current.then(() => gravarInterruptor(id, ativa)).catch(() => {});
  }

  async function gravarInterruptor(id: string, ativa: boolean) {
    const falhou = (texto: string) => setRetornoLinha({ id, tipo: 'erro', texto });
    try {
      // deixa a tela assentar: o toque anterior da fila pode ter acabado de recarregar a lista
      await new Promise((ok) => setTimeout(ok, 0));
      const p = atual.current.premissas.find((x) => x.id === id);
      if (!p) throw new PremissaInexistente();
      // só grava com os dados do servidor na tela: a cópia do aparelho não tem a versão de agora
      if (!atual.current.doServidor) {
        await comRede(() => recarregar());
        falhou('A lista estava desatualizada e foi recarregada. Confira e tente de novo.');
        return;
      }
      await comRede(() => definirAtiva(id, ativa, versaoDaPremissa(p)));
      const { atualizado_em: _versao, ...antes } = p;
      definirPendencia({ ano: atual.current.ano, id, antes, anos: null, daLista: true });
      await recarregar();
    } catch (e) {
      if (e instanceof ConflitoPremissa || e instanceof PremissaInexistente) {
        falhou(e instanceof ConflitoPremissa
          ? 'Esta premissa foi alterada por outra pessoa. A lista foi atualizada: confira e tente de novo.'
          : 'Esta premissa foi excluída por outra pessoa. A lista foi atualizada.');
        await recarregar().catch(() => {});
      } else falhou(mensagemDeFalha(e, 'Não foi possível salvar. Tente de novo.'));
    } finally {
      setOtimista(({ [id]: _feito, ...resto }) => resto);
      // a âncora só vale para o que este toque fez aparecer; depois a tela volta a rolar sozinha
      setTimeout(() => { if (ancora.current?.id === id) ancora.current = null; }, 500);
    }
  }

  const verImpacto = () => {
    ancora.current = null;
    const painel = document.getElementById('impacto-da-regra');
    painel?.scrollIntoView({ block: 'start' });
    painel?.focus({ preventScroll: true });
  };

  /**
   * Roda o Gerar do ano `alvo`. Devolve quantas sessões criou, ou null se não foi até o fim.
   * `jaGravou`: quem chamou já mexeu no ano (refazer sugestões).
   */
  async function gerarAno(alvo: number, jaGravou = false): Promise<number | null> {
    if (desatualizado) { if (jaGravou) setErroGerar(FALHA_NO_MEIO); return null; }
    setGerando(true); setErroGerar(''); setResultado(null);
    // O Gerar são várias gravações seguidas feitas daqui. Se uma falha depois de outra ter gravado, o ano fica pela
    // metade; gerar de novo completa o que faltou (auditoria 7, M3).
    let gravou = jaGravou;
    try {
      await conferirVersao();
      if (appEstaDesatualizado()) { if (jaGravou) setErroGerar(FALHA_NO_MEIO); return null; } // o aviso aparece pelo useAppDesatualizado
      const [anivs, chaves, descartadas] = await Promise.all([listarAniversarios(), listarChavesGeracao(alvo), listarDescartadasDoAno(alvo)]);
      const infos = informacoesDoAno(alvo, anivs);
      gravou = true;
      const novasInfos = await gravarInformacoes(infos, tipos);
      // registros e premissas buscados agora, não os de quando a tela abriu: outro editor pode ter mexido
      const [premissasAgora, registrosAgora] = await Promise.all([
        listarPremissas(), listarRegistros(`${alvo - 1}-01-01`, `${alvo + 1}-12-31`),
      ]);
      if (premissasAgora.some((p) => !ehModeloConhecido(p.modelo))) {
        await recarregar();
        if (jaGravou) setErroGerar(FALHA_NO_MEIO);
        return null;
      }
      const r = gerar({ ano: alvo, premissas: premissasAgora, tipos, registros: registrosAgora }, chaves);
      // descartar é definitivo no ano: nenhuma sugestão volta no dia de uma descartada do mesmo tipo
      const sugestoes = semDatasDescartadas(r.sugestoes, descartadas);
      // antes das sugestões: a Sessão de Escala já registrada no sábado da Transmissão vira a Transmissão (um dia, uma sessão)
      const convertidas = await aplicarConversoes(r.conversoes);
      const novas = await gravarSugestoes(sugestoes);
      filaMudou();
      await Promise.all([recarregar(), carregarResumo()]);
      setAviso(convertidas === 0 ? '' : convertidas === 1
        ? 'Uma Sessão de Escala que já estava no sábado da Transmissão virou a Transmissão da Assistência.'
        : `${convertidas} Sessões de Escala que já estavam no sábado da Transmissão viraram Transmissão da Assistência.`);
      setResultado({ ano: alvo, novas, novasInfos, naoSugeridas: r.naoSugeridas,
        // avisos do motor (ex.: sessão que não foi criada por estar perto da primeira do ano seguinte)
        avisos: (r as { avisos?: string[] }).avisos ?? [],
        confirmadas: sugestoes.filter((x) => x.status === 'confirmado').length });
      return novas;
    } catch (e) {
      setErroGerar(gravou ? FALHA_NO_MEIO : mensagemDeFalha(e, 'Não foi possível gerar. Tente de novo.'));
      if (gravou) { filaMudou(); await Promise.all([recarregar(), carregarResumo()]).catch(() => {}); }
      return null;
    } finally {
      setGerando(false);
    }
  }

  async function excluirAno() {
    if (!resumo) return;
    const total = resumo.total;
    const ok = await confirmar({
      titulo: `Excluir o que o Gerar criou em ${ano}?`,
      texto: <>
        <p>{plural(resumo.sessoes, 'sessão', 'sessões')} ({plural(resumo.confirmadas, 'confirmada')}), {plural(resumo.descartadas, 'descartada')} e {plural(resumo.informacoes, 'informação', 'informações')}.</p>
        <p>Inclui o que você já confirmou, moveu ou descartou. Registros criados à mão continuam. Não dá para desfazer.</p>
      </>,
      acao: `Excluir ${plural(total, 'registro')}`,
    });
    if (!ok) return;
    setExcluindo(true); setErroGerar(''); setResultado(null);
    try {
      const n = await comRede(() => excluirGeracaoDoAno(ano));
      filaMudou();
      await Promise.all([recarregar(), carregarResumo()]);
      setAvisoRegra(''); setRetornoRefazer(null);
      setAviso(`${n} registros de ${ano} excluídos. Você pode gerar de novo quando quiser.`);
    } catch (e) {
      setErroGerar(mensagemDeFalha(e, 'Não foi possível excluir. Tente de novo.'));
    } finally {
      setExcluindo(false);
    }
  }

  /**
   * "Refazer as sugestões pendentes" de um ano (decisões do dono, auditoria 8):
   * 1. com os dados de agora, monta o que sai (todas as pendentes do tipo afetado, do primeiro conflito ao fim do
   *    ano) e faz o Refazer na memória, para dizer o resultado antes de aplicar;
   * 2. o diálogo lista as sugestões que o editor tinha mudado de dia (voltam para a data calculada), o resultado
   *    previsto e, se ele for pior do que está, avisa;
   * 3. confirmado: remove as sugestões (só as que continuam pendentes e na versão lida) e roda o Gerar do ano;
   * 4. no fim diz o saldo de verdade. Confirmado, lançado à mão e descartado nunca são tocados.
   */
  async function refazer(alvo: number) {
    if (!pendencia) return;
    const { id, antes } = pendencia;
    const nadaMudou = (texto: string) => setErroRefazer({ ano: alvo, texto });
    setRefazendo(alvo); setErroRefazer(null); setRetornoRefazer(null); setAvisoRegra(''); setRetornoLinha(null);
    try {
      // ---- 1. o plano e a prévia, sem gravar nada ----
      let plano;
      try {
        await conferirVersao();
        if (desatualizado || appEstaDesatualizado()) { nadaMudou(BLOQUEADO); return; }
        const [premissasAgora, registrosAgora, chaves, descartadas] = await comRede(() => Promise.all([
          listarPremissas(), listarRegistros(`${alvo - 1}-01-01`, `${alvo + 1}-12-31`), listarChavesGeracao(alvo), listarDescartadasDoAno(alvo),
        ]));
        if (premissasAgora.some((p) => !ehModeloConhecido(p.modelo))) { await recarregar(); nadaMudou(BLOQUEADO); return; }
        if (!premissasAgora.some((p) => p.id === id)) {
          await recarregar();
          nadaMudou('Esta regra foi excluída por outra pessoa. Nada foi alterado.');
          return;
        }
        const impacto = impactoDaMudanca({
          ano: alvo, tipos, registros: registrosAgora, antes: premissasAntes(premissasAgora, id, antes), depois: premissasAgora,
        });
        const alcance = alcanceDoRefazer(impacto, registrosAgora);
        if (alcance.sugestoes.length === 0) {
          await recarregar();
          nadaMudou(`Não há mais sugestão pendente de ${alvo} para refazer: outra pessoa já decidiu ou alterou as que havia. Nada foi alterado.`);
          return;
        }
        const previa = preverRefazer({
          ano: alvo, tipos, premissas: premissasAgora, registros: registrosAgora, remover: alcance.sugestoes, chaves, descartadas,
        });
        // "mudada de dia" sai da data que o Gerar gravou (data_gerada), pedida só para as sugestões que vão sair
        const comData = await comRede(() => comDataGerada(alcance.sugestoes));
        plano = { alcance, previa, premissasAgora, registrosAgora, ...sugestoesMovidas(comData, tipos) };
      } catch (e) {
        nadaMudou(mensagemDeFalha(e, 'Não foi possível preparar o Refazer. Nada foi alterado. Tente de novo.'));
        return;
      }

      // ---- 2. a pergunta, com o que se perde e o resultado previsto ----
      const { alcance, previa, movidas, incertas } = plano;
      const n = alcance.sugestoes.length;
      const { pior } = previa.saldo;
      const listar = (lista: SugestaoMovida[], linha: (m: SugestaoMovida) => string) => (
        <ul>
          {lista.slice(0, MOVIDAS_A_VISTA).map((m) => <li key={m.id}>{linha(m)}</li>)}
          {lista.length > MOVIDAS_A_VISTA && <li>… e mais {lista.length - MOVIDAS_A_VISTA}.</li>}
        </ul>
      );
      const ok = await confirmar({
        titulo: pior ? `O resultado previsto para ${alvo} é pior. Refazer mesmo assim?`
          : `Refazer ${plural(n, 'sugestão pendente', 'sugestões pendentes')} de ${alvo}?`,
        texto: <>
          <p>
            {n === 1 ? 'Ela sai' : 'Elas saem'} do calendário e o Gerar sugere de novo, já com a regra nova
            {' '}({alcance.porTipo.map((t) => `${t.tipoNome}: ${t.quantidade} a partir de ${formatarDataCurta(t.desde)}`).join('; ')}).
            {' '}Nada que está confirmado, lançado à mão ou descartado é alterado.
          </p>
          {movidas.length > 0 && <>
            <p><strong>{plural(movidas.length, 'sugestão que você mudou de dia volta', 'sugestões que você mudou de dia voltam')} para a data calculada:</strong></p>
            {listar(movidas, (m) => `${m.tipoNome}: está em ${formatarDataCurta(m.data)}; o Gerar tinha calculado ${formatarDataCurta(m.calculada!)}.`)}
          </>}
          {incertas.length > 0 && <>
            <p>
              Em {plural(incertas.length, 'sugestão', 'sugestões')} não dá para saber se a data foi escolhida à mão (a descrição foi reescrita).
              {' '}{incertas.length === 1 ? 'Ela também é refeita:' : 'Elas também são refeitas:'}
            </p>
            {listar(incertas, (m) => `${m.tipoNome} em ${formatarDataCurta(m.data)}.`)}
          </>}
          <p><strong>Resultado previsto:</strong></p>
          <ul>{linhasDoSaldo(previa.saldo).map((l) => <li key={l}>{l}</li>)}</ul>
          {pior && (
            <p className="erro">
              Atenção: pelo previsto, {alvo} fica pior do que está (mais alertas obrigatórios ou menos sessões).
              Para deixar tudo como está, cancele e toque em “Manter como está”.
            </p>
          )}
        </>,
        acao: pior ? 'Refazer mesmo assim' : `Refazer ${plural(n, 'sugestão', 'sugestões')}`,
      });
      if (!ok) return;

      // ---- 3. aplicar ----
      const ondeGerar = alvo === ano ? `toque em “Gerar ${alvo}”` : `vá para ${alvo} (setas no alto da tela) e toque em “Gerar ${alvo}”`;
      const comoRetomar = `Para retomar, ${ondeGerar}: ele recria o que falta e nada é duplicado. Sem internet, espere a conexão voltar.`;
      let removidas: string[];
      try {
        removidas = await comRede(() => removerSugestoesPendentes(alcance.sugestoes));
      } catch {
        // parte das sugestões pode ter saído e o Gerar não rodou (auditoria 8: a mensagem antiga dizia só "tente de novo")
        filaMudou();
        await Promise.all([recarregar(), carregarResumo()]).catch(() => {});
        setRetornoRefazer({ ano: alvo, tipo: 'erro', linhas: [
          `O Refazer de ${alvo} parou no meio: parte das sugestões já pode ter saído do calendário e o Gerar ainda não rodou. O ano pode ter ficado incompleto.`,
          comoRetomar,
        ] });
        return;
      }
      filaMudou();
      const novas = await gerarAno(alvo, true);
      if (novas === null) {
        setErroGerar('');
        setRetornoRefazer({ ano: alvo, tipo: 'erro', linhas: [
          `${plural(removidas.length, 'sugestão saiu', 'sugestões saíram')} do calendário, mas o Gerar de ${alvo} não terminou. O ano pode ter ficado incompleto.`,
          comoRetomar,
        ] });
        return;
      }

      // ---- 4. o saldo de verdade ----
      const outras = n - removidas.length;
      const linhas = [
        `Refazer de ${alvo} concluído: ${plural(removidas.length, 'sugestão saiu', 'sugestões saíram')} e o Gerar criou ${plural(novas, 'sessão', 'sessões')}.`,
        ...(outras > 0 ? [`${plural(outras, 'já tinha sido decidida ou alterada por outra pessoa e ficou', 'já tinham sido decididas ou alteradas por outra pessoa e ficaram')} como ${outras === 1 ? 'estava' : 'estavam'}.`] : []),
      ];
      try {
        const [premissasDepois, registrosDepois] = await comRede(() => Promise.all([
          listarPremissas(), listarRegistros(`${alvo - 1}-01-01`, `${alvo + 1}-12-31`),
        ]));
        const saldo = saldoDoRefazer({
          ano: alvo, tipos, tiposRefeitos: alcance.porTipo.map((t) => t.tipoId),
          antes: contarAno({ ano: alvo, tipos, premissas: plano.premissasAgora, registros: plano.registrosAgora }),
          depois: contarAno({ ano: alvo, tipos, premissas: premissasDepois, registros: registrosDepois }),
        });
        linhas.push(...linhasDoSaldo(saldo));
        if (saldo.pior) linhas.push(`${alvo} ficou com mais alertas obrigatórios ou menos sessões do que tinha.`);
        if (saldo.obrigatoriosDepois + saldo.preferenciasDepois > 0) linhas.push(`Os alertas que ficaram estão em Alertas de ${alvo}.`);
      } catch {
        linhas.push(`Não foi possível conferir o saldo agora. Veja os Alertas de ${alvo}.`);
      }
      setRetornoRefazer({ ano: alvo, tipo: 'ok', linhas });
      resolverAno(alvo);
    } finally {
      setRefazendo(null);
    }
  }

  // sem internet o Gerar nem começa: com o token vencido ele esperaria ~25 s para falhar
  const pedirGerar = () => { if (navigator.onLine) gerarAno(ano); else { setResultado(null); setErroGerar(SEM_CONEXAO); } };
  const res = resultado?.ano === ano ? resultado : null;
  const temGerado = !!resumo && resumo.total > 0;
  const ocupado = refazendo !== null || gerando || excluindo;
  // decisão pendente de outro ano (a pessoa trocou de ano com o painel aberto): fica um lembrete com o caminho de volta
  const pendenteEmOutroAno = pendencia?.anos && pendencia.ano !== ano ? pendencia : null;

  return (
    <section>
      {dialogo}
      {dialogoSuspender}
      <header className="cabecalho">
        <h1>Premissas</h1>
        <div className="ano-nav">
          <button type="button" className="fantasma pequeno icone" onClick={() => mudarAno(-1)} aria-label="Ano anterior"><ChevronLeft aria-hidden /></button>
          <strong>{ano}</strong>
          <button type="button" className="fantasma pequeno icone" onClick={() => mudarAno(1)} aria-label="Próximo ano"><ChevronRight aria-hidden /></button>
        </div>
      </header>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <AvisoOffline desde={offlineDesde} />
      {carregandoInicial ? <p className="carregando">Carregando…</p> : (
        <>
          {avisoRegra && <p className="ok" role="status">{avisoRegra} {REGRA_SO_VALE_PARA_O_NOVO}</p>}
          {retornoRefazer && (
            <div className={`cartao retorno-refazer ${retornoRefazer.tipo === 'erro' ? 'falhou' : 'feito'}`} role={retornoRefazer.tipo === 'erro' ? 'alert' : 'status'}>
              {retornoRefazer.linhas.map((l, i) => (i === 0 ? <p key={l}><strong>{l}</strong></p> : <p key={l}>{l}</p>))}
              <button type="button" className="link" onClick={() => setRetornoRefazer(null)}>Fechar</button>
            </div>
          )}
          {erroRefazer && !blocos.some((b) => b.impacto.ano === erroRefazer.ano) && <p className="erro" role="alert">{erroRefazer.texto}</p>}
          {pendenteEmOutroAno && (
            <p className="aviso" role="status">
              <span>Falta decidir o que fazer com a regra mudada em {anosPorExtenso(pendenteEmOutroAno.anos ?? [])}.</span>
              <button type="button" onClick={() => setAno(pendenteEmOutroAno.ano)}>Ver o impacto</button>
            </p>
          )}
          {blocos.length > 0 && regraPendente && (
            <ImpactoDaRegra blocos={blocos} regra={regraPendente.descricao} ocupado={ocupado} refazendo={refazendo} erro={erroRefazer}
              aoManter={resolverAno} aoRefazer={refazer} />
          )}
          <div className="cartao">
            <h2>Gerar {ano}</h2>
            <p className="sutil">Cria as sessões do ano pelas premissas, mais luas, feriados, datas comemorativas e aniversários. Escalas, Escalas Anuais e Transmissões já nascem confirmadas; as outras ficam a confirmar. A Transmissão que cai num dia de Escala também fica a confirmar: ao confirmar, as duas viram uma sessão só. Pode rodar de novo: nada é duplicado e o que você confirmou, moveu ou descartou não muda. {REGRA_SO_VALE_PARA_O_NOVO}</p>
            {temGerado && (
              <p className="sutil">Já gerado em {ano}: {resumo.sessoes} sessões ({resumo.confirmadas} confirmadas) e {resumo.informacoes} informações.</p>
            )}
            {/* banco exigindo versão maior: a faixa do topo do app já avisa e tem o Atualizar; aqui só a consequência */}
            {versaoVelha && (
              <p className="sutil">
                {motivoDoBloqueio === 'banco' ? 'O Gerar fica bloqueado até o banco receber a atualização.' : 'O Gerar fica bloqueado até o app ser atualizado.'}
              </p>
            )}
            {desatualizado && !versaoVelha && (
              <p className="faixa versao-exigida" role="alert">
                <span>Há uma versão nova do app. Atualize para continuar; até lá, o Gerar fica bloqueado.</span>
                <button type="button" className="pequeno" onClick={() => atualizarERecarregar()}>Atualizar</button>
              </p>
            )}
            <div className="grupo-botoes">
              <button type="button" onClick={pedirGerar} disabled={ocupado || desatualizado}>{gerando ? 'Gerando…' : `Gerar ${ano}`}</button>
              {temGerado && (
                <button type="button" className="perigo" onClick={excluirAno} disabled={ocupado}>
                  <Trash2 aria-hidden />{excluindo ? 'Excluindo…' : `Excluir ${ano}`}
                </button>
              )}
            </div>
            {erroGerar && <p className="erro" role="alert">{erroGerar}</p>}
            {aviso && <p className="ok" role="status">{aviso}</p>}
            {res && (
              <>
                <p>
                  {res.novas} sessões criadas ({res.confirmadas} já confirmadas, {res.novas - res.confirmadas} a confirmar) · {res.novasInfos} informações adicionadas.
                  {res.novas > 0 && <>{' '}<Link to="/registrar">Revisar pendentes</Link></>}
                </p>
                {res.avisos.map((a, i) => <p key={`${i}:${a}`} className="aviso" role="status"><span>{a}</span></p>)}
                {res.naoSugeridas.length > 0 && (
                  <>
                    <h3>Não foi possível sugerir</h3>
                    <ListaAlertas alertas={res.naoSugeridas} registros={porId} />
                  </>
                )}
              </>
            )}
          </div>
          {alertas.length === 0 ? <>
            <h2>Alertas de {ano}</h2>
            {avisoMover}
            <p className="vazio">Nenhum alerta em {ano}.</p>
          </> : (
            // fechado quando só há preferências, para a lista de premissas não ficar lá embaixo
            <details key={`${ano}:${obrig > 0}`} className="alertas-ano" open={obrig > 0}>
              <summary>
                <h2>Alertas de {ano} <span className="sutil num">({alertas.length})</span></h2>
                <span className="resumo-alertas">
                  <span><CircleAlert aria-hidden size={16} color="var(--erro)" /> {obrig} {obrig === 1 ? 'obrigatório' : 'obrigatórios'}</span>
                  <span><TriangleAlert aria-hidden size={16} color="var(--atencao)" /> {alertas.length - obrig} {alertas.length - obrig === 1 ? 'preferência' : 'preferências'}</span>
                </span>
              </summary>
              {erroSuspender && <p className="erro" role="alert">{erroSuspender}</p>}
              {avisoMover}
              {grupos.map(({ p, lista }) => (
                <div key={p.id} className="grupo-tipo">
                  <h3>{p.descricao}</h3>
                  <ListaAlertas alertas={lista} aoSuspender={aoSuspender} registros={porId} sugerir={sugerir} />
                </div>
              ))}
            </details>
          )}
          <div className="titulo-secao">
            <h2>Premissas cadastradas</h2>
            <button type="button" onClick={() => navegar('/premissas/nova')}><Plus aria-hidden /> Nova premissa</button>
          </div>
          {porTipo.map((g) => (
            <div key={g.chave} className="grupo-tipo">
              <h3>{g.nome}</h3>
              <div className="lista-linhas">
              {g.lista.map((p) => {
                const ativa = otimista[p.id] ?? p.ativa;
                const retorno = retornoLinha?.id === p.id ? retornoLinha : null;
                return (
                  <div key={p.id} className="linha-premissa" data-premissa={p.id}>
                    <div className={`premissa${ativa ? '' : ' inativa'}`}>
                      <label className="alvo-toque">
                        <input type="checkbox" role="switch" className="interruptor" checked={ativa} aria-label={p.descricao}
                          aria-busy={p.id in otimista} onChange={(e) => alternar(p.id, e.target.checked)} />
                      </label>
                      {/* o resto da linha abre a edição; o interruptor fica de fora, como controle próprio */}
                      <Link className="abrir-premissa" to={`/premissas/${p.id}`} aria-label={`Editar ${p.descricao}`}>
                        <span className="descricao">{p.descricao}
                          <small>
                            <span className={`etiqueta ${p.forca}`}>{NOMES_FORCA[p.forca]}</span>
                            {nomeDoModelo(p.modelo)}
                          </small>
                        </span>
                        <ChevronRight aria-hidden className="chevron" />
                      </Link>
                    </div>
                    {/* o retorno do interruptor aparece aqui, junto da linha tocada, e não lá no alto da lista */}
                    {retorno && (
                      <p className={`retorno-linha ${retorno.tipo === 'erro' ? 'erro' : 'ok'}`} role={retorno.tipo === 'erro' ? 'alert' : 'status'}>
                        {retorno.texto}{retorno.tipo === 'ok' && ` ${REGRA_SO_VALE_PARA_O_NOVO}`}
                        {retorno.tipo === 'impacto' && blocos.length > 0 && <>{' '}<button type="button" className="link" onClick={verImpacto}>Ver o impacto</button></>}
                      </p>
                    )}
                  </div>
                );
              })}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
