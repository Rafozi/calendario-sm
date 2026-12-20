import { RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/** De quanto em quanto tempo o app aberto procura uma versão nova publicada. */
const INTERVALO = 30 * 60 * 1000;

/**
 * Quando há uma versão nova publicada, avisa e deixa a pessoa escolher a hora de atualizar,
 * em vez de recarregar sozinho no meio de um formulário.
 */
export default function AvisoNovaVersao() {
  const { needRefresh: [novaVersao, setNovaVersao], updateServiceWorker } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, registro) {
      if (!registro) return;
      const procurar = () => { if (navigator.onLine) registro.update().catch(() => {}); };
      setInterval(procurar, INTERVALO);
      // no iPhone o app instalado fica dias aberto em segundo plano: procura também ao voltar para ele
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') procurar(); });
    },
  });

  useEffect(() => {
    if (novaVersao) document.body.classList.add('com-nova-versao');
    return () => document.body.classList.remove('com-nova-versao');
  }, [novaVersao]);

  if (!novaVersao) return null;
  return (
    <div className="faixa nova-versao" role="status">
      <RefreshCw aria-hidden />
      <span>Nova versão do app disponível.</span>
      <button type="button" className="pequeno" onClick={() => updateServiceWorker(true)}>Atualizar</button>
      <button type="button" className="secundario pequeno" onClick={() => setNovaVersao(false)}>Agora não</button>
    </div>
  );
}
