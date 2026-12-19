import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { buscarMeuUsuario } from '../dados/cadastros';
import { supabase } from '../dados/supabase';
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

  const recarregar = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user.id;
    const r = uid ? await buscarMeuUsuario(uid).catch(() => null) : null;
    setUsuario(r?.usuario ?? null);
    setNivel(r?.nivel ?? null);
    setCarregando(false);
  }, []);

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

  const sair = async () => { await supabase.auth.signOut(); };
  const editor = nivel?.tipo === 'edicao' && !!usuario?.ativo;

  return (
    <Ctx.Provider value={{ carregando, usuario, nivel, editor, recuperandoSenha, sair, recarregar }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSessao(): Sessao {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSessao fora do SessaoProvider');
  return s;
}
