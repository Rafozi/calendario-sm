import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ConflitoPremissa, PremissaInexistente, SOBRESCREVER, atualizarPremissa, criarPremissa, excluirPremissa, versaoDaPremissa,
  type PremissaLida, type VersaoPremissa,
} from '../../dados/premissas';
import { anoDePlanejamento } from '../../dominio/datas';
import {
  MODELO_INFO, MODELOS_SEM_EXCLUIR, MODELOS_UNICOS, ehModeloConhecido, exigeTipoAlvo, gravarCampo, lerCampo, proximaOrdem, rascunhoNovo, validarRascunho,
  type RascunhoPremissa,
} from '../../dominio/motor/formulario';
import { MODELOS, NOMES_FORCA, type Forca, type Premissa } from '../../dominio/motor/tipos';
import { validar } from '../../dominio/motor/validar';
import CampoPremissa from '../componentes/CampoPremissa';
import ListaAlertas from '../componentes/ListaAlertas';
import { useContextoAnos } from '../useContextoAnos';
import { plural } from '../../dominio/plural';
import { Voltar } from '../componentes/Voltar';
import { avisar } from '../componentes/Retorno';
import { useConfirmacao } from '../componentes/Confirmacao';
import AvisoOffline from '../componentes/AvisoOffline';
import { comRede, mensagemDeFalha } from '../erroDeRede';
import type { MudancaDeRegra } from './Premissas';

// A chave força um formulário novo ao ir de /premissas/:id para /premissas/nova.
export default function PremissaForm() {
  const { id } = useParams();
  return <Formulario key={id ?? 'nova'} id={id} />;
}

