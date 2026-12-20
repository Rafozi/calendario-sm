import { listarNiveis, salvarNivel } from '../../../dados/cadastros';
import type { Nivel } from '../../../dominio/tipos';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

export default function Niveis() {
  const carga = useCarregar(listarNiveis);
  const niveis = (carga.dados ?? []).filter((n) => n.tipo === 'visualizacao');
  const acao = useAcao();
  const salvar = (n: Nivel, p: Partial<Nivel>) => {
    const novo = { ...n, ...p };
    if (novo.horizonte_meses === n.horizonte_meses && novo.ve_nao_confirmados === n.ve_nao_confirmados) return;
    acao.executar(async () => {
      await salvarNivel(n.id, { horizonte_meses: novo.horizonte_meses, ve_nao_confirmados: novo.ve_nao_confirmados });
      await carga.recarregar();
    }, `${n.nome} salvo.`, `Não foi possível salvar ${n.nome}. Tente de novo.`);
  };
  return (
    <section>
      <Voltar para="/mais" />
      <h1>Níveis de acesso</h1>
      {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={niveis.length === 0} oQue="os níveis"
        textoVazio="Nenhum nível de visualização cadastrado." aoTentarDeNovo={carga.tentarDeNovo}>
        {niveis.map((n) => (
          <div key={n.id} className="cartao">
            <strong>{n.nome}</strong>
            {n.id !== 2 && (
              <label>Vê até quantos meses à frente
                <input type="number" min={0} max={36} defaultValue={n.horizonte_meses ?? 0}
                  onBlur={(e) => salvar(n, { horizonte_meses: Number(e.target.value) })} />
              </label>
            )}
            <label className="marcar">
              <input type="checkbox" checked={n.ve_nao_confirmados} disabled={acao.ocupado}
                onChange={(e) => salvar(n, { ve_nao_confirmados: e.target.checked })} />
              Ver eventos não confirmados
            </label>
          </div>
        ))}
      </EstadoCarga>
    </section>
  );
}
