import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, ChevronLeft, ChevronRight, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { listarAniversarios } from '../../dados/cadastros';
import { aplicarConversoes } from '../../dados/conversoes';
import { excluirGeracaoDoAno, gravarSugestoes, listarChavesGeracao, resumoGeracaoDoAno, type ResumoGeracao } from '../../dados/geracao';
import {
  ConflitoPremissa, PremissaInexistente, definirAtiva, listarPremissas, versaoDaPremissa, type PremissaLida,
} from '../../dados/premissas';
import { removerSugestoesPendentes } from '../../dados/refazer';
import { gravarInformacoes, listarRegistros } from '../../dados/registros';
import { informacoesDoAno } from '../../dominio/calculadoras/informacoesDoAno';
import { anoDePlanejamento } from '../../dominio/datas';
import {
  REGRA_SO_VALE_PARA_O_NOVO, anoJaGerado, impactoDaMudanca, premissasAntes, semImpacto,
  type Impacto, type RegistroAfetado,
} from '../../dominio/impacto';
import { gerar } from '../../dominio/motor/gerar';
import { ehModeloConhecido, nomeDoModelo } from '../../dominio/motor/formulario';
import { atualizarERecarregar } from '../atualizarApp';
import { appEstaDesatualizado, conferirVersao, useAppDesatualizado, useMotivoDoBloqueio } from '../useVersaoMinima';
import { NOMES_FORCA, type Alerta, type Premissa } from '../../dominio/motor/tipos';
import { validar } from '../../dominio/motor/validar';
import { useConfirmacao } from '../componentes/Confirmacao';
import { filaMudou } from '../componentes/filaPendentes';
import ListaAlertas, { type PedidoSuspender } from '../componentes/ListaAlertas';
import { useSuspender } from '../componentes/Suspender';
import { plural } from '../../dominio/plural';
import { useContextoAnos } from '../useContextoAnos';
import AvisoOffline from '../componentes/AvisoOffline';
import ImpactoDaRegra from '../componentes/ImpactoDaRegra';
import { SEM_CONEXAO, comRede, mensagemDeFalha } from '../erroDeRede';

/**
 * Uma regra que acabou de mudar (salva no formulário, ou ligada/desligada na lista): `antes` é a premissa como era,
 * ou null se acabou de ser criada. A lista confere o que a mudança causa nos registros já gerados do `ano`.
 */
export interface MudancaDeRegra { ano: number; id: string; antes: Premissa | null }

const mudancaDaNavegacao = (estado: unknown): MudancaDeRegra | null => {
  const m = (estado as { mudanca?: MudancaDeRegra } | null)?.mudanca;
  return m && Number.isFinite(m.ano) && typeof m.id === 'string' ? m : null;
};

const FALHA_NO_MEIO = 'O ano pode ter ficado incompleto. Toque em Gerar de novo: nada é duplicado.';

