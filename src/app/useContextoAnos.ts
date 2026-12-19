import { useCallback, useEffect, useState } from 'react';
import { listarTipos } from '../dados/cadastros';
import { listarPremissas } from '../dados/premissas';
import { listarRegistros } from '../dados/registros';
import type { Premissa } from '../dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../dominio/tipos';

/** Premissas, tipos e registros para validar os anos pedidos (com 1 ano de margem de cada lado). */
export function useContextoAnos(anos: number[]) {
  const [premissas, setPremissas] = useState<Premissa[]>([]);
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const validos = anos.filter((a) => Number.isFinite(a));
  const de = validos.length ? `${Math.min(...validos) - 1}-01-01` : '';
  const ate = validos.length ? `${Math.max(...validos) + 1}-12-31` : '';

  const recarregar = useCallback(async () => {
    if (!de) return;
    setCarregando(true); setErro('');
    try {
      const [p, t, r] = await Promise.all([listarPremissas(), listarTipos(), listarRegistros(de, ate)]);
      setPremissas(p); setTipos(t); setRegistros(r);
    } catch {
      setErro('Não foi possível carregar as premissas.');
    } finally {
      setCarregando(false);
    }
  }, [de, ate]);

  useEffect(() => { recarregar(); }, [recarregar]);
  return { premissas, tipos, registros, carregando, erro, recarregar };
}
