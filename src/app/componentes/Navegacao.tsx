import { NavLink } from 'react-router-dom';
import { useSessao } from '../sessao';

export default function Navegacao() {
  const { editor } = useSessao();
  const abas = [
    { para: '/', rotulo: 'Calendário' },
    { para: '/lista', rotulo: 'Lista' },
    ...(editor ? [
      { para: '/registrar', rotulo: 'Registrar' },
      { para: '/premissas', rotulo: 'Premissas' },
      { para: '/mais', rotulo: 'Mais' },
    ] : []),
  ];
  return (
    <nav className="navegacao">
      {abas.map((a) => (
        <NavLink key={a.para} to={a.para} end={a.para === '/'}>{a.rotulo}</NavLink>
      ))}
    </nav>
  );
}
