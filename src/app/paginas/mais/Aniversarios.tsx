import { useState, type FormEvent } from 'react';
import { excluirAniversario, listarAniversarios, salvarAniversario } from '../../../dados/cadastros';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

export default function Aniversarios() {
  const carga = useCarregar(listarAniversarios);
  const lista = carga.dados ?? [];
  const acao = useAcao();
  const [nome, setNome] = useState(''); const [dia, setDia] = useState(1); const [mes, setMes] = useState(1);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    const ok = await acao.executar(async () => { await salvarAniversario({ nome: nome.trim(), dia, mes }); await carga.recarregar(); },
      'Aniversário adicionado.', 'Não foi possível adicionar. Tente de novo.');
    if (ok) setNome('');
  }
  return (
    <section>
      <Voltar para="/mais" />
      <h1>Aniversários dos Mestres</h1>
      <form onSubmit={enviar}>
        <label>Nome (como aparece no calendário)<input required placeholder="M. João Marcelo" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Dia<input type="number" min={1} max={31} value={dia} onChange={(e) => setDia(Number(e.target.value))} /></label>
        <label>Mês<input type="number" min={1} max={12} value={mes} onChange={(e) => setMes(Number(e.target.value))} /></label>
        {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
        <button disabled={acao.ocupado}>Adicionar</button>
      </form>
      <div style={{ marginTop: '1.5rem' }}>
        <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={lista.length === 0} oQue="os aniversários"
          textoVazio="Nenhum aniversário cadastrado ainda." aoTentarDeNovo={carga.tentarDeNovo}>
          <div className="lista-linhas">
            {lista.map((a) => (
              <div key={a.id} className="linha">
                <span className="cresce"><span className="num">{String(a.dia).padStart(2, '0')}/{String(a.mes).padStart(2, '0')}</span> · {a.nome}</span>
                <button className="fantasma pequeno" disabled={acao.ocupado}
                  onClick={() => confirm(`Excluir o aniversário de ${a.nome}?`)
                    && acao.executar(async () => { await excluirAniversario(a.id); await carga.recarregar(); },
                      'Aniversário excluído.', 'Não foi possível excluir. Tente de novo.')}>Excluir</button>
              </div>
            ))}
          </div>
        </EstadoCarga>
      </div>
    </section>
  );
}
