import { useCallback, useEffect, useState } from 'react';
import { lerCache, salvarCache } from '../dados/cacheOffline';
import { listarTipos } from '../dados/cadastros';
import { listarRegistros } from '../dados/registros';
import type { DataISO, Registro, TipoRegistro } from '../dominio/tipos';

export function useDadosCalendario(de: DataISO, ate: DataISO) {
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [offlineDesde, setOfflineDesde] = useState<string | null>(null);
  const chave = `dados:${de}:${ate}`;

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [t, r] = await Promise.all([listarTipos(), listarRegistros(de, ate)]);
      setTipos(t); setRegistros(r); setOfflineDesde(null);
      salvarCache(chave, { tipos: t, registros: r });
    } catch {
      const c = lerCache<{ tipos: TipoRegistro[]; registros: Registro[] }>(chave);
      if (c) { setTipos(c.dados.tipos); setRegistros(c.dados.registros); }
      setOfflineDesde(c?.salvoEm ?? new Date(0).toISOString());
    } finally {
      setCarregando(false);
    }
  }, [de, ate, chave]);

  useEffect(() => { recarregar(); }, [recarregar]);
  return { tipos, registros, carregando, offlineDesde, recarregar };
}
