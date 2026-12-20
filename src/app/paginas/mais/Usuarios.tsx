import { listarNiveis, listarUsuarios, salvarUsuario } from '../../../dados/cadastros';
import { listarConvites } from '../../../dados/convites';
import type { Usuario } from '../../../dominio/tipos';
import { useSessao } from '../../sessao';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

export default function Usuarios() {
  const { usuario: eu } = useSessao();
  const carga = useCarregar(async () => {
    const [usuarios, niveis, convites] = await Promise.all([listarUsuarios(), listarNiveis(), listarConvites().catch(() => [])]);
    return { usuarios, niveis, convites };
  });
  const { usuarios = [], niveis = [], convites = [] } = carga.dados ?? {};
  const acao = useAcao();

  const origem = (u: Usuario) => {
    const c = convites.find((x) => x.id === u.convite_id);
    return c ? `convite de ${new Date(c.criado_em).toLocaleDateString('pt-BR')}` : '—';
  };
  const salvar = (u: Usuario, p: { nivel_id: number; ativo: boolean }, ok: string) =>
    acao.executar(async () => { await salvarUsuario(u.id, p); await carga.recarregar(); }, ok, `Não foi possível alterar ${u.nome}. Tente de novo.`);

  return (
    <section>
      <Voltar para="/mais" />
      <h1>Usuários</h1>
      {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={usuarios.length === 0} oQue="os usuários"
        textoVazio="Nenhum usuário ainda. Gere um convite em Mais › Convites." aoTentarDeNovo={carga.tentarDeNovo}>
        {usuarios.map((u) => (
          <div key={u.id} className="cartao">
            <strong>{u.nome}</strong> · {u.email} · <small>{origem(u)}</small>
            <div className="grupo-botoes" style={{ marginTop: '.75rem' }}>
              <select value={u.nivel_id} disabled={u.id === eu?.id || acao.ocupado} aria-label={`Perfil de ${u.nome}`}
                onChange={(e) => salvar(u, { nivel_id: Number(e.target.value), ativo: u.ativo }, 'Perfil alterado.')}>
                {niveis.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
              </select>
              <label className="marcar">
                <input type="checkbox" checked={u.ativo} disabled={u.id === eu?.id || acao.ocupado}
                  onChange={(e) => salvar(u, { nivel_id: u.nivel_id, ativo: e.target.checked }, e.target.checked ? 'Acesso ativado.' : 'Acesso desativado.')} />
                ativo
              </label>
            </div>
          </div>
        ))}
      </EstadoCarga>
    </section>
  );
}
