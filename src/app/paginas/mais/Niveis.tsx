import { useMemo, useState } from 'react';
import { listarNiveis, listarTipos, salvarNivel } from '../../../dados/cadastros';
import { GRAUS } from '../../../dominio/acesso';
import type { Nivel, TipoRegistro } from '../../../dominio/tipos';
import type { Filtro } from '../../../dominio/visual';
import { useSessao } from '../../sessao';
import EstadoCarga from '../../componentes/EstadoCarga';
import Filtros from '../../componentes/Filtros';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

type Parametros = Parameters<typeof salvarNivel>[1];

/** Os graus que usam o perfil, por extenso: "Corpo Instrutivo e Quadro de Sócios". */
const grausDoPerfil = (id: number): string => GRAUS.filter((g) => g.perfil === id).map((g) => g.nome).join(' e ');

/**
 * Perfis de acesso: os quatro perfis têm nome fixo. O Mestre Representante vê e edita tudo; para os três de
 * visualização dá para ajustar até quantos meses à frente o perfil vê, se vê o que ainda não foi confirmado e quais
 * tipos de registro aparecem. Cada mudança é gravada na hora. Quem é administrador vê tudo, seja qual for o perfil.
 */
export default function Niveis() {
  const { recarregar: recarregarSessao } = useSessao();
  const carga = useCarregar(async () => {
    const [niveis, tipos] = await Promise.all([listarNiveis(), listarTipos()]);
    return { niveis, tipos };
  });
  const { niveis = [], tipos = [] } = carga.dados ?? {};
  const acao = useAcao();
  // falhou ao gravar: busca de novo e os cartões voltam a mostrar o que está no banco
  const [rodada, setRodada] = useState(0);
  const salvar = async (n: Nivel, p: Parametros) => {
    const ok = await acao.executar(() => salvarNivel(n.id, p), `${n.nome} salvo.`, `Não foi possível salvar ${n.nome}. Tente de novo.`);
    if (ok) recarregarSessao(); // o perfil guardado no aparelho de quem está mexendo acompanha
    else { await carga.recarregar(); setRodada((r) => r + 1); }
  };
  return (
    <section>
      <Voltar para="/mais" />
      <h1>Perfis de acesso</h1>
      <p className="sutil">O grau de cada pessoa define o perfil dela. Quem é administrador vê e edita tudo, seja qual for o perfil.</p>
      {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={niveis.length === 0} oQue="os perfis"
        textoVazio="Nenhum perfil cadastrado." aoTentarDeNovo={carga.tentarDeNovo}>
        {niveis.map((n) => (n.tipo === 'edicao' ? (
          <div key={n.id} className="cartao perfil">
            <h2>{n.nome}</h2>
            <p className="sutil">Vê e edita tudo: cria e altera registros e regras, e gerencia usuários, convites e perfis. Não tem o que ajustar.</p>
          </div>
        ) : <Perfil key={`${n.id}:${rodada}`} nivel={n} tipos={tipos} aoSalvar={(p) => salvar(n, p)} />))}
      </EstadoCarga>
    </section>
  );
}

function Perfil({ nivel: n, tipos, aoSalvar }: { nivel: Nivel; tipos: TipoRegistro[]; aoSalvar(p: Parametros): void }) {
  // o que a tela mostra muda na hora; o banco recebe a lista inteira a cada clique (o último clique é o que vale)
  const [horizonte, setHorizonte] = useState(n.horizonte_meses);
  const [naoConfirmados, setNaoConfirmados] = useState(n.ve_nao_confirmados);
  const [ocultos, setOcultos] = useState(() => new Set(n.tipos_ocultos ?? []));
  const filtro = useMemo<Filtro>(() => ({ tiposOcultos: ocultos, origem: 'todos' }), [ocultos]);

  const mudarHorizonte = (texto: string) => {
    const novo = texto.trim() === '' ? null : Math.min(36, Math.max(0, Math.trunc(Number(texto))));
    if (novo !== null && !Number.isFinite(novo)) return;
    if (novo === horizonte) return;
    setHorizonte(novo); aoSalvar({ horizonte_meses: novo });
  };
  const mudarTipos = (f: Filtro) => {
    // só os tipos que existem: um tipo apagado não fica na lista
    const lista = tipos.map((t) => t.id).filter((id) => f.tiposOcultos.has(id));
    setOcultos(new Set(lista)); aoSalvar({ tipos_ocultos: lista });
  };
  return (
    <div className="cartao perfil">
      <h2>{n.nome}</h2>
      <p className="sutil">Grau: {grausDoPerfil(n.id)}</p>
      <label>Vê até quantos meses à frente (vazio = sem limite)
        <input type="number" inputMode="numeric" min={0} max={36} defaultValue={horizonte ?? ''} placeholder="sem limite"
          aria-label={`${n.nome}: meses à frente`} onBlur={(e) => mudarHorizonte(e.target.value)} />
      </label>
      <label className="marcar">
        <input type="checkbox" checked={naoConfirmados} aria-label={`${n.nome}: ver eventos não confirmados`}
          onChange={(e) => { setNaoConfirmados(e.target.checked); aoSalvar({ ve_nao_confirmados: e.target.checked }); }} />
        Ver eventos não confirmados
      </label>
      <h3>Tipos de registro que este perfil vê</h3>
      <Filtros embutido tipos={tipos} filtro={filtro} aoMudar={mudarTipos}
        avisoVazio="Nenhum tipo marcado: quem tem este perfil vê o calendário vazio." />
    </div>
  );
}
