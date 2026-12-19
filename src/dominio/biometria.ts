/** Erro devolvido pelo Supabase (AuthError) ou pelo navegador (WebAuthnError). */
export interface ErroBiometria { code?: string; name?: string; message?: string }

const GENERICA = 'Não foi possível usar a biometria. Tente de novo ou entre com a senha.';

const POR_CODIGO: Record<string, string> = {
  webauthn_credential_not_found:
    'Este aparelho não tem biometria cadastrada para o calendário. Entre com a senha e ative em Minha conta.',
  webauthn_credential_exists: 'A biometria deste aparelho já está ativa.',
  ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED: 'A biometria deste aparelho já está ativa.',
  too_many_passkeys: 'Limite de aparelhos atingido. Remova um em Minha conta.',
  passkey_disabled: 'A biometria está desligada no servidor.',
  webauthn_challenge_expired: 'O tempo acabou. Tente de novo.',
  webauthn_challenge_not_found: 'O tempo acabou. Tente de novo.',
};

export function mensagemErroBiometria(erro: ErroBiometria | null): string {
  if (!erro) return GENERICA;
  // Cancelar o diálogo do aparelho: o supabase-js repassa o NotAllowedError do navegador
  // (code ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY) ou ERROR_CEREMONY_ABORTED num abort.
  if (erro.name === 'NotAllowedError' || erro.name === 'AbortError' || erro.code === 'ERROR_CEREMONY_ABORTED') {
    return 'Biometria cancelada.';
  }
  return (erro.code && POR_CODIGO[erro.code]) || GENERICA;
}

export const chaveOfertaDispensada = (userId: string) => `biometria-oferta-dispensada:${userId}`;
