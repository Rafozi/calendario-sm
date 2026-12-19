import { mensagemErroBiometria, type ErroBiometria } from '../dominio/biometria';
import { supabase } from './supabase';

export interface AparelhoBiometria { id: string; nome: string; criadaEm: string; usadaEm: string | null }

function falhar(error: ErroBiometria): never {
  throw new Error(mensagemErroBiometria(error));
}

/** Há autenticador de plataforma (Face ID, digital, Windows Hello) com verificação do usuário. */
export async function suportaBiometria(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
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
