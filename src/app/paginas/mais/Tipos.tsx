import { useRef, useState, type FormEvent } from 'react';
import { excluirTipo, listarTipos, salvarTipo } from '../../../dados/cadastros';
import { premissasQueUsamTipo } from '../../../dados/premissas';
import type { Premissa } from '../../../dominio/motor/tipos';
import { useConfirmacao } from '../../componentes/Confirmacao';
import type { Categoria, TipoRegistro } from '../../../dominio/tipos';
import EstadoCarga from '../../componentes/EstadoCarga';
import { avisar } from '../../componentes/Retorno';
import { Voltar } from '../../componentes/Voltar';
import { useCarregar } from '../../useCarregar';
import { esquecerTipos } from '../../cacheTipos';

const NOVO = { nome: '', categoria: 'evento' as Categoria, cor: '#2563eb', e_sessao: false, codigo: null };

export default function Tipos() {
  const carga = useCarregar(listarTipos);
  const tipos = carga.dados ?? [];
  const [edit, setEdit] = useState<Omit<TipoRegistro, 'id'> & { id?: string }>(NOVO);
  const [erro, setErro] = useState('');
  const [dialogo, confirmar] = useConfirmacao();

  async function enviar(e: FormEvent) {
    e.preventDefault(); setErro('');
    try { await salvarTipo(edit); esquecerTipos(); avisar(edit.id ? 'Tipo salvo.' : 'Tipo adicionado.'); setEdit(NOVO); await carga.recarregar(); } catch { setErro('Não foi possível salvar (nome repetido?).'); }
  }
  async function excluir(t: TipoRegistro) {
    setErro('');
    let usam: Premissa[];
    try { usam = await premissasQueUsamTipo(t.id); } catch { setErro('Não foi possível conferir as premissas. Tente de novo.'); return; }
    if (usam.length > 0) {
      setErro(`"${t.nome}" é usado por ${usam.length === 1 ? 'uma premissa' : `${usam.length} premissas`}: `
        + `${usam.map((p) => p.descricao).join('; ')}. Mude ou exclua ${usam.length === 1 ? 'essa premissa' : 'essas premissas'} antes.`);
      return;
    }
    if (!(await confirmar({ titulo: `Excluir o tipo "${t.nome}"?`, texto: 'Só dá para excluir se nenhum registro usar este tipo.', acao: 'Excluir tipo' }))) return;
    try { await excluirTipo(t.id); esquecerTipos(); avisar('Tipo excluído.'); await carga.recarregar(); } catch { setErro('Este tipo tem registros e não pode ser excluído.'); }
  }

  // Editar fica na lista, longe do formulário: leva até ele e põe o cursor no Nome
  const formulario = useRef<HTMLFormElement>(null);
  const campoNome = useRef<HTMLInputElement>(null);
  function editar(t: TipoRegistro) {
    setEdit(t); setErro('');
    requestAnimationFrame(() => {
      const suave = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      formulario.current?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
      campoNome.current?.focus({ preventScroll: true });
    });
  }

  return (
    <section>
      {dialogo}
      <Voltar para="/mais" />
      <h1>Tipos de registro</h1>
      <form ref={formulario} onSubmit={enviar}>
        <label>Nome<input ref={campoNome} required value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></label>
        <label>Categoria
          <select value={edit.categoria} disabled={!!edit.codigo}
            onChange={(e) => setEdit({ ...edit, categoria: e.target.value as Categoria })}>
            <option value="evento">Evento</option><option value="informacao">Informação</option>
          </select>
        </label>
        <label>Cor<input type="color" value={edit.cor} onChange={(e) => setEdit({ ...edit, cor: e.target.value })} /></label>
        {edit.categoria === 'evento' && (
          <label className="marcar">
            <input type="checkbox" checked={edit.e_sessao} onChange={(e) => setEdit({ ...edit, e_sessao: e.target.checked })} />
            É sessão (conta para "dia livre")
          </label>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button>{edit.id ? 'Salvar' : 'Adicionar'}</button>
        {edit.id && <button type="button" className="secundario" onClick={() => setEdit(NOVO)}>Cancelar</button>}
      </form>
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={tipos.length === 0} oQue="os tipos"
        textoVazio="Nenhum tipo cadastrado." aoTentarDeNovo={carga.tentarDeNovo}>
      <div className="lista-linhas mt-2">
      {tipos.map((t) => (
        <div key={t.id} className="linha">
          <span className="ponto grande" style={{ background: t.cor }} aria-hidden />
          <span className="cresce">{t.nome}<small>{t.categoria === 'evento' ? 'Evento' : 'Informação'}{t.e_sessao ? ' · sessão' : ''}</small></span>
          <button type="button" className="fantasma pequeno" onClick={() => editar(t)}>Editar</button>
          {!t.codigo && <button type="button" className="fantasma pequeno" onClick={() => excluir(t)}>Excluir</button>}
        </div>
      ))}
      </div>
      </EstadoCarga>
    </section>
  );
}
