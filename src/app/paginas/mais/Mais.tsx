import { Link } from 'react-router-dom';
import { useSessao } from '../../sessao';

export default function Mais() {
  const { usuario, sair } = useSessao();
  const itens = [['usuarios', 'Usuários'], ['convites', 'Convites'], ['niveis', 'Níveis de acesso'],
    ['tipos', 'Tipos de registro'], ['aniversarios', 'Aniversários dos Mestres'], ['informacoes', 'Gerar informações do ano'], ['exportar', 'Exportar dados']];
  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Mais</h1>
      <ul>
        <li><Link to="/conta">Minha conta e biometria</Link></li>
        {itens.map(([p, r]) => <li key={p}><Link to={`/mais/${p}`}>{r}</Link></li>)}
      </ul>
      <p>Conectado como {usuario?.nome}</p>
      <button className="secundario" onClick={sair}>Sair</button>
    </section>
  );
}
