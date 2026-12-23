import { useEffect, useRef, useState, type FormEvent } from 'react';
import { excluirTipo, listarTipos, salvarTipo } from '../../../dados/cadastros';
import { premissasQueUsamTipo } from '../../../dados/premissas';
import type { Premissa } from '../../../dominio/motor/tipos';
import { useConfirmacao } from '../../componentes/Confirmacao';
import type { Categoria, TipoRegistro } from '../../../dominio/tipos';
import { corDoTipo } from '../../../dominio/visual';
import EstadoCarga from '../../componentes/EstadoCarga';
import { avisar } from '../../componentes/Retorno';
import { Voltar } from '../../componentes/Voltar';
import { useCarregar } from '../../useCarregar';
import { esquecerTipos } from '../../cacheTipos';
import { comRede, ehErroDeRede, mensagemDeFalha } from '../../erroDeRede';

// a cor não é mais escolhida na tela (vem de núcleo/região e de sessão/evento/informação); o banco ainda exige a coluna
const NOVO = { nome: '', categoria: 'evento' as Categoria, cor: '#2563eb', e_sessao: false, codigo: null };

export default function Tipos() {
  const carga = useCarregar(listarTipos);
  const tipos = carga.dados ?? [];
  const [edit, setEdit] = useState<Omit<TipoRegistro, 'id'> & { id?: string }>(NOVO);
  const [erro, setErro] = useState('');
  // erro ao excluir: aparece junto da linha clicada (o formulário do topo pode estar fora da tela)
  const [erroLinha, setErroLinha] = useState<{ id: string; texto: string } | null>(null);
  const avisoLinha = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!erroLinha) return;
    const suave = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    avisoLinha.current?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'nearest' });
  }, [erroLinha]);
  const [dialogo, confirmar] = useConfirmacao();

  async function enviar(e: FormEvent) {
    e.preventDefault(); setErro(''); setErroLinha(null);
    try { await comRede(() => salvarTipo(edit)); esquecerTipos(); avisar(edit.id ? 'Tipo salvo.' : 'Tipo adicionado.'); setEdit(NOVO); await carga.recarregar(); }
    catch (e2) { setErro(mensagemDeFalha(e2, 'Não foi possível salvar (nome repetido?).')); }
  }
  async function excluir(t: TipoRegistro) {
    setErro(''); setErroLinha(null);
    const falhou = (texto: string) => setErroLinha({ id: t.id, texto });
    let usam: Premissa[];
    try { usam = await comRede(() => premissasQueUsamTipo(t.id)); }
    catch (e) { falhou(mensagemDeFalha(e, 'Não foi possível conferir as premissas. Tente de novo.')); return; }
    if (usam.length > 0) {
      falhou(`"${t.nome}" é usado por ${usam.length === 1 ? 'uma premissa' : `${usam.length} premissas`}: `
        + `${usam.map((p) => p.descricao).join('; ')}. Mude ou exclua ${usam.length === 1 ? 'essa premissa' : 'essas premissas'} antes.`);
      return;
    }
    if (!(await confirmar({ titulo: `Excluir o tipo "${t.nome}"?`, texto: 'Só dá para excluir se nenhum registro usar este tipo.', acao: 'Excluir tipo' }))) return;
    try { await comRede(() => excluirTipo(t.id)); esquecerTipos(); avisar('Tipo excluído.'); await carga.recarregar(); }
    catch (e) { falhou(ehErroDeRede(e) ? mensagemDeFalha(e, '') : 'Este tipo tem registros e não pode ser excluído.'); }
  }

  // Editar fica na lista, longe do formulário: leva até ele e põe o cursor no Nome
  const formulario = useRef<HTMLFormElement>(null);
  const campoNome = useRef<HTMLInputElement>(null);
  function editar(t: TipoRegistro) {
    setEdit(t); setErro(''); setErroLinha(null);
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
        <p className="sutil cor-do-tipo">
          <span className="ponto grande" style={{ background: corDoTipo(edit) }} aria-hidden />
          A cor não se escolhe: azul é do núcleo e laranja é da região. O tom mais escuro é sessão, o médio é evento e o mais claro é informação.
        </p>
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
        <div key={t.id} className="linha-com-erro">
          <div className="linha">
            <span className="ponto grande" style={{ background: corDoTipo(t) }} aria-hidden />
            <span className="cresce">{t.nome}<small>{t.categoria === 'evento' ? 'Evento' : 'Informação'}{t.e_sessao ? ' · sessão' : ''}</small></span>
            <button type="button" className="fantasma pequeno" onClick={() => editar(t)}>Editar</button>
            {!t.codigo && <button type="button" className="fantasma pequeno perigo" onClick={() => excluir(t)}>Excluir</button>}
          </div>
          {erroLinha?.id === t.id && <p ref={avisoLinha} className="erro" role="alert">{erroLinha.texto}</p>}
        </div>
      ))}
      </div>
      </EstadoCarga>
    </section>
  );
}
