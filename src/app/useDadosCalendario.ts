import { useCallback, useEffect, useRef, useState } from 'react';
import { lerCache, salvarCache } from '../dados/cacheOffline';
import { listarRegistros } from '../dados/registros';
import type { DataISO, Registro, TipoRegistro } from '../dominio/tipos';
import { tiposEmCache } from './cacheTipos';
import { chaveDoIntervalo, ehErroDeRede } from './erroDeRede';

/** Ao voltar para o app ou reconectar, busca de novo no máximo uma vez a cada INTERVALO_MS. */
const INTERVALO_MS = 60_000;

/**
 * Chave da cópia offline: por mês, não por dia. A Lista pede "hoje − 366 até hoje + 800", que muda todo
 * dia; com a chave por mês a cópia de ontem continua valendo offline e o localStorage não enche.
 */

export function useDadosCalendario(de: DataISO, ate: DataISO) {
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [offlineDesde, setOfflineDesde] = useState<string | null>(null);
  /** Erro que não é falta de conexão (permissão, servidor), sem cópia offline para mostrar. */
  const [erro, setErro] = useState(false);
  const chave = chaveDoIntervalo(de, ate);
  // intervalo cuja busca já terminou: mudou o intervalo (outro mês), volta a "carregando" na hora
  const [pronto, setPronto] = useState<string | null>(null);
  // recarga pedida pela tela ("Tentar de novo"); as recargas em segundo plano não piscam "Carregando…"
  const [recarregando, setRecarregando] = useState(false);
  const carregando = pronto !== `${de}:${ate}` || recarregando;
  // só a resposta do pedido mais recente vale: trocar de mês rápido não deixa o mês anterior sobrescrever
  const pedido = useRef(0);
  const ultimaBusca = useRef(0);

  const buscar = useCallback(async () => {
    const meu = ++pedido.current;
    ultimaBusca.current = Date.now();
    // Cópia primeiro, rede depois: se o aparelho tem a cópia deste intervalo, ela aparece na hora e a
    // busca continua em segundo plano. Sem isso, sem internet (ou com o token vencido) a tela ficava
    // vazia por 7 a 30 s esperando a falha da rede para só então ler a cópia.
    const copia = lerCache<{ tipos: TipoRegistro[]; registros: Registro[] }>(chave);
    if (copia) {
      setTipos(copia.dados.tipos); setRegistros(copia.dados.registros);
      setPronto(`${de}:${ate}`);
      if (!navigator.onLine) setOfflineDesde(copia.salvoEm);
    }
    // sem internet não vai à rede (a renovação do login com token vencido levaria ~25 s para falhar)
    if (!navigator.onLine) {
      if (meu === pedido.current) {
        setOfflineDesde(copia?.salvoEm ?? new Date(0).toISOString()); setErro(false);
        setPronto(`${de}:${ate}`); setRecarregando(false);
      }
      return;
    }
    try {
      const [t, r] = await Promise.all([tiposEmCache(), listarRegistros(de, ate)]);
      if (meu !== pedido.current) return;
      setTipos(t); setRegistros(r); setOfflineDesde(null); setErro(false);
      salvarCache(chave, { tipos: t, registros: r });
    } catch (e) {
      if (meu !== pedido.current) return;
      const c = lerCache<{ tipos: TipoRegistro[]; registros: Registro[] }>(chave);
      if (c) { setTipos(c.dados.tipos); setRegistros(c.dados.registros); }
      if (ehErroDeRede(e)) {
        setOfflineDesde(c?.salvoEm ?? new Date(0).toISOString()); setErro(false);
      } else {
        setOfflineDesde(null); setErro(!c);
      }
    } finally {
      if (meu === pedido.current) { setPronto(`${de}:${ate}`); setRecarregando(false); }
    }
  }, [de, ate, chave]);

  const recarregar = useCallback(() => { setRecarregando(true); return buscar(); }, [buscar]);

  useEffect(() => {
    buscar();
    const p = pedido;
    return () => { p.current++; }; // desmontou ou mudou o intervalo: ignora o que ainda estiver chegando
  }, [buscar]);

  // atualizar sozinho, sem piscar "Carregando…": ao voltar para o app (o PWA no iPhone fica dias aberto) e ao reconectar
  useEffect(() => {
    const talvez = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - ultimaBusca.current < INTERVALO_MS) return;
      buscar();
    };
    const reconectou = () => { buscar(); };
    document.addEventListener('visibilitychange', talvez);
    addEventListener('online', reconectou);
    return () => { document.removeEventListener('visibilitychange', talvez); removeEventListener('online', reconectou); };
  }, [buscar]);

  return { tipos, registros, carregando, offlineDesde, erro, recarregar };
}
