import { useCallback, useEffect, useRef, useState } from 'react';
import { listarPremissas, type PremissaLida } from '../dados/premissas';
import { listarRegistros } from '../dados/registros';
import type { Registro, TipoRegistro } from '../dominio/tipos';
import { lerCache, salvarCache } from '../dados/cacheOffline';
import { tiposEmCache } from './cacheTipos';
import { SEM_CONEXAO, ehErroDeRede } from './erroDeRede';

type Contexto = { premissas: PremissaLida[]; tipos: TipoRegistro[]; registros: Registro[] };
export { SEM_CONEXAO };

/** Premissas, tipos e registros para validar os anos pedidos (com 1 ano de margem de cada lado). */
export function useContextoAnos(anos: number[]) {
  const [premissas, setPremissas] = useState<PremissaLida[]>([]);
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

  /** Desde quando valem os dados na tela, quando não vieram do servidor agora (cópia do aparelho, ou a recarga falhou). */
  const [offlineDesde, setOfflineDesde] = useState<string | null>(null);
  /**
   * Intervalo cujos dados na tela são a resposta do servidor ao último pedido. Enquanto a rede não responde (a tela
   * mostra a cópia do aparelho) ou quando o pedido falha, fica nulo: quem vai GRAVAR a partir destes dados (o
   * formulário de premissa) só pode partir deles com `doServidor` (auditoria 7, M1).
   */
  const [servidor, setServidor] = useState<string | null>(null);

  /** `recarga`: a tela já mostra dados buscados no servidor (depois de salvar, suspender…) e pede os de agora. */
  const buscar = useCallback(async (recarga = false) => {
    if (!de) return;
    const meu = ++pedido.current;
    const chave = `contexto:${de}:${ate}`;
    const copia = lerCache<Contexto>(chave);
    // Sem rede: fica o que a tela tem e o aviso diz de quando é. Na primeira carga isso é a cópia do aparelho; numa
    // recarga a cópia NÃO é reaplicada, porque é de antes da ação que pediu a recarga e desfaria na tela o que o
    // editor acabou de fazer (auditoria 6, M2).
    const semRede = () => {
      setServidor(null);
      if (!copia) { setErro(SEM_CONEXAO); return; }
      if (!recarga) { setPremissas(copia.dados.premissas); setTipos(copia.dados.tipos); setRegistros(copia.dados.registros); }
      setErro(''); setOfflineDesde(copia.salvoEm);
    };
    try {
      // sem internet não vai à rede: com o token vencido, a renovação do login tentaria por ~25 s antes de falhar
      if (!navigator.onLine) {
        if (meu === pedido.current) semRede();
        return;
      }
      // cópia primeiro (aparece na hora), rede depois
      if (copia && !recarga && meu === pedido.current) {
        setPremissas(copia.dados.premissas); setTipos(copia.dados.tipos); setRegistros(copia.dados.registros);
      }
      const [p, t, r] = await Promise.all([listarPremissas(), tiposEmCache(), listarRegistros(de, ate)]);
      if (meu !== pedido.current) return;
      setPremissas(p); setTipos(t); setRegistros(r); setErro(''); setOfflineDesde(null); setServidor(`${de}:${ate}`);
      salvarCache<Contexto>(chave, { premissas: p, tipos: t, registros: r });
    } catch (e) {
      if (meu !== pedido.current) return;
      if (ehErroDeRede(e)) semRede();
      else { setServidor(null); setErro('Não foi possível carregar as premissas.'); }
    } finally {
      if (meu === pedido.current) { setPronto(`${de}:${ate}`); setRecarregando(false); }
    }
  }, [de, ate]);

  const recarregar = useCallback(async () => { if (!de) return; setRecarregando(true); await buscar(true); }, [de, buscar]);

  useEffect(() => {
    setOfflineDesde(null);
    buscar();
    const p = pedido;
    return () => { p.current++; };
  }, [buscar]);

  // a internet voltou: troca a cópia pelos dados de agora, sem piscar "Carregando…"
  useEffect(() => {
    if (!offlineDesde) return;
    const reconectou = () => { buscar(true); };
    addEventListener('online', reconectou);
    return () => removeEventListener('online', reconectou);
  }, [offlineDesde, buscar]);

  const doServidor = !carregando && !!de && servidor === `${de}:${ate}`;
  /**
   * Ainda não há dados destes anos para mostrar (a primeira carga, ou a troca de ano). Numa recarga (`recarregar`)
   * fica false: a tela pode continuar mostrando o que tem em vez de trocar tudo por "Carregando…" (auditoria 8).
   */
  const carregandoInicial = !de || pronto !== `${de}:${ate}`;
  return { premissas, tipos, registros, carregando, carregandoInicial, erro, recarregar, offlineDesde, doServidor };
}
