import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { atualizarERecarregar } from '../atualizarApp';
import { conferirVersao, useAppDesatualizado } from '../useVersaoMinima';

/**
 * O banco exige uma versão mais nova do app (app_config.versao_minima > VERSAO_APP).
 * Diferente do aviso "Nova versão disponível", este não tem "Agora não": o Gerar fica bloqueado até atualizar.
 */
export default function AvisoVersao() {
  const desatualizado = useAppDesatualizado();
  const [atualizando, setAtualizando] = useState(false);

  useEffect(() => {
    conferirVersao();
    const aoVoltar = () => { if (document.visibilityState === 'visible') conferirVersao(); };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('online', conferirVersao);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('online', conferirVersao);
    };
  }, []);

  if (!desatualizado) return null;
  return (
    <div className="faixa versao-exigida" role="alert">
      <RefreshCw aria-hidden />
      <span>Há uma versão nova do app. Atualize para continuar.</span>
      <button type="button" className="pequeno" disabled={atualizando}
        onClick={() => { setAtualizando(true); atualizarERecarregar(); }}>
        {atualizando ? 'Atualizando…' : 'Atualizar'}
      </button>
    </div>
  );
}
