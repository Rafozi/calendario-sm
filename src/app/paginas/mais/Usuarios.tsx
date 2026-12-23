import { listarNiveis, listarUsuarios, salvarUsuario } from '../../../dados/cadastros';
import { listarConvites } from '../../../dados/convites';
import { GRAUS, GRAU_DO_MESTRE, nomeDoGrau } from '../../../dominio/acesso';
import type { Grau, Usuario } from '../../../dominio/tipos';
import { useSessao } from '../../sessao';
import { useConfirmacao } from '../../componentes/Confirmacao';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

/**
 * As pessoas cadastradas, com o grau de cada uma. O grau define o perfil de acesso (o banco troca o perfil quando o
 * grau muda). "Administrador" dá o mesmo acesso do Mestre Representante sem mudar o grau. Ninguém altera a própria
 * linha: assim sempre sobra pelo menos um administrador ativo (o banco também recusa ficar sem nenhum).
 */
export default function Usuarios() {
  const { usuario: eu } = useSessao();
  const carga = useCarregar(async () => {
    const [usuarios, niveis, convites] = await Promise.all([listarUsuarios(), listarNiveis(), listarConvites().catch(() => [])]);
    return { usuarios, niveis, convites };
  });
  const { usuarios = [], niveis = [], convites = [] } = carga.dados ?? {};
  const acao = useAcao();
  const [dialogo, confirmar] = useConfirmacao();

  const origem = (u: Usuario) => {
    const c = convites.find((x) => x.id === u.convite_id);
    return c ? `convite de ${new Date(c.criado_em).toLocaleDateString('pt-BR')}` : '—';
  };
  const perfil = (u: Usuario) => niveis.find((n) => n.id === u.nivel_id)?.nome ?? '';
  // o Mestre Representante é administrador pelo grau; quem não tem grau e está no perfil dele (quem já existia) também
  const adminPeloPerfil = (u: Usuario) => u.grau === GRAU_DO_MESTRE || (!u.grau && u.nivel_id === 1);
  const ehAdmin = (u: Usuario) => u.admin === true || adminPeloPerfil(u);
  const salvar = (u: Usuario, p: Parameters<typeof salvarUsuario>[1], ok: string) =>
    acao.executar(async () => { await salvarUsuario(u.id, p); await carga.recarregar(); }, ok, `Não foi possível alterar ${u.nome}. Tente de novo.`);

  async function mudarGrau(u: Usuario, grau: Grau) {
    // virar Mestre Representante dá o acesso de administrador; deixar de ser pode tirar. As duas pedem confirmação.
    if (grau === GRAU_DO_MESTRE && !(await confirmar({
      titulo: `Passar ${u.nome} para Mestre Representante?`,
      texto: 'O Mestre Representante é administrador: cria, edita e vê tudo, e gerencia os usuários.',
      acao: 'Passar para Mestre Representante', perigo: false,
    }))) return;
    // o próprio administrador informa o seu grau sem perder o acesso: a marca de administrador vai junto
    if (u.id === eu?.id) { await salvar(u, { grau, admin: true }, 'Grau alterado.'); return; }
    if (adminPeloPerfil(u) && grau !== GRAU_DO_MESTRE && !u.admin && !(await confirmar({
      titulo: `Mudar o grau de ${u.nome}?`,
      texto: `Com o grau ${nomeDoGrau(grau)}, ${u.nome} deixa de ser administrador e passa a só ver o calendário.`,
      acao: 'Mudar o grau',
    }))) return;
    await salvar(u, { grau }, 'Grau alterado.');
  }

  async function mudarAdmin(u: Usuario, admin: boolean) {
    const ok = await confirmar(admin ? {
      titulo: `Dar acesso de administrador a ${u.nome}?`,
      texto: `${u.nome} vai poder criar, editar e ver tudo, e gerenciar os usuários, igual ao Mestre Representante. O grau continua o mesmo.`,
      acao: 'Dar acesso de administrador', perigo: false,
    } : {
      titulo: `Tirar o acesso de administrador de ${u.nome}?`,
      texto: `${u.nome} volta a só ver o calendário, como o perfil ${perfil(u)}.`,
      acao: 'Tirar acesso de administrador',
    });
    if (ok) await salvar(u, { admin }, admin ? 'Acesso de administrador dado.' : 'Acesso de administrador tirado.');
  }

  return (
    <section>
      {dialogo}
      <Voltar para="/mais" />
      <h1>Usuários</h1>
      <p className="sutil">O grau define o perfil de acesso. O que cada perfil vê fica em Mais › Perfis de acesso.</p>
      {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={usuarios.length === 0} oQue="os usuários"
        textoVazio="Nenhum usuário ainda. Gere um convite em Mais › Convites." aoTentarDeNovo={carga.tentarDeNovo}>
        {usuarios.map((u) => {
          const euMesmo = u.id === eu?.id;
          const travado = euMesmo || acao.ocupado;
          return (
            <div key={u.id} className="cartao usuario">
              <p className="usuario-topo">
                <strong>{u.nome}</strong>
                {euMesmo && <span className="etiqueta">você</span>}
                {ehAdmin(u) && <span className="etiqueta st-admin">Administrador</span>}
                {!u.ativo && <span className="etiqueta st-revogado">desativado</span>}
              </p>
              <p className="sutil">{u.email} · <small>{origem(u)}</small></p>
              <div className="usuario-campos">
                <label>Grau
                  {/* o próprio grau pode ser alterado; tirar o próprio acesso (administrador, ativo) é que não */}
                  <select value={u.grau ?? ''} disabled={acao.ocupado} aria-label={`Grau de ${u.nome}`}
                    onChange={(e) => mudarGrau(u, e.target.value as Grau)}>
                    {!u.grau && <option value="" disabled>Grau não informado</option>}
                    {GRAUS.map((g) => <option key={g.codigo} value={g.codigo}>{g.nome}</option>)}
                  </select>
                </label>
                <p className="usuario-perfil">Perfil de acesso<strong>{perfil(u)}</strong></p>
              </div>
              <div className="grupo-botoes mt-1">
                {/* quem é administrador pelo perfil não tem o que marcar: o acesso sai quando o grau muda */}
                <label className="marcar">
                  <input type="checkbox" checked={ehAdmin(u)} disabled={travado || adminPeloPerfil(u)}
                    aria-label={`${u.nome} é administrador`} onChange={(e) => mudarAdmin(u, e.target.checked)} />
                  Administrador
                </label>
                <label className="marcar">
                  <input type="checkbox" checked={u.ativo} disabled={travado} aria-label={`${u.nome} está ativo`}
                    onChange={(e) => salvar(u, { ativo: e.target.checked }, e.target.checked ? 'Acesso ativado.' : 'Acesso desativado.')} />
                  ativo
                </label>
              </div>
              {!u.grau && u.nivel_id === 1 && !euMesmo && (
                <p className="sutil">Para tirar o acesso de administrador, informe antes o grau.</p>
              )}
            </div>
          );
        })}
      </EstadoCarga>
    </section>
  );
}
