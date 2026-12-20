import type { Nivel, Usuario } from '../dominio/tipos';

/**
 * Cópia do usuário e do nível no aparelho, para o app abrir na hora (e sem internet) em vez de
 * esperar o servidor ou cair no login. Guarda só o cadastro (nome, nível); o token continua sendo
 * do supabase-js. Apagada ao sair da conta.
 */
export interface Acesso { usuario: Usuario; nivel: Nivel }
const CHAVE = 'calmr:sessao-offline';

export function lerAcessoSalvo(): Acesso | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? 'null');
    return v && v.usuario?.id && v.nivel ? v as Acesso : null;
  } catch { return null; }
}
export function salvarAcesso(a: Acesso): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(a)); } catch { /* cota cheia: ignora */ }
}
export function esquecerAcesso(): void {
  try { localStorage.removeItem(CHAVE); } catch { /* ignora */ }
}

/** Chaves em que o supabase-js guarda a sessão (sb-<projeto>-auth-token). */
const CHAVE_SESSAO = /^sb-.+-auth-token$/;

interface Armazenamento { readonly length: number; key(i: number): string | null; getItem(k: string): string | null }

/**
 * O usuário da sessão guardada pelo supabase-js, lido direto do aparelho, sem esperar o cliente
 * (que, com o token vencido e sem internet, leva ~25 s tentando renovar antes de responder).
 */
export function uidDaSessaoGuardada(armazenamento: Armazenamento = localStorage): string | null {
  try {
    for (let i = 0; i < armazenamento.length; i++) {
      const k = armazenamento.key(i);
      if (!k || !CHAVE_SESSAO.test(k)) continue;
      const v = JSON.parse(armazenamento.getItem(k) ?? 'null');
      const id = v?.user?.id ?? v?.currentSession?.user?.id;
      if (typeof id === 'string') return id;
    }
  } catch { /* ignora */ }
  return null;
}

/** Apaga a sessão guardada pelo supabase-js: sair funciona mesmo sem internet e com o cliente travado. */
export function apagarSessaoGuardada(armazenamento: Storage = localStorage): void {
  try {
    const chaves: string[] = [];
    for (let i = 0; i < armazenamento.length; i++) {
      const k = armazenamento.key(i);
      if (k && (CHAVE_SESSAO.test(k) || /^sb-.+-auth-token-code-verifier$/.test(k))) chaves.push(k);
    }
    chaves.forEach((k) => armazenamento.removeItem(k));
  } catch { /* ignora */ }
}

/** A cópia serve para abrir o app na hora se for da mesma pessoa da sessão guardada. */
export function acessoParaAbrir(salvo: Acesso | null, uidGuardado: string | null): Acesso | null {
  return salvo && uidGuardado && salvo.usuario.id === uidGuardado ? salvo : null;
}

export type Consulta =
  | { tipo: 'ok'; acesso: Acesso | null }   // o servidor respondeu (null = sem cadastro)
  | { tipo: 'rede' }                         // falhou por falta de conexão
  | { tipo: 'erro' };                        // falhou por outro motivo (servidor, permissão…)

export interface Decisao {
  acesso: Acesso | null;
  /** o acesso veio da cópia porque faltou rede: tentar de novo quando a rede voltar */
  offline: boolean;
  /** o servidor falhou sem ser por rede: não mandar para o login, oferecer "Tentar de novo" */
  falhou: boolean;
}

/**
 * Decide quem está usando o app.
 * - uid: o usuário da sessão do supabase-js (null se não há sessão).
 * - sessaoSemRede: não deu para conferir a sessão por falta de rede (token vencido e sem internet).
 */
export function decidirAcesso(uid: string | null, consulta: Consulta, salvo: Acesso | null, sessaoSemRede = false): Decisao {
  if (uid && consulta.tipo === 'ok') return { acesso: consulta.acesso, offline: false, falhou: false };
  const copiaValida = salvo && (!uid || salvo.usuario.id === uid) ? salvo : null;
  if (consulta.tipo === 'rede' && (uid || sessaoSemRede)) {
    return { acesso: copiaValida, offline: !!copiaValida, falhou: !copiaValida };
  }
  // há sessão, mas o servidor deu erro: não é motivo para pedir login de novo
  if (consulta.tipo === 'erro' && uid) return { acesso: copiaValida, offline: false, falhou: true };
  return { acesso: null, offline: false, falhou: false };
}