function Formulario({ id }: { id?: string }) {
  const navegar = useNavigate();
  const [ano, setAno] = useState(() => anoDePlanejamento());
  const [dialogo, confirmar] = useConfirmacao();
  const anos = useMemo(() => [ano], [ano]);
  const { premissas, tipos, registros, carregando, erro, offlineDesde, doServidor, recarregar } = useContextoAnos(anos);
  const [r, setR] = useState<RascunhoPremissa | null>(null);
  // a premissa como o servidor respondeu quando o rascunho foi preenchido: dela vêm a versão e a ordem que o Salvar usa
  const [lida, setLida] = useState<PremissaLida | null>(null);
  const [conflito, setConflito] = useState<null | 'alterado' | 'excluido'>(null);
  // "Continuar editando" depois do aviso de conflito: o próximo Salvar grava por cima, de propósito
  const [porCima, setPorCima] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState('');
  const [carregouUmaVez, setCarregouUmaVez] = useState(false);

  const original = id ? premissas.find((p) => p.id === id) : undefined;

  // Em edição, o rascunho é preenchido uma vez, e só com a resposta do servidor. A cópia guardada no aparelho aparece
  // antes de a rede responder e pode estar velha: partir dela faria o Salvar gravar o texto antigo por cima do banco e
  // religar uma regra desligada (auditoria 7, M1). Depois de preenchido, nenhuma resposta que chegue mexe no que a
  // pessoa está digitando; só o "Recarregar" do aviso de conflito esvazia o rascunho para preencher de novo.
  useEffect(() => {
    if (!carregando) setCarregouUmaVez(true);
    if (id && !r && original && doServidor) {
      setR(rascunhoDe(original));
      setLida(original);
    }
  }, [id, r, original, carregando, doServidor]);

  const idsTipos = useMemo(() => tipos.map((t) => t.id), [tipos]);
  // regra de uma versão mais nova do app: este app não sabe validá-la nem prever os alertas (as tabelas de modelos
  // não a conhecem, e a tela quebrava). Fica só o aviso "Esta regra é de uma versão mais nova do app", mais abaixo.
  const modeloConhecido = !r || ehModeloConhecido(r.modelo);
  const erros = useMemo(() => (r && modeloConhecido ? validarRascunho(r, idsTipos) : []), [r, idsTipos, modeloConhecido]);

  const previa = useMemo(() => {
    if (!r || !modeloConhecido || erros.length > 0) return null;
    return validar({ ano, premissas: [{ ...r, id: '__previa__', ordem: 0, ativa: true }], tipos, registros });
  }, [r, modeloConhecido, erros, ano, tipos, registros]);

  // registros por id, para os links da prévia dizerem a data ("Abrir qua, 06/01")
  const porId = useMemo(() => new Map(registros.map((x) => [x.id, x])), [registros]);

  function mudar(p: Partial<RascunhoPremissa>) {
    setR((x) => {
      if (!x) return x;
      const novo = { ...x, ...p };
      if (!exigeTipoAlvo(novo.modelo, novo.parametros)) novo.tipo_alvo_id = null;
      return novo;
    });
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!r) return;
    setTentou(true);
    if (erros.length > 0) return;
    setSalvando(true); setErroSalvar('');
    try {
      let mudanca: MudancaDeRegra;
      if (id) {
        // sem a premissa lida do servidor não há versão, e sem versão não grava
        if (!lida) return;
        const versao: VersaoPremissa = porCima ? SOBRESCREVER : versaoDaPremissa(lida);
        await comRede(() => atualizarPremissa(id, r, lida.ordem, versao));
        mudanca = { ano, id, antes: semVersao(lida) };
      } else {
        const criada = await comRede(() => criarPremissa(r, proximaOrdem(premissas)));
        mudanca = { ano, id: criada.id, antes: null };
      }
      avisar(id ? 'Premissa salva.' : 'Premissa criada.');
      // a lista confere se a regra nova cria alerta no que já foi gerado neste ano
      navegar('/premissas', { state: { mudanca } });
    } catch (e) {
      if (e instanceof ConflitoPremissa) setConflito('alterado');
      else if (e instanceof PremissaInexistente) setConflito('excluido');
      else setErroSalvar(mensagemDeFalha(e, 'Não foi possível salvar. Tente de novo.'));
    } finally {
      setSalvando(false);
    }
  }

  /** "Recarregar" do aviso de conflito: busca a premissa de novo e refaz o formulário com ela; o digitado se perde. */
  async function recarregarPremissa() {
    setConflito(null); setPorCima(false); setErroSalvar(''); setTentou(false);
    setR(null); setLida(null);
    await recarregar();
  }

  async function excluir() {
    if (!id || !lida) return;
    const ok = await confirmar({
      titulo: 'Excluir esta premissa?',
      texto: 'Os registros que ela já gerou continuam no calendário. Não dá para desfazer; para só parar de usar, desligue a premissa.',
      acao: 'Excluir premissa',
    });
    if (!ok) return;
    setErroSalvar('');
    try {
      await comRede(() => excluirPremissa(id, porCima ? SOBRESCREVER : versaoDaPremissa(lida)));
      avisar('Premissa excluída.'); navegar('/premissas');
    } catch (e) {
      if (e instanceof ConflitoPremissa) setConflito('alterado');
      else setErroSalvar(mensagemDeFalha(e, 'Não foi possível excluir. Tente de novo.'));
    }
  }

  // a descrição cresce com o texto: com 2 linhas fixas, as premissas iniciais (3 a 4 linhas) apareciam cortadas ao meio
  const campoDescricao = useRef<HTMLTextAreaElement>(null);
  const descricao = r?.descricao;
  useEffect(() => {
    const el = campoDescricao.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [descricao]);

  // Cancelar e Voltar perguntam antes de jogar fora o que foi mudado (como no formulário de registro)
  const base = id ? (lida ? rascunhoDe(lida) : null) : (r ? rascunhoNovo(r.modelo) : null);
  const sujo = !!r && !!base && emOrdem(r) !== emOrdem(base);
  const podeSair = async () => !sujo || confirmar({
    titulo: 'Descartar as alterações?',
    texto: 'O que você mudou neste formulário ainda não foi salvo.',
    acao: 'Descartar',
    desistir: 'Continuar editando',
  });
  const cancelar = async () => { if (await podeSair()) navegar('/premissas'); };

  const titulo = <>{dialogo}<Voltar para="/premissas" antes={podeSair} /><h1>{id ? 'Editar premissa' : 'Nova premissa'}</h1><AvisoOffline desde={offlineDesde} /></>;

  if (erro) return <section>{titulo}<p className="erro">{erro}</p><Link to="/premissas">Voltar</Link></section>;
  if (id && !r) {
    if (carregando || !carregouUmaVez) return <section>{titulo}<p className="carregando">Carregando…</p></section>;
    // sem a resposta do servidor (sem conexão): a cópia do aparelho aparece só para leitura, sem Salvar nem Excluir
    if (!doServidor) {
      return (
        <section>
          {titulo}
          {original && (
            <dl className="so-leitura">
              <dt>Descrição</dt><dd>{original.descricao}</dd>
              <dt>Força</dt><dd>{NOMES_FORCA[original.forca]}</dd>
              <dt>Ativa</dt><dd>{original.ativa ? 'Sim' : 'Não'}</dd>
            </dl>
          )}
          <p>Para editar, é preciso conexão: o formulário só abre com a versão mais recente da premissa.</p>
          <div className="grupo-botoes">
            <button type="button" onClick={() => { recarregar(); }}>Tentar de novo</button>
            <Link to="/premissas">Voltar</Link>
          </div>
        </section>
      );
    }
    return <section>{titulo}<p>Premissa não encontrada.</p><Link to="/premissas">Voltar</Link></section>;
  }

  if (!r) {
    return (
      <section>
        {titulo}
        <p>Escolha o modelo da premissa:</p>
        <div className="modelos">
          {MODELOS.filter((m) => !MODELOS_UNICOS.has(m)).map((m) => (
            <button type="button" key={m} className="secundario modelo" onClick={() => setR(rascunhoNovo(m))}>
              <strong>{MODELO_INFO[m].nome}</strong>
              <small>{MODELO_INFO[m].ajuda}</small>
            </button>
          ))}
        </div>
        <p><Link className="link-cancelar" to="/premissas">Cancelar</Link></p>
      </section>
    );
  }

  if (!ehModeloConhecido(r.modelo)) {
    return (
      <section>
        {titulo}
        <p>Esta regra é de uma versão mais nova do app. Atualize o app (feche e abra de novo) para vê-la e editá-la.</p>
        <p><Link to="/premissas">Voltar</Link></p>
      </section>
    );
  }
  const info = MODELO_INFO[r.modelo];
  // "Uma sessão por dia" e "Evento regional no mesmo dia" são parâmetros editáveis como as outras (ativa, força, descrição), mas não se exclui:
  // o banco também recusa a exclusão. Para parar de usar, desliga-se.
  const semExcluir = MODELOS_SEM_EXCLUIR.has(r.modelo);
  const tiposAlvo = tipos.filter((t) => t.categoria !== 'informacao');
  const soReserva = r.modelo === 'recorrencia_mensal' && r.parametros.apenasReservar === true;

  return (
    <section>
      {titulo}
      <p><strong>{info.nome}</strong><br /><small>{info.ajuda}</small></p>
      <form onSubmit={salvar}>
        <label>Descrição
          <textarea ref={campoDescricao} className="cresce-sozinha" aria-label="Descrição" rows={2} value={r.descricao} onChange={(e) => mudar({ descricao: e.target.value })} />
        </label>
        {exigeTipoAlvo(r.modelo, r.parametros) && (
          <label>Tipo de registro
            <select aria-label="Tipo de registro" value={r.tipo_alvo_id ?? ''}
              onChange={(e) => mudar({ tipo_alvo_id: e.target.value || null })}>
              <option value="">—</option>
              {tiposAlvo.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
        )}
        <fieldset className="campo-premissa">
          <legend>Força</legend>
          <div className="opcoes">
            {(['obrigatoria', 'preferencia', 'desejavel'] as Forca[]).map((f) => (
              <label key={f}>
                <input type="radio" name="forca" value={f} checked={r.forca === f} onChange={() => mudar({ forca: f })} />
                {NOMES_FORCA[f]}
              </label>
            ))}
          </div>
          <small>Obrigatória: alerta vermelho. Preferência: aviso amarelo. Desejável: o Gerar tenta atender, mas nunca vira aviso.</small>
        </fieldset>
        <label className="marcar">
          <input type="checkbox" role="switch" className="interruptor" checked={r.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} />
          Ativa
        </label>
        {info.campos.map((c) => (
          <CampoPremissa key={c.chave} campo={c} valor={lerCampo(r.parametros, c.chave)} tipos={tipos}
            aoMudar={(v) => mudar({ parametros: gravarCampo(r.parametros, c.chave, v) })} />
        ))}

        <div className="painel-alertas">
          <h2>Prévia em {ano}</h2>
          <div className="ano-nav">
            <button type="button" className="fantasma pequeno icone" onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior"><ChevronLeft aria-hidden /></button>
            <strong>{ano}</strong>
            <button type="button" className="fantasma pequeno icone" onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano"><ChevronRight aria-hidden /></button>
          </div>
          {carregando ? <p className="carregando">Carregando…</p> : !previa ? <p>Complete o formulário para ver a prévia.</p> : (
            <>
              <p>
                {previa.length === 0
                  ? `Esta premissa não geraria alertas em ${ano}.`
                  : `Esta premissa geraria ${plural(previa.length, 'alerta')} em ${ano}.`}
              </p>
              <ListaAlertas alertas={previa.slice(0, 10)} registros={porId} />
              {previa.length > 10 && <p>… e mais {previa.length - 10}.</p>}
            </>
          )}
          {soReserva && <p>Esta premissa só reserva datas ao gerar o ano.</p>}
        </div>

        {tentou && erros.length > 0 && (
          <ul className="erro">{erros.map((e) => <li key={e}>{e}</li>)}</ul>
        )}
        {erroSalvar && <p className="erro">{erroSalvar}</p>}
        {conflito === 'alterado' && (
          <div className="aviso" role="alert">
            <span>Esta premissa foi alterada por outra pessoa. Recarregue para ver como ficou; o que você mudou aqui não é gravado.</span>
            <button type="button" onClick={recarregarPremissa}>Recarregar</button>
            <button type="button" className="secundario" onClick={() => { setConflito(null); setPorCima(true); }}>Continuar editando</button>
          </div>
        )}
        {conflito === 'excluido' && (
          <div className="aviso" role="alert">
            <span>Esta premissa foi excluída por outra pessoa. Não há mais o que salvar aqui.</span>
            <button type="button" onClick={() => navegar('/premissas')}>Fechar</button>
          </div>
        )}
        {porCima && !conflito && (
          <p className="sutil" role="status">Você continuou editando: ao salvar, o que está aqui substitui o que a outra pessoa gravou.</p>
        )}
        <div className="acoes-form">
          <button disabled={salvando || conflito === 'excluido'}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" className="secundario" onClick={cancelar}>Cancelar</button>
          {id && !semExcluir && conflito !== 'excluido' && <button type="button" className="perigo empurra" onClick={excluir}>Excluir</button>}
        </div>
      </form>
    </section>
  );
}

/** A premissa sem o campo de versão, como o validador a usa. */
function semVersao(p: PremissaLida): Premissa {
  const { atualizado_em: _versao, ...resto } = p;
  return resto;
}

/** O que o formulário edita de uma premissa lida: tudo menos o id, a ordem e a versão. */
function rascunhoDe(p: PremissaLida): RascunhoPremissa {
  const { id: _id, ordem: _ordem, atualizado_em: _versao, ...resto } = p;
  return resto;
}

/** O valor como texto, com as chaves em ordem: para comparar o rascunho com o que foi lido. */
function emOrdem(v: unknown): string {
  return JSON.stringify(v, (_chave, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
}
