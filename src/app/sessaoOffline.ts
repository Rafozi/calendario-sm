import type { Nivel, Usuario } from '../dominio/tipos';

/**
 * Cópia do usuário e do nível no aparelho, para o app abrir sem internet em vez de cair no login.
 * Guarda só o cadastro (nome, nível); o token continua sendo do supabase-js. Apagada ao sair da conta.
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

export type Consulta =
  | { tipo: 'ok'; acesso: Acesso | null }   // o servidor respondeu (null = sem cadastro)
  | { tipo: 'rede' }                         // falhou por falta de conexão
  | { tipo: 'erro' };                        // falhou por outro motivo

/**
 * Decide quem está usando o app.
 * - uid: o usuário da sessão do supabase-js (null se não há sessão).
 * - sessaoSemRede: não deu para conferir a sessão por falta de rede (token vencido e sem internet).
 * Devolve o acesso e se ele veio da cópia do aparelho (offline: tentar de novo quando a rede voltar).
 */
export function decidirAcesso(uid: string | null, consulta: Consulta, salvo: Acesso | null, sessaoSemRede = false):
  { acesso: Acesso | null; offline: boolean } {
  if (uid && consulta.tipo === 'ok') return { acesso: consulta.acesso, offline: false };
  const copiaValida = salvo && (!uid || salvo.usuario.id === uid) ? salvo : null;
  if (consulta.tipo === 'rede' && (uid || sessaoSemRede) && copiaValida) return { acesso: copiaValida, offline: true };
  return { acesso: null, offline: false };
}
