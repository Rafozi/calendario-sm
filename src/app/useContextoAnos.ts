import { useCallback, useEffect, useRef, useState } from 'react';
import { listarPremissas } from '../dados/premissas';
import { listarRegistros } from '../dados/registros';
import type { Premissa } from '../dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../dominio/tipos';
import { lerCache, salvarCache } from '../dados/cacheOffline';
import { tiposEmCache } from './cacheTipos';
import { ehErroDeRede } from './erroDeRede';

type Contexto = { premissas: Premissa[]; tipos: TipoRegistro[]; registros: Registro[] };
export const SEM_CONEXAO = 'Sem conexão. Tente de novo quando a internet voltar.';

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
    const chave = `contexto:${de}:${ate}`;
    // cópia primeiro (aparece na hora, também sem internet), rede depois
    const copia = lerCache<Contexto>(chave);
    const usarCopia = () => {
      if (!copia) return false;
      setPremissas(copia.dados.premissas); setTipos(copia.dados.tipos); setRegistros(copia.dados.registros);
      return true;
    };
    try {
      // sem internet não vai à rede: com o token vencido, a renovação do login tentaria por ~25 s antes de falhar
      if (!navigator.onLine) {
        if (meu === pedido.current) setErro(usarCopia() ? '' : SEM_CONEXAO);
        return;
      }
      if (copia && meu === pedido.current) usarCopia();
      const [p, t, r] = await Promise.all([listarPremissas(), tiposEmCache(), listarRegistros(de, ate)]);
      if (meu !== pedido.current) return;
      setPremissas(p); setTipos(t); setRegistros(r); setErro('');
      salvarCache<Contexto>(chave, { premissas: p, tipos: t, registros: r });
    } catch (e) {
      if (meu !== pedido.current) return;
      if (ehErroDeRede(e)) setErro(usarCopia() ? '' : SEM_CONEXAO);
      else setErro('Não foi possível carregar as premissas.');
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
