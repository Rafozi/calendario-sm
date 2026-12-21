import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { atualizarPremissa, criarPremissa, excluirPremissa } from '../../dados/premissas';
import { anoDePlanejamento } from '../../dominio/datas';
import {
  MODELO_INFO, ehModeloConhecido, exigeTipoAlvo, gravarCampo, lerCampo, proximaOrdem, rascunhoNovo, validarRascunho,
  type RascunhoPremissa,
} from '../../dominio/motor/formulario';
import { MODELOS, NOMES_FORCA, type Forca } from '../../dominio/motor/tipos';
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
  const { premissas, tipos, registros, carregando, erro, offlineDesde } = useContextoAnos(anos);
  const [r, setR] = useState<RascunhoPremissa | null>(null);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState('');
  const [carregouUmaVez, setCarregouUmaVez] = useState(false);

  const original = id ? premissas.find((p) => p.id === id) : undefined;

  // Em edição, o rascunho começa uma vez a partir da premissa carregada (não volta a cada recarga).
  useEffect(() => {
    if (!carregando) setCarregouUmaVez(true);
    if (id && !r && original) {
      const { id: _id, ordem: _ordem, ...resto } = original;
      setR(resto);
    }
  }, [id, r, original, carregando]);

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
      if (id && original) await comRede(() => atualizarPremissa(id, r, original.ordem));
      else await comRede(() => criarPremissa(r, proximaOrdem(premissas)));
      avisar(id ? 'Premissa salva.' : 'Premissa criada.');
      navegar('/premissas');
    } catch (e) {
      setErroSalvar(mensagemDeFalha(e, 'Não foi possível salvar. Tente de novo.'));
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!id) return;
    const ok = await confirmar({
      titulo: 'Excluir esta premissa?',
      texto: 'Os registros que ela já gerou continuam no calendário. Não dá para desfazer; para só parar de usar, desligue a premissa.',
      acao: 'Excluir premissa',
    });
    if (!ok) return;
    setErroSalvar('');
    try { await comRede(() => excluirPremissa(id)); avisar('Premissa excluída.'); navegar('/premissas'); }
    catch (e) { setErroSalvar(mensagemDeFalha(e, 'Não foi possível excluir. Tente de novo.')); }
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

  const titulo = <>{dialogo}<Voltar para="/premissas" /><h1>{id ? 'Editar premissa' : 'Nova premissa'}</h1><AvisoOffline desde={offlineDesde} /></>;

  if (erro) return <section>{titulo}<p className="erro">{erro}</p><Link to="/premissas">Voltar</Link></section>;
  if (id && !r) {
    if (carregando || !carregouUmaVez) return <section>{titulo}<p className="carregando">Carregando…</p></section>;
    return <section>{titulo}<p>Premissa não encontrada.</p><Link to="/premissas">Voltar</Link></section>;
  }

  if (!r) {
    return (
      <section>
        {titulo}
        <p>Escolha o modelo da premissa:</p>
        <div className="modelos">
          {MODELOS.map((m) => (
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
  // "Uma sessão por dia" é parâmetro editável como as outras (ativa, força, descrição), mas não se exclui:
  // o banco também recusa a exclusão. Para parar de usar, desliga-se.
  const semExcluir = (r.modelo as string) === 'uma_sessao_por_dia';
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
        <div className="acoes-form">
          <button disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" className="secundario" onClick={() => navegar('/premissas')}>Cancelar</button>
          {id && !semExcluir && <button type="button" className="perigo empurra" onClick={excluir}>Excluir</button>}
        </div>
      </form>
    </section>
  );
}