export default function Premissas() {
  const navegar = useNavigate();
  const local = useLocation();
  // vindo do formulário depois de salvar: abre no ano que a pessoa estava vendo lá
  const [ano, setAno] = useState(() => mudancaDaNavegacao(local.state)?.ano ?? anoDePlanejamento());
  const [dialogo, confirmar] = useConfirmacao();
  const anos = useMemo(() => [ano], [ano]);
  const { premissas, tipos, registros, carregando, erro, recarregar, offlineDesde, doServidor } = useContextoAnos(anos);
  const [erroSalvar, setErroSalvar] = useState('');
  const [gerando, setGerando] = useState(false);
  const [erroGerar, setErroGerar] = useState('');
  const [resultado, setResultado] = useState<{
    ano: number; novas: number; confirmadas: number; novasInfos: number; naoSugeridas: Alerta[]; avisos: string[];
  } | null>(null);
  const [resumo, setResumo] = useState<ResumoGeracao | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [aviso, setAviso] = useState('');
  // regra que mudou e ainda não foi conferida contra os registros do ano (espera os dados de agora do servidor)
  const [mudanca, setMudanca] = useState<MudancaDeRegra | null>(() => mudancaDaNavegacao(local.state));
  const [impacto, setImpacto] = useState<{ impacto: Impacto; regra: string } | null>(null);
  const [avisoRegra, setAvisoRegra] = useState('');
  const [refazendo, setRefazendo] = useState(false);
  const [erroRefazer, setErroRefazer] = useState('');
  const [dialogoSuspender, suspender] = useSuspender(() => recarregar());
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

  const carregarResumo = useCallback(async () => {
    try { setResumo(await comRede(() => resumoGeracaoDoAno(ano))); } catch { setResumo(null); }
  }, [ano]);
  useEffect(() => { setResumo(null); setAviso(''); carregarResumo(); }, [carregarResumo]);

  // a mudança que veio do formulário vale uma vez: voltar a esta tela (ou recarregar) não a confere de novo
  useEffect(() => {
    if (mudancaDaNavegacao(local.state)) navegar('.', { replace: true, state: null });
  }, [local.state, navegar]);

  // Regra mudada num ano já gerado: com as premissas e os registros de agora, quem passa a ter alerta com ela?
  // O resultado fica guardado como estava na hora da mudança (não se refaz sozinho a cada recarga).
  useEffect(() => {
    if (!mudanca || !doServidor) return;
    setMudanca(null);
    const agora = premissas.find((p) => p.id === mudanca.id);
    if (mudanca.ano !== ano || !agora || !anoJaGerado(registros, ano)) return;
    const i = impactoDaMudanca({ ano, tipos, registros, antes: premissasAntes(premissas, mudanca.id, mudanca.antes), depois: premissas });
    setErroRefazer('');
    if (semImpacto(i)) { setImpacto(null); setAvisoRegra(`Regra salva. Nenhum registro de ${ano} entra em conflito com ela.`); }
    else { setAvisoRegra(''); setImpacto({ impacto: i, regra: agora.descricao }); }
  }, [mudanca, doServidor, premissas, registros, tipos, ano]);

  const mudarAno = (passo: number) => {
    setMudanca(null); setImpacto(null); setAvisoRegra(''); setErroRefazer('');
    setAno((a) => a + passo);
  };

  const alertas = useMemo(() => validar({ ano, premissas, tipos, registros }), [ano, premissas, tipos, registros]);
  const obrig = alertas.filter((a) => a.forca === 'obrigatoria').length;
  const grupos = premissas
    .map((p) => ({ p, lista: alertas.filter((a) => a.premissaId === p.id) }))
    .filter((g) => g.lista.length > 0);
  const porTipo = useMemo(() => {
    const mapa = new Map<string, Premissa[]>();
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

  async function alternar(p: PremissaLida, ativa: boolean) {
    setErroSalvar(''); setAvisoRegra(''); setImpacto(null);
    try {
      // só grava com os dados do servidor na tela: a cópia do aparelho não tem a versão de agora
      if (!doServidor) {
        await comRede(() => recarregar());
        setErroSalvar('A lista estava desatualizada e foi recarregada. Confira e tente de novo.');
        return;
      }
      await comRede(() => definirAtiva(p.id, ativa, versaoDaPremissa(p)));
      const { atualizado_em: _versao, ...antes } = p;
      setMudanca({ ano, id: p.id, antes });
      await recarregar();
    } catch (e) {
      if (e instanceof ConflitoPremissa || e instanceof PremissaInexistente) {
        setErroSalvar(e instanceof ConflitoPremissa
          ? 'Esta premissa foi alterada por outra pessoa. A lista foi atualizada: confira e tente de novo.'
          : 'Esta premissa foi excluída por outra pessoa. A lista foi atualizada.');
        await recarregar();
      } else setErroSalvar(mensagemDeFalha(e, 'Não foi possível salvar. Tente de novo.'));
    }
  }

  /** Devolve true se o Gerar foi até o fim. `jaGravou`: quem chamou já mexeu no ano (refazer sugestões). */
  async function gerarAno(jaGravou = false): Promise<boolean> {
    if (desatualizado) { if (jaGravou) setErroGerar(FALHA_NO_MEIO); return false; }
    setGerando(true); setErroGerar(''); setResultado(null);
    // O Gerar são várias gravações seguidas feitas daqui. Se uma falha depois de outra ter gravado, o ano fica pela
    // metade; gerar de novo completa o que faltou (auditoria 7, M3).
    let gravou = jaGravou;
    try {
      await conferirVersao();
      if (appEstaDesatualizado()) { if (jaGravou) setErroGerar(FALHA_NO_MEIO); return false; } // o aviso aparece pelo useAppDesatualizado
      const [anivs, chaves] = await Promise.all([listarAniversarios(), listarChavesGeracao(ano)]);
      const infos = informacoesDoAno(ano, anivs);
      gravou = true;
      const novasInfos = await gravarInformacoes(infos, tipos);
      // registros e premissas buscados agora, não os de quando a tela abriu: outro editor pode ter mexido
      const [premissasAgora, registrosAgora] = await Promise.all([
        listarPremissas(), listarRegistros(`${ano - 1}-01-01`, `${ano + 1}-12-31`),
      ]);
      if (premissasAgora.some((p) => !ehModeloConhecido(p.modelo))) {
        await recarregar();
        if (jaGravou) setErroGerar(FALHA_NO_MEIO);
        return false;
      }
      const r = gerar({ ano, premissas: premissasAgora, tipos, registros: registrosAgora }, chaves);
      // antes das sugestões: a Sessão de Escala já registrada no sábado da Transmissão vira a Transmissão (um dia, uma sessão)
      const convertidas = await aplicarConversoes(r.conversoes);
      const novas = await gravarSugestoes(r.sugestoes);
      filaMudou();
      await Promise.all([recarregar(), carregarResumo()]);
      setAviso(convertidas === 0 ? '' : convertidas === 1
        ? 'Uma Sessão de Escala que já estava no sábado da Transmissão virou a Transmissão da Assistência.'
        : `${convertidas} Sessões de Escala que já estavam no sábado da Transmissão viraram Transmissão da Assistência.`);
      setResultado({ ano, novas, novasInfos, naoSugeridas: r.naoSugeridas,
        // avisos do motor (ex.: sessão que não foi criada por estar perto da primeira do ano seguinte)
        avisos: (r as { avisos?: string[] }).avisos ?? [],
        confirmadas: r.sugestoes.filter((x) => x.status === 'confirmado').length });
      return true;
    } catch (e) {
      setErroGerar(gravou ? FALHA_NO_MEIO : mensagemDeFalha(e, 'Não foi possível gerar. Tente de novo.'));
      if (gravou) { filaMudou(); await Promise.all([recarregar(), carregarResumo()]).catch(() => {}); }
      return false;
    } finally {
      setGerando(false);
    }
  }

  async function excluirAno() {
    if (!resumo) return;
    const total = resumo.sessoes + resumo.informacoes;
    const ok = await confirmar({
      titulo: `Excluir o que o Gerar criou em ${ano}?`,
      texto: <>
        <p>{plural(resumo.sessoes, 'sessão', 'sessões')} ({plural(resumo.confirmadas, 'confirmada')}) e {plural(resumo.informacoes, 'informação', 'informações')}.</p>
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
      setImpacto(null); setAvisoRegra('');
      setAviso(`${n} registros de ${ano} excluídos. Você pode gerar de novo quando quiser.`);
    } catch (e) {
      setErroGerar(mensagemDeFalha(e, 'Não foi possível excluir. Tente de novo.'));
    } finally {
      setExcluindo(false);
    }
  }

  /**
   * "Refazer as sugestões pendentes": remove as sugestões afetadas que continuam pendentes (as que outra pessoa
   * acabou de confirmar ou mexer ficam) e roda o Gerar do ano, que as sugere de novo com a regra nova.
   * Registros confirmados e lançados à mão não são tocados.
   */
  async function refazer(sugestoes: RegistroAfetado[], ficam: number) {
    const n = sugestoes.length;
    const ok = await confirmar({
      titulo: `Refazer ${plural(n, 'sugestão pendente', 'sugestões pendentes')} de ${ano}?`,
      texto: <>
        <p>{n === 1 ? 'Ela sai' : 'Elas saem'} do calendário e o Gerar sugere de novo, já com a regra nova.</p>
        <p>{ficam === 0 ? 'Nenhum registro confirmado é alterado.'
          : `${plural(ficam, 'registro confirmado ou lançado à mão fica', 'registros confirmados ou lançados à mão ficam')} como ${ficam === 1 ? 'está' : 'estão'}.`}</p>
      </>,
      acao: `Refazer ${plural(n, 'sugestão', 'sugestões')}`,
    });
    if (!ok) return;
    setRefazendo(true); setErroRefazer(''); setAvisoRegra('');
    try {
      await conferirVersao();
      if (desatualizado || appEstaDesatualizado()) { setErroRefazer('O Gerar está bloqueado (veja o aviso no topo da tela). Nada foi alterado.'); return; }
      const removidas = await comRede(() => removerSugestoesPendentes(sugestoes));
      filaMudou();
      const gerou = await gerarAno(true);
      setImpacto(null);
      if (!gerou) return; // o cartão Gerar diz o que houve
      const outras = n - removidas.length;
      setAvisoRegra(`${plural(removidas.length, 'sugestão refeita', 'sugestões refeitas')} com a regra nova.`
        + (outras > 0 ? ` ${plural(outras, 'já tinha sido decidida ou alterada por outra pessoa e ficou', 'já tinham sido decididas ou alteradas por outra pessoa e ficaram')} como ${outras === 1 ? 'estava' : 'estavam'}.` : ''));
    } catch (e) {
      setErroRefazer(mensagemDeFalha(e, 'Não foi possível refazer as sugestões. Tente de novo.'));
    } finally {
      setRefazendo(false);
    }
  }

  // sem internet o Gerar nem começa: com o token vencido ele esperaria ~25 s para falhar
  const pedirGerar = () => { if (navigator.onLine) gerarAno(); else { setResultado(null); setErroGerar(SEM_CONEXAO); } };
  const res = resultado?.ano === ano ? resultado : null;
  const temGerado = !!resumo && resumo.sessoes + resumo.informacoes > 0;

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
      {carregando ? <p className="carregando">Carregando…</p> : (
        <>
          {avisoRegra && <p className="ok" role="status">{avisoRegra} {REGRA_SO_VALE_PARA_O_NOVO}</p>}
          {impacto && impacto.impacto.ano === ano && (
            <ImpactoDaRegra impacto={impacto.impacto} regra={impacto.regra} ocupado={refazendo || gerando || excluindo} erro={erroRefazer}
              aoManter={() => { setImpacto(null); setErroRefazer(''); }} aoRefazer={refazer} />
          )}
          <div className="cartao">
            <h2>Gerar {ano}</h2>
            <p className="sutil">Cria as sessões do ano pelas premissas, mais luas, feriados, datas comemorativas e aniversários. Escalas, Escalas Anuais e Transmissões já nascem confirmadas; as outras ficam a confirmar. Pode rodar de novo: nada é duplicado e o que você confirmou, moveu ou descartou não muda. {REGRA_SO_VALE_PARA_O_NOVO}</p>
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
              <button type="button" onClick={pedirGerar} disabled={gerando || excluindo || refazendo || desatualizado}>{gerando ? 'Gerando…' : `Gerar ${ano}`}</button>
              {temGerado && (
                <button type="button" className="perigo" onClick={excluirAno} disabled={gerando || excluindo || refazendo}>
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
              {grupos.map(({ p, lista }) => (
                <div key={p.id} className="grupo-tipo">
                  <h3>{p.descricao}</h3>
                  <ListaAlertas alertas={lista} aoSuspender={aoSuspender} registros={porId} />
                </div>
              ))}
            </details>
          )}
          <div className="titulo-secao">
            <h2>Premissas cadastradas</h2>
            <button type="button" onClick={() => navegar('/premissas/nova')}><Plus aria-hidden /> Nova premissa</button>
          </div>
          {erroSalvar && <p className="erro" role="alert">{erroSalvar}</p>}
          {porTipo.map((g) => (
            <div key={g.chave} className="grupo-tipo">
              <h3>{g.nome}</h3>
              <div className="lista-linhas">
              {g.lista.map((p) => (
                <div key={p.id} className={`premissa${p.ativa ? '' : ' inativa'}`}>
                  <label className="alvo-toque">
                    <input type="checkbox" role="switch" className="interruptor" checked={p.ativa} aria-label={p.descricao}
                      onChange={(e) => alternar(p, e.target.checked)} />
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
              ))}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
