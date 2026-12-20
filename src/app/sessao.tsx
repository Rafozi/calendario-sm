import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { limparCacheDeDados } from '../dados/cacheOffline';
import { buscarMeuUsuario } from '../dados/cadastros';
import { supabase } from '../dados/supabase';
import { ehErroDeRede } from './erroDeRede';
import { decidirAcesso, esquecerAcesso, lerAcessoSalvo, salvarAcesso, type Consulta } from './sessaoOffline';
import type { Nivel, Usuario } from '../dominio/tipos';

interface Sessao {
  carregando: boolean; usuario: Usuario | null; nivel: Nivel | null; editor: boolean;
  recuperandoSenha: boolean; sair(): Promise<void>; recarregar(): Promise<void>;
}
const Ctx = createContext<Sessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [carregando, setCarregando] = useState(true);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [nivel, setNivel] = useState<Nivel | null>(null);
  // No fluxo PKCE o link de recuperação volta como ?code=…&recuperar=1; o evento
  // PASSWORD_RECOVERY nem sempre é emitido, então a query string é a fonte confiável.
  const [recuperandoSenha, setRecuperandoSenha] = useState(
    () => new URLSearchParams(location.search).has('recuperar'));

  // offline: o acesso veio da cópia do aparelho; tenta o servidor de novo quando a rede voltar
  const [offline, setOffline] = useState(false);

  const recarregar = useCallback(async () => {
    const { data, error: erroSessao } = await supabase.auth.getSession();
    const uid = data.session?.user.id ?? null;
    let consulta: Consulta = { tipo: 'ok', acesso: null };
    if (uid) {
      try { consulta = { tipo: 'ok', acesso: await buscarMeuUsuario(uid) }; }
      catch (e) { consulta = ehErroDeRede(e) ? { tipo: 'rede' } : { tipo: 'erro' }; }
    } else if (erroSessao && ehErroDeRede(erroSessao)) {
      consulta = { tipo: 'rede' }; // token vencido e sem internet para renovar
    }
    const r = decidirAcesso(uid, consulta, lerAcessoSalvo(), !uid && consulta.tipo === 'rede');
    if (consulta.tipo === 'ok') { if (r.acesso) salvarAcesso(r.acesso); else esquecerAcesso(); }
    setUsuario(r.acesso?.usuario ?? null);
    setNivel(r.acesso?.nivel ?? null);
    setOffline(r.offline);
    setCarregando(false);
  }, []);

  useEffect(() => {
    if (!offline) return;
    const aoVoltar = () => { recarregar(); };
    window.addEventListener('online', aoVoltar);
    return () => window.removeEventListener('online', aoVoltar);
  }, [offline, recarregar]);

  useEffect(() => {
    recarregar();
    const { data } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperandoSenha(true);
      if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'USER_UPDATED') {
        setTimeout(recarregar, 0); // fora do callback, como recomenda o supabase-js
      }
    });
    return () => data.subscription.unsubscribe();
  }, [recarregar]);

  // ao sair, apaga a cópia offline dos dados (celular compartilhado); as preferências do aparelho ficam
  const sair = useCallback(async () => { esquecerAcesso(); limparCacheDeDados(); await supabase.auth.signOut(); }, []);
  const editor = nivel?.tipo === 'edicao' && !!usuario?.ativo;
  // mesmo objeto enquanto nada muda: os consumidores não renderizam de novo à toa
  const valor = useMemo(() => ({ carregando, usuario, nivel, editor, recuperandoSenha, sair, recarregar }),
    [carregando, usuario, nivel, editor, recuperandoSenha, sair, recarregar]);

  return (
    <Ctx.Provider value={valor}>
      {children}
    </Ctx.Provider>
  );
}

export function useSessao(): Sessao {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSessao fora do SessaoProvider');
  return s;
}
