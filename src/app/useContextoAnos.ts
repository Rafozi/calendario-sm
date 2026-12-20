import { useCallback, useEffect, useRef, useState } from 'react';
import { listarPremissas } from '../dados/premissas';
import { listarRegistros } from '../dados/registros';
import type { Premissa } from '../dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../dominio/tipos';
import { tiposEmCache } from './cacheTipos';

/** Premissas, tipos e registros para validar os anos pedidos (com 1 ano de margem de cada lado). */
export function useContextoAnos(anos: number[]) {
  const [premissas, setPremissas] = useState<Premissa[]>([]);
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [erro, setErro] = useState('');
  const validos = anos.filter((a) => Number.isFinite(a));
  const de = validos.length ? `${Math.min(...validos) - 1}-01-01` : '';
  const ate = validos.length ? `${Math.max(...validos) + 1}-12-31` : '';
  // só a resposta do pedido mais recente vale (trocar de ano rápido no Premissas)
  const pedido = useRef(0);
  const [pronto, setPronto] = useState<string | null>(null);
  const [recarregando, setRecarregando] = useState(false);
  const carregando = !de || pronto !== `${de}:${ate}` || recarregando;

  const buscar = useCallback(async () => {
    if (!de) return;
    const meu = ++pedido.current;
    try {
      const [p, t, r] = await Promise.all([listarPremissas(), tiposEmCache(), listarRegistros(de, ate)]);
      if (meu !== pedido.current) return;
      setPremissas(p); setTipos(t); setRegistros(r); setErro('');
    } catch {
      if (meu === pedido.current) setErro('Não foi possível carregar as premissas.');
    } finally {
      if (meu === pedido.current) { setPronto(`${de}:${ate}`); setRecarregando(false); }
    }
  }, [de, ate]);

  const recarregar = useCallback(async () => { if (!de) return; setRecarregando(true); await buscar(); }, [de, buscar]);

  useEffect(() => {
    buscar();
    const p = pedido;
    return () => { p.current++; };
  }, [buscar]);
  return { premissas, tipos, registros, carregando, erro, recarregar };
}
