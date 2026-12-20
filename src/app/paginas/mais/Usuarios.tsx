import { useEffect, useState } from 'react';
import { listarNiveis, listarUsuarios, salvarUsuario } from '../../../dados/cadastros';
import { listarConvites } from '../../../dados/convites';
import type { Convite, Nivel, Usuario } from '../../../dominio/tipos';
import { useSessao } from '../../sessao';
import { Voltar } from '../../componentes/Voltar';

export default function Usuarios() {
  const { usuario: eu } = useSessao();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [niveis, setNiveis] = useState<Nivel[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const recarregar = () => listarUsuarios().then(setUsuarios);
  useEffect(() => { recarregar(); listarNiveis().then(setNiveis); listarConvites().then(setConvites); }, []);

  const origem = (u: Usuario) => {
    const c = convites.find((x) => x.id === u.convite_id);
    return c ? `convite de ${new Date(c.criado_em).toLocaleDateString('pt-BR')}` : '—';
  };

  return (
    <section>
      <Voltar para="/mais" />
      <h1>Usuários</h1>
      {usuarios.map((u) => (
        <div key={u.id} className="cartao">
          <strong>{u.nome}</strong> · {u.email} · <small>{origem(u)}</small>
          <div className="grupo-botoes" style={{ marginTop: '.75rem' }}>
            <select value={u.nivel_id} disabled={u.id === eu?.id}
              onChange={async (e) => { await salvarUsuario(u.id, { nivel_id: Number(e.target.value), ativo: u.ativo }); recarregar(); }}>
              {niveis.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </select>
            <label className="marcar">
              <input type="checkbox" checked={u.ativo} disabled={u.id === eu?.id}
                onChange={async (e) => { await salvarUsuario(u.id, { nivel_id: u.nivel_id, ativo: e.target.checked }); recarregar(); }} />
              ativo
            </label>
          </div>
        </div>
      ))}
    </section>
  );
}
