import { useEffect, useState } from 'react';

/**
 * Instalação do app no aparelho. O Android (Chrome) avisa uma vez só, logo ao abrir, que o app pode ser instalado
 * (`beforeinstallprompt`): o aviso fica guardado aqui para a faixa do topo e a página "Como instalar" oferecerem o
 * botão "Instalar" a qualquer momento. O iPhone não tem esse aviso: lá a instalação é sempre à mão, pelo Compartilhar.
 */
type EventoInstalar = Event & { prompt(): Promise<void> };

let guardado: EventoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); guardado = e as EventoInstalar; avisar(); });
  window.addEventListener('appinstalled', () => { guardado = null; avisar(); });
}

export type Sistema = 'ios' | 'android' | 'outro';

export function sistemaDoAparelho(agente = navigator.userAgent): Sistema {
  if (/iphone|ipad|ipod/i.test(agente)) return 'ios';
  if (/android/i.test(agente)) return 'android';
  return 'outro';
}

export const appInstalado = () => matchMedia('(display-mode: standalone)').matches
  || (navigator as { standalone?: boolean }).standalone === true;

/** `instalar` existe só quando o navegador ofereceu a instalação (Android e computador, no Chrome). */
export function useInstalacao(): { instalado: boolean; sistema: Sistema; instalar: (() => void) | null } {
  const [, redesenhar] = useState(0);
  useEffect(() => {
    const f = () => redesenhar((n) => n + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  const evento = guardado;
  return {
    instalado: appInstalado(), sistema: sistemaDoAparelho(),
    instalar: evento ? () => { evento.prompt().catch(() => {}); } : null,
  };
}
