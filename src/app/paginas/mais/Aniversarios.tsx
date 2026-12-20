import { useState, type FormEvent } from 'react';
import { excluirAniversario, listarAniversarios, salvarAniversario } from '../../../dados/cadastros';
import { validarAniversario } from '../../../dominio/aniversario';
import { useConfirmacao } from '../../componentes/Confirmacao';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

export default function Aniversarios() {
  const carga = useCarregar(listarAniversarios);
  const lista = carga.dados ?? [];
  const acao = useAcao();
  const [nome, setNome] = useState(''); const [dia, setDia] = useState(1); const [mes, setMes] = useState(1);
  const [dialogo, confirmar] = useConfirmacao();
  const [tentou, setTentou] = useState(false);
  const erroData = validarAniversario(dia, mes);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (erroData) return;
    const ok = await acao.executar(async () => { await salvarAniversario({ nome: nome.trim(), dia, mes }); await carga.recarregar(); },
      'Aniversário adicionado.', 'Não foi possível adicionar. Tente de novo.');
    if (ok) { setNome(''); setTentou(false); }
  }
  return (
    <section>
      {dialogo}
      <Voltar para="/mais" />
      <h1>Aniversários dos Mestres</h1>
      <form onSubmit={enviar}>
        <label>Nome (como aparece no calendário)<input required placeholder="M. João Marcelo" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Dia<input type="number" min={1} max={31} required value={dia || ''} aria-invalid={tentou && !!erroData}
          onChange={(e) => setDia(Number(e.target.value))} /></label>
        <label>Mês<input type="number" min={1} max={12} required value={mes || ''} aria-invalid={tentou && !!erroData}
          onChange={(e) => setMes(Number(e.target.value))} /></label>
        {tentou && erroData && <p className="erro" role="alert">{erroData}</p>}
        {!erroData && dia === 29 && mes === 2 && <p className="sutil">Nos anos sem 29 de fevereiro, aparece em 28/02.</p>}
        {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
        <button disabled={acao.ocupado}>Adicionar</button>
      </form>
      <div className="mt-2">
        <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={lista.length === 0} oQue="os aniversários"
          textoVazio="Nenhum aniversário cadastrado ainda." aoTentarDeNovo={carga.tentarDeNovo}>
          <div className="lista-linhas">
            {lista.map((a) => (
              <div key={a.id} className="linha">
                <span className="cresce"><span className="num">{String(a.dia).padStart(2, '0')}/{String(a.mes).padStart(2, '0')}</span> · {a.nome}</span>
                <button type="button" className="fantasma pequeno" disabled={acao.ocupado}
                  onClick={async () => {
                    if (!(await confirmar({ titulo: `Excluir o aniversário de ${a.nome}?`, acao: 'Excluir' }))) return;
                    await acao.executar(async () => { await excluirAniversario(a.id); await carga.recarregar(); },
                      'Aniversário excluído.', 'Não foi possível excluir. Tente de novo.');
                  }}>Excluir</button>
              </div>
            ))}
          </div>
        </EstadoCarga>
      </div>
    </section>
  );
}
