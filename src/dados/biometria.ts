import { mensagemErroBiometria, type ErroBiometria } from '../dominio/biometria';
import { supabase } from './supabase';

export interface AparelhoBiometria { id: string; nome: string; criadaEm: string; usadaEm: string | null }

function falhar(error: ErroBiometria): never {
  throw new Error(mensagemErroBiometria(error));
}

let servidor: Promise<boolean> | null = null;

/** O Supabase está com passkeys ligadas? (`/auth/v1/settings` → `passkeys_enabled`; uma consulta por carga do app) */
function servidorTemBiometria(): Promise<boolean> {
  servidor ??= fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
  })
    .then((r) => (r.ok ? r.json() : {}))
    .then((s: { passkeys_enabled?: boolean }) => s.passkeys_enabled === true)
    .catch(() => { servidor = null; return false; });
  return servidor;
}

/** Há autenticador de plataforma (Face ID, digital…) com verificação do usuário e o servidor aceita passkeys. */
export async function suportaBiometria(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    const [aparelho, noServidor] = await Promise.all([
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(), servidorTemBiometria()]);
    return aparelho && noServidor;
  } catch {
    return false;
  }
}

export async function ativarBiometria(): Promise<void> {
  const { error } = await supabase.auth.registerPasskey();
  if (error) falhar(error);
}

export async function entrarComBiometria(): Promise<void> {
  const { error } = await supabase.auth.signInWithPasskey();
  if (error) falhar(error);
}

export async function listarBiometrias(): Promise<AparelhoBiometria[]> {
  const { data, error } = await supabase.auth.passkey.list();
  if (error) falhar(error);
  return (data ?? []).map((p) => ({
    id: p.id, nome: p.friendly_name ?? '', criadaEm: p.created_at, usadaEm: p.last_used_at ?? null,
  }));
}

export async function removerBiometria(id: string): Promise<void> {
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
  if (error) falhar(error);
}
