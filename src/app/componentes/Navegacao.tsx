import { CalendarDays, CircleUserRound, ClipboardCheck, Ellipsis, List, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { contarPendentes } from '../../dados/geracao';
import { useSessao } from '../sessao';
import { aoMudarFila } from './filaPendentes';
import { comRede } from '../erroDeRede';

/** Quantos registros esperam confirmação, para o selo da aba Registrar. Recarrega quando a fila muda. */
function usePendentes(ativo: boolean): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const contar = () => { comRede(contarPendentes).then((c) => { if (vivo) setN(c); }).catch(() => {}); };
    contar();
    const parar = aoMudarFila(contar);
    return () => { vivo = false; parar(); };
  }, [ativo]);
  return ativo ? n : null;
}

export default function Navegacao() {
  const { editor } = useSessao();
  const pendentes = usePendentes(editor);
  const abas: { para: string; rotulo: string; Icone: LucideIcon; selo?: number | null }[] = [
    { para: '/', rotulo: 'Calendário', Icone: CalendarDays },
    { para: '/lista', rotulo: 'Lista', Icone: List },
    ...(editor ? [
      { para: '/registrar', rotulo: 'Registrar', Icone: ClipboardCheck, selo: pendentes },
      { para: '/premissas', rotulo: 'Premissas', Icone: SlidersHorizontal },
      { para: '/mais', rotulo: 'Mais', Icone: Ellipsis },
    ] : [
      { para: '/conta', rotulo: 'Conta', Icone: CircleUserRound },
    ]),
  ];
  return (
    <nav className="navegacao" aria-label="Principal">
      <div className="marca">
        <img src={`${import.meta.env.BASE_URL}icone.svg`} alt="" width={28} height={28} />
        <span><strong>Calendário Samaúma</strong><span>Núcleo Samaúma</span></span>
      </div>
      {abas.map(({ para, rotulo, Icone, selo }) => (
        <NavLink key={para} to={para} end={para === '/'}
          aria-label={selo ? `${rotulo}, ${selo} ${selo === 1 ? 'pendente' : 'pendentes'}` : undefined}>
          <span className="icone-aba">
            <Icone aria-hidden />
            {!!selo && <span className="selo" aria-hidden>{selo > 99 ? '99+' : selo}</span>}
          </span>
          <span>{rotulo}</span>
        </NavLink>
      ))}
    </nav>
  );
}
