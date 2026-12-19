import { useEffect, useState } from 'react';
import { listarNiveis, salvarNivel } from '../../../dados/cadastros';
import type { Nivel } from '../../../dominio/tipos';

export default function Niveis() {
  const [niveis, setNiveis] = useState<Nivel[]>([]);
  const recarregar = () => listarNiveis().then(setNiveis);
  useEffect(() => { recarregar(); }, []);
  const salvar = async (n: Nivel, p: Partial<Nivel>) => {
    const novo = { ...n, ...p };
    await salvarNivel(n.id, { horizonte_meses: novo.horizonte_meses, ve_nao_confirmados: novo.ve_nao_confirmados });
    recarregar();
  };
  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Níveis de acesso</h1>
      {niveis.filter((n) => n.tipo === 'visualizacao').map((n) => (
        <div key={n.id} style={{ background: '#fff', padding: '.6rem', borderRadius: 6, margin: '.5rem 0' }}>
          <strong>{n.nome}</strong>
          {n.id !== 2 && (
            <label>Vê até quantos meses à frente
              <input type="number" min={0} max={36} defaultValue={n.horizonte_meses ?? 0}
                onBlur={(e) => salvar(n, { horizonte_meses: Number(e.target.value) })} />
            </label>
          )}
          <label style={{ display: 'flex', gap: '.4rem' }}>
            <input type="checkbox" checked={n.ve_nao_confirmados} onChange={(e) => salvar(n, { ve_nao_confirmados: e.target.checked })} />
            Ver eventos não confirmados
          </label>
        </div>
      ))}
    </section>
  );
}
