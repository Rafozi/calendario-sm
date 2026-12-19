import { NavLink } from 'react-router-dom';
import { useSessao } from '../sessao';

export default function Navegacao() {
  const { editor, sair } = useSessao();
  const abas = [
    { para: '/', rotulo: 'Calendário' },
    { para: '/lista', rotulo: 'Lista' },
    ...(editor ? [
      { para: '/registrar/novo', rotulo: 'Registrar' },
      { para: '/premissas', rotulo: 'Premissas' },
      { para: '/mais', rotulo: 'Mais' },
    ] : []),
  ];
  return (
    <nav className="navegacao">
      {abas.map((a) => (
        <NavLink key={a.para} to={a.para} end={a.para === '/'}>{a.rotulo}</NavLink>
      ))}
      {!editor && <button className="secundario" onClick={sair}>Sair</button>}
    </nav>
  );
}
