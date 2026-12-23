import { useCallback, useEffect, useRef, useState } from 'react';
import { lerCache, salvarCache } from '../dados/cacheOffline';
import { gravarOrdemDoDia, listarOrdemDoDia } from '../dados/ordemDoDia';
import { SEM_ORDEM, type OrdemDoDia } from '../dominio/ordem';
import type { DataISO } from '../dominio/tipos';
import { avisar } from './componentes/Retorno';
import { chaveDoIntervalo, ehErroDeRede } from './erroDeRede';

/** Está com internet? Acompanha os eventos online/offline do navegador. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const ok = () => setOnline(true);
    const sem = () => setOnline(false);
    addEventListener('online', ok); addEventListener('offline', sem);
    return () => { removeEventListener('online', ok); removeEventListener('offline', sem); };
  }, []);
  return online;
}

/**
 * A ordem gravada dos dias do intervalo (ver src/dominio/ordem.ts). Busca de novo quando `atualizar` muda (passe a lista
 * de registros: quando ela recarrega, a ordem também). Qualquer falha na leitura deixa a ordem de sempre, sem erro na tela.
 * `gravar` é otimista: a tela muda na hora; se o banco recusar, volta como estava e avisa.
 */
export function useOrdemDoDia(de: DataISO, ate: DataISO, atualizar?: unknown) {
  const chave = `ordem:${chaveDoIntervalo(de, ate)}`;
  const [ordem, setOrdem] = useState<OrdemDoDia>(() => paraMapa(lerCache<[DataISO, string[]][]>(chave)?.dados));
  // gravações ainda em andamento: valem por cima do que a leitura trouxer (a leitura pode ter saído antes da gravação)
  const emGravacao = useRef(new Map<DataISO, string[]>());
  const pedido = useRef(0);
  const atual = useRef(ordem);
  useEffect(() => { atual.current = ordem; }, [ordem]);

  useEffect(() => {
    const meu = ++pedido.current;
    const copia = lerCache<[DataISO, string[]][]>(chave);
    if (copia) setOrdem(sobrepor(paraMapa(copia.dados), emGravacao.current));
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    listarOrdemDoDia(de, ate).then((m) => {
      if (meu !== pedido.current) return;
      setOrdem(sobrepor(m, emGravacao.current));
      salvarCache(chave, [...m]);
    }, () => { /* sem a ordem gravada, vale a ordem de sempre */ });
    const p = pedido;
    return () => { p.current++; }; // mudou o intervalo: ignora a resposta que ainda estiver chegando
  }, [de, ate, chave, atualizar]);

  const gravar = useCallback(async (data: DataISO, ids: string[]): Promise<boolean> => {
    const antes = atual.current.get(data);
    setOrdem((o) => comDia(o, data, ids));
    emGravacao.current.set(data, ids);
    try {
      await gravarOrdemDoDia(data, ids);
      salvarCache(chave, [...comDia(atual.current, data, ids)]);
      return true;
    } catch (e) {
      setOrdem((o) => comDia(o, data, antes));
      avisar(ehErroDeRede(e) ? 'Sem conexão: a ordem não foi gravada.' : 'Não foi possível gravar a ordem. Ela voltou a ser como estava.');
      return false;
    } finally {
      if (emGravacao.current.get(data) === ids) emGravacao.current.delete(data);
    }
  }, [chave]);

  return { ordem, gravar };
}

function paraMapa(linhas: [DataISO, string[]][] | undefined): OrdemDoDia {
  return Array.isArray(linhas) ? new Map(linhas) : SEM_ORDEM;
}
function sobrepor(base: OrdemDoDia, por: ReadonlyMap<DataISO, string[]>): OrdemDoDia {
  if (por.size === 0) return base;
  const m = new Map(base);
  for (const [d, ids] of por) m.set(d, ids);
  return m;
}
function comDia(o: OrdemDoDia, data: DataISO, ids: readonly string[] | undefined): OrdemDoDia {
  const m = new Map(o);
  if (ids) m.set(data, ids); else m.delete(data);
  return m;
}
