import { Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';

type EventoInstalar = Event & { prompt(): Promise<void> };
const CHAVE = 'calmr:dica-instalar-fechada';

export default function DicaInstalar() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [fechada, setFechada] = useState(() => localStorage.getItem(CHAVE) === '1');
  const instalado = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEvento(e as EventoInstalar); };
    addEventListener('beforeinstallprompt', h);
    return () => removeEventListener('beforeinstallprompt', h);
  }, []);

  if (instalado || fechada || (!ios && !evento)) return null;
  const fechar = () => { localStorage.setItem(CHAVE, '1'); setFechada(true); };
  return (
    <div className="faixa instalar">
      <Smartphone aria-hidden />
      <span>
        {ios ? 'Para instalar: toque em Compartilhar e depois em "Adicionar à Tela de Início".' : 'Instale o Calendário Samaúma no seu celular.'}
      </span>
      {evento && <button type="button" className="pequeno" onClick={() => evento.prompt()}>Instalar</button>}
      <button type="button" className="secundario pequeno" onClick={fechar}>Fechar</button>
    </div>
  );
}
