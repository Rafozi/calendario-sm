import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { limparCacheDeDados } from '../dados/cacheOffline';
import { buscarMeuUsuario } from '../dados/cadastros';
import { supabase } from '../dados/supabase';
import { ehErroDeRede } from './erroDeRede';
import {
  acessoParaAbrir, apagarSessaoGuardada, decidirAcesso, esquecerAcesso, lerAcessoSalvo, salvarAcesso,
  uidDaSessaoGuardada, type Consulta,
} from './sessaoOffline';
import { acessoEfetivo } from '../dominio/acesso';
import type { Nivel, Usuario } from '../dominio/tipos';

interface Sessao {
  carregando: boolean; usuario: Usuario | null;
  /**
   * O perfil de acesso como vale para esta pessoa (`acessoEfetivo`): para quem administra, sem horizonte e sem tipos
   * ocultos, seja qual for o grau. `editor` é a única pergunta de "pode editar": perfil Mestre Representante ou administrador.
   */
  nivel: Nivel | null; editor: boolean;
  recuperandoSenha: boolean; sair(): Promise<void>; recarregar(): Promise<void>;
  /** o servidor não confirmou a conta (erro que não é de rede): mostrar "Tentar de novo", não o login */
  falhou: boolean;
}
const Ctx = createContext<Sessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  // Abre na hora com a cópia do aparelho, se for da mesma pessoa da sessão guardada; o servidor confirma
  // em segundo plano. Sem isso, com o token vencido e sem internet, o app ficava ~25 s em "Carregando…".
  const [inicial] = useState(() => acessoParaAbrir(lerAcessoSalvo(), uidDaSessaoGuardada()));
  const [carregando, setCarregando] = useState(!inicial);
  const [usuario, setUsuario] = useState<Usuario | null>(inicial?.usuario ?? null);
  const [nivelGravado, setNivel] = useState<Nivel | null>(inicial?.nivel ?? null);
  const nivel = useMemo(() => (usuario && nivelGravado ? acessoEfetivo(usuario, nivelGravado) : nivelGravado), [usuario, nivelGravado]);
  // No fluxo PKCE o link de recuperação volta como ?code=…&recuperar=1; o evento
  // PASSWORD_RECOVERY nem sempre é emitido, então a query string é a fonte confiável.
  const [recuperandoSenha, setRecuperandoSenha] = useState(
    () => new URLSearchParams(location.search).has('recuperar'));

  // a conta ainda não foi confirmada pelo servidor (cópia do aparelho ou erro): tentar de novo
  const [pendente, setPendente] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    const { data, error: erroSessao } = await supabase.auth.getSession();
    const uid = data.session?.user.id ?? null;
    let consulta: Consulta = { tipo: 'ok', acesso: null };
    if (uid) {
      try { consulta = { tipo: 'ok', acesso: await buscarMeuUsuario(uid) }; }
      catch (e) { consulta = ehErroDeRede(e) ? { tipo: 'rede' } : { tipo: 'erro' }; }
    } else if (erroSessao) {
      // não deu para conferir a sessão: token vencido e sem internet, ou o servidor de login falhou
      consulta = ehErroDeRede(erroSessao) ? { tipo: 'rede' } : { tipo: 'erro' };
    }
    if (meu !== pedido.current) return; // outra conferência mais nova já está em andamento
    const semSessaoConferida = !uid && consulta.tipo !== 'ok';
    const r = decidirAcesso(uid ?? (semSessaoConferida ? uidDaSessaoGuardada() : null),
      consulta, lerAcessoSalvo(), semSessaoConferida && consulta.tipo === 'rede');
    if (consulta.tipo === 'ok') { if (r.acesso) salvarAcesso(r.acesso); else esquecerAcesso(); }
    setUsuario(r.acesso?.usuario ?? null);
    setNivel(r.acesso?.nivel ?? null);
    setPendente(r.offline || r.falhou);
    setFalhou(r.falhou);
    setCarregando(false);
  }, []);

  // sem confirmação do servidor: tenta de novo quando a rede volta ou quando o app volta para a frente
  useEffect(() => {
    if (!pendente) return;
    const aoVoltar = () => { if (document.visibilityState === 'visible') recarregar(); };
    window.addEventListener('online', aoVoltar);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      window.removeEventListener('online', aoVoltar);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [pendente, recarregar]);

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

  // Sair vale na hora, mesmo sem internet: zera a tela, apaga a cópia do cadastro, os dados offline
  // (celular compartilhado) e a sessão guardada. O signOut é só deste aparelho (scope local, que não
  // precisa do servidor) e não é esperado além de 3 s, porque o cliente pode estar travado renovando o token.
  const sair = useCallback(async () => {
    pedido.current++;
    setUsuario(null); setNivel(null); setPendente(false); setFalhou(false); setCarregando(false);
    esquecerAcesso(); limparCacheDeDados();
    apagarSessaoGuardada(); // já: se o app for fechado antes de o signOut terminar, continua fora
    // O signOut segue em segundo plano mesmo depois dos 3 s: se o cliente estiver renovando o token
    // e conseguir, ele roda logo depois e apaga a sessão renovada.
    await Promise.race([
      supabase.auth.signOut({ scope: 'local' }).catch(() => undefined),
      new Promise((ok) => setTimeout(ok, 3000)),
    ]);
    apagarSessaoGuardada();
  }, []);
  const editor = nivel?.tipo === 'edicao' && !!usuario?.ativo;
  // mesmo objeto enquanto nada muda: os consumidores não renderizam de novo à toa
  const valor = useMemo(() => ({ carregando, usuario, nivel, editor, recuperandoSenha, sair, recarregar, falhou }),
    [carregando, usuario, nivel, editor, recuperandoSenha, sair, recarregar, falhou]);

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
