import { useCallback, useEffect, useRef, useState } from 'react';
import { avisar } from './componentes/Retorno';

/** Busca dados ao abrir a tela, com estado de carregando e de erro. `recarregar` busca de novo. */
export function useCarregar<T>(buscar: () => Promise<T>) {
  const [dados, setDados] = useState<T | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const ref = useRef(buscar);
  useEffect(() => { ref.current = buscar; });
  // só a resposta do pedido mais recente vale (dois "Tentar de novo" seguidos, ou a tela saiu)
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    try { const d = await ref.current(); if (meu === pedido.current) { setDados(d); setErro(false); } }
    catch { if (meu === pedido.current) setErro(true); }
    finally { if (meu === pedido.current) setCarregando(false); }
  }, []);
  useEffect(() => {
    recarregar();
    const p = pedido;
    return () => { p.current++; };
  }, [recarregar]);

  const tentarDeNovo = useCallback(() => { setCarregando(true); setErro(false); recarregar(); }, [recarregar]);
  return { dados, carregando, erro, recarregar, tentarDeNovo };
}

/**
 * Para as ações da tela (salvar, excluir): mostra o retorno de sucesso no topo e guarda a mensagem de erro.
 * Devolve true se deu certo.
 */
export function useAcao() {
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const executar = useCallback(async (acao: () => Promise<unknown>, ok: string, falha: string) => {
    setErro(''); setOcupado(true);
    try { await acao(); if (ok) avisar(ok); return true; }
    catch { setErro(navigator.onLine ? falha : 'Sem conexão. Tente de novo quando a internet voltar.'); return false; }
    finally { setOcupado(false); }
  }, []);
  return { erro, ocupado, executar, limparErro: () => setErro('') };
}
