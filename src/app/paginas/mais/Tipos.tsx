import { useState, type FormEvent } from 'react';
import { excluirTipo, listarTipos, salvarTipo } from '../../../dados/cadastros';
import type { Categoria, TipoRegistro } from '../../../dominio/tipos';
import EstadoCarga from '../../componentes/EstadoCarga';
import { avisar } from '../../componentes/Retorno';
import { Voltar } from '../../componentes/Voltar';
import { useCarregar } from '../../useCarregar';

const NOVO = { nome: '', categoria: 'evento' as Categoria, cor: '#2563eb', e_sessao: false, codigo: null };

export default function Tipos() {
  const carga = useCarregar(listarTipos);
  const tipos = carga.dados ?? [];
  const [edit, setEdit] = useState<Omit<TipoRegistro, 'id'> & { id?: string }>(NOVO);
  const [erro, setErro] = useState('');

  async function enviar(e: FormEvent) {
    e.preventDefault(); setErro('');
    try { await salvarTipo(edit); avisar(edit.id ? 'Tipo salvo.' : 'Tipo adicionado.'); setEdit(NOVO); await carga.recarregar(); } catch { setErro('Não foi possível salvar (nome repetido?).'); }
  }
  async function excluir(t: TipoRegistro) {
    if (!confirm(`Excluir o tipo "${t.nome}"?`)) return;
    try { await excluirTipo(t.id); avisar('Tipo excluído.'); await carga.recarregar(); } catch { setErro('Este tipo tem registros e não pode ser excluído.'); }
  }

  return (
    <section>
      <Voltar para="/mais" />
      <h1>Tipos de registro</h1>
      <form onSubmit={enviar}>
        <label>Nome<input required value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></label>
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
        {erro && <p className="erro">{erro}</p>}
        <button>{edit.id ? 'Salvar' : 'Adicionar'}</button>
        {edit.id && <button type="button" className="secundario" onClick={() => setEdit(NOVO)}>Cancelar</button>}
      </form>
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={tipos.length === 0} oQue="os tipos"
        textoVazio="Nenhum tipo cadastrado." aoTentarDeNovo={carga.tentarDeNovo}>
      <div className="lista-linhas" style={{ marginTop: '1.5rem' }}>
      {tipos.map((t) => (
        <div key={t.id} className="linha">
          <span className="ponto" style={{ background: t.cor, width: 12, height: 12 }} />
          <span className="cresce">{t.nome}<small>{t.categoria === 'evento' ? 'Evento' : 'Informação'}{t.e_sessao ? ' · sessão' : ''}</small></span>
          <button className="fantasma pequeno" onClick={() => setEdit(t)}>Editar</button>
          {!t.codigo && <button className="fantasma pequeno" onClick={() => excluir(t)}>Excluir</button>}
        </div>
      ))}
      </div>
      </EstadoCarga>
    </section>
  );
}
