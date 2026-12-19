import { CalendarDays, CircleUserRound, ClipboardCheck, Ellipsis, List, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useSessao } from '../sessao';

export default function Navegacao() {
  const { editor } = useSessao();
  const abas: { para: string; rotulo: string; Icone: LucideIcon }[] = [
    { para: '/', rotulo: 'Calendário', Icone: CalendarDays },
    { para: '/lista', rotulo: 'Lista', Icone: List },
    ...(editor ? [
      { para: '/registrar', rotulo: 'Registrar', Icone: ClipboardCheck },
      { para: '/premissas', rotulo: 'Premissas', Icone: SlidersHorizontal },
      { para: '/mais', rotulo: 'Mais', Icone: Ellipsis },
    ] : [
      { para: '/conta', rotulo: 'Conta', Icone: CircleUserRound },
    ]),
  ];
  return (
    <nav className="navegacao" aria-label="Principal">
      <div className="marca"><strong>Calendário</strong><span>Núcleo Samaúma</span></div>
      {abas.map(({ para, rotulo, Icone }) => (
        <NavLink key={para} to={para} end={para === '/'}>
          <Icone aria-hidden />
          <span>{rotulo}</span>
        </NavLink>
      ))}
    </nav>
  );
}
