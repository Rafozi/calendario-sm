import { DatabaseZap, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { atualizarERecarregar } from '../atualizarApp';
import { useSessao } from '../sessao';
import { conferirVersao, useMotivoDoBloqueio } from '../useVersaoMinima';

/**
 * App e banco em versões diferentes. Dois casos, e o Gerar fica bloqueado nos dois:
 * - o banco exige um app mais novo (app_config.versao_minima > VERSAO_APP): todos veem, com o botão Atualizar.
 *   Diferente do aviso "Nova versão disponível", este não tem "Agora não".
 * - o banco está atrás do app (app_config.versao_banco < VERSAO_BANCO_ESPERADA, ou sem a linha): falta aplicar a
 *   migração. Só o nível Edição vê; os outros não têm o que fazer com o aviso.
 */
export default function AvisoVersao() {
  const motivo = useMotivoDoBloqueio();
  const { editor } = useSessao();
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

  if (motivo === 'banco') {
    if (!editor) return null;
    return (
      <div className="faixa versao-exigida banco-atrasado" role="alert">
        <DatabaseZap aria-hidden />
        <span>O banco ainda não recebeu a última atualização. Avise o administrador.</span>
      </div>
    );
  }
  if (motivo !== 'app') return null;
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
