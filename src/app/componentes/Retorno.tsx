import { CircleCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Quanto tempo o retorno fica na tela. */
const DURACAO_MS = 3000;
const ouvintes = new Set<(texto: string) => void>();

/**
 * Mostra um retorno curto ("Registro salvo") na tela para onde o app volta.
 * Pode ser chamado logo antes de navegar: o aviso vive fora da página que fecha.
 */
export function avisar(texto: string) {
  ouvintes.forEach((f) => f(texto));
}

export default function Retorno() {
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  useEffect(() => {
    const ouvir = (texto: string) => setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 }));
    ouvintes.add(ouvir);
    return () => { ouvintes.delete(ouvir); };
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), DURACAO_MS);
    return () => clearTimeout(t);
  }, [aviso]);

  return (
    <div className="retorno-flutuante" role="status" aria-live="polite">
      {aviso && <p key={aviso.n}><CircleCheck aria-hidden />{aviso.texto}</p>}
    </div>
  );
}
