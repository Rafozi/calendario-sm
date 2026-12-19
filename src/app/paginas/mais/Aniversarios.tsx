import { useEffect, useState, type FormEvent } from 'react';
import { excluirAniversario, listarAniversarios, salvarAniversario } from '../../../dados/cadastros';
import type { Aniversario } from '../../../dominio/tipos';

export default function Aniversarios() {
  const [lista, setLista] = useState<Aniversario[]>([]);
  const [nome, setNome] = useState(''); const [dia, setDia] = useState(1); const [mes, setMes] = useState(1);
  const recarregar = () => listarAniversarios().then(setLista);
  useEffect(() => { recarregar(); }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    await salvarAniversario({ nome: nome.trim(), dia, mes });
    setNome(''); recarregar();
  }
  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Aniversários dos Mestres</h1>
      <form onSubmit={enviar}>
        <label>Nome (como aparece no calendário)<input required placeholder="M. João Marcelo" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Dia<input type="number" min={1} max={31} value={dia} onChange={(e) => setDia(Number(e.target.value))} /></label>
        <label>Mês<input type="number" min={1} max={12} value={mes} onChange={(e) => setMes(Number(e.target.value))} /></label>
        <button>Adicionar</button>
      </form>
      {lista.map((a) => (
        <div key={a.id} style={{ display: 'flex', gap: '.5rem', margin: '.4rem 0' }}>
          <span style={{ flex: 1 }}>{String(a.dia).padStart(2, '0')}/{String(a.mes).padStart(2, '0')} · {a.nome}</span>
          <button className="secundario" onClick={async () => { await excluirAniversario(a.id); recarregar(); }}>Excluir</button>
        </div>
      ))}
    </section>
  );
}
