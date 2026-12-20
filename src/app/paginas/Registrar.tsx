import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { listarTipos } from '../../dados/cadastros';
import {
  ConflitoEdicao, atualizarRegistro, buscarRegistro, criarRegistro, excluirRegistro, type DadosRegistro,
} from '../../dados/registros';
import { deISO, hojeBrasil } from '../../dominio/datas';
import { alertasDaMudanca } from '../../dominio/motor/validar';
import type { TipoRegistro } from '../../dominio/tipos';
import PainelAlertas from '../componentes/PainelAlertas';
import { useContextoAnos } from '../useContextoAnos';
import { Voltar } from '../componentes/Voltar';
import { avisar } from '../componentes/Retorno';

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
  const [d, setD] = useState<DadosRegistro>(VAZIO(params.get('data') ?? hojeBrasil()));
  const [versao, setVersao] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [conflito, setConflito] = useState(false);
  const [salvando, setSalvando] = useState(false);
  // data com que o registro foi aberto: se a edição mudar o ano, o ano antigo também é validado
  const [dataOriginal, setDataOriginal] = useState<string | null>(null);

  useEffect(() => {
    listarTipos().then(setTipos).catch(() => setErro('Não foi possível carregar os tipos.'));
    if (id) buscarRegistro(id).then((r) => {
      setD({ tipo_id: r.tipo_id, data: r.data, hora: r.hora, titulo: r.titulo, descricao: r.descricao, status: r.status });
      setVersao(r.atualizado_em);
      setDataOriginal(r.data);
    }).catch(() => setErro('Registro não encontrado.'));
  }, [id]);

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

  async function salvar(sobrescrever = false) {
    setSalvando(true); setErro(''); setConflito(false);
    const dados = { ...d, titulo: d.titulo.trim(), descricao: d.descricao?.trim() || null,
      status: tipo?.categoria === 'informacao' ? null : (d.status ?? 'confirmado') };
    try {
      if (id) await atualizarRegistro(id, dados, sobrescrever ? null : versao);
      else await criarRegistro(dados);
      avisar(id ? 'Registro salvo.' : 'Registro criado.');
      voltar();
    } catch (e) {
      if (e instanceof ConflitoEdicao) setConflito(true);
      else setErro(navigator.onLine ? 'Não foi possível salvar. Tente de novo.' : 'Sem conexão. Seus dados continuam no formulário.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!id || !confirm('Excluir este registro?')) return;
    try { await excluirRegistro(id); avisar('Registro excluído.'); voltar(); } catch { setErro('Não foi possível excluir.'); }
  }

  const enviar = (e: FormEvent) => { e.preventDefault(); salvar(); };

  // editando: espera o registro e os tipos chegarem, senão o formulário aparece vazio e o que for digitado se perde
  if (id && (!versao || tipos.length === 0) && !erro) {
    return <section><Voltar para="/registrar" historico /><h1>Editar registro</h1><p className="carregando">Carregando…</p></section>;
  }

  return (
    <section>
      <Voltar para="/registrar" historico />
      <h1>{id ? 'Editar registro' : 'Novo registro'}</h1>
      <form onSubmit={enviar}>
        <label>Tipo
          <select required value={d.tipo_id} onChange={(e) => mudar({ tipo_id: e.target.value })}>
            <option value="" disabled>Escolha…</option>
            <optgroup label="Eventos">{tipos.filter((t) => t.categoria === 'evento').map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>
            <optgroup label="Informações">{tipos.filter((t) => t.categoria === 'informacao').map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>
          </select>
        </label>
        <label>Data<input type="date" required value={d.data} onChange={(e) => mudar({ data: e.target.value })} /></label>
        <label>Hora (opcional)<input type="time" value={d.hora ?? ''} onChange={(e) => mudar({ hora: e.target.value || null })} /></label>
        <label>Título<input required value={d.titulo} onChange={(e) => mudar({ titulo: e.target.value })} /></label>
        <label>Descrição<textarea rows={3} value={d.descricao ?? ''} onChange={(e) => mudar({ descricao: e.target.value })} /></label>
        {tipo?.categoria !== 'informacao' && (
          <label>Status
            <select value={d.status ?? 'confirmado'} onChange={(e) => mudar({ status: e.target.value as DadosRegistro['status'] })}>
              <option value="confirmado">Confirmado</option><option value="pendente">Pendente (a confirmar)</option>
              {id && <option value="descartado">Descartado</option>}
            </select>
          </label>
        )}
        {erro && <p className="erro">{erro}</p>}
        {conflito && (
          <div className="aviso">
            <span>Este registro foi alterado por outra pessoa.</span>
            <button type="button" className="secundario" onClick={() => location.reload()}>Recarregar</button>
            <button type="button" onClick={() => salvar(true)}>Sobrescrever</button>
          </div>
        )}
        {d.tipo_id && (
          <PainelAlertas comparacao={comparacao} carregando={dataValida && contexto.carregando} erro={contexto.erro} />
        )}
        <div className="acoes-form">
          <button disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" className="secundario" onClick={voltar}>Cancelar</button>
          {id && <button type="button" className="perigo empurra" onClick={excluir}>Excluir</button>}
        </div>
      </form>
    </section>
  );
}
