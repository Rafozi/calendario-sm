import { describe, expect, it } from 'vitest';
import { chaveOfertaDispensada, mensagemErroBiometria } from '../../src/dominio/biometria';

describe('mensagemErroBiometria', () => {
  it('cancelamento (NotAllowedError) → Biometria cancelada.', () => {
    expect(mensagemErroBiometria({ name: 'NotAllowedError', code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', message: 'x' }))
      .toBe('Biometria cancelada.');
  });
  it('cancelamento por abort → Biometria cancelada.', () => {
    expect(mensagemErroBiometria({ name: 'AbortError', code: 'ERROR_CEREMONY_ABORTED' })).toBe('Biometria cancelada.');
  });
  it('webauthn_credential_not_found', () => {
    expect(mensagemErroBiometria({ code: 'webauthn_credential_not_found' }))
      .toBe('Este aparelho não tem biometria cadastrada para o calendário. Entre com a senha e ative em Minha conta.');
  });
  it('webauthn_credential_exists', () => {
    expect(mensagemErroBiometria({ code: 'webauthn_credential_exists' })).toBe('A biometria deste aparelho já está ativa.');
  });
  it('autenticador já registrado (InvalidStateError) → já está ativa', () => {
    expect(mensagemErroBiometria({ name: 'InvalidStateError', code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' }))
      .toBe('A biometria deste aparelho já está ativa.');
  });
  it('too_many_passkeys', () => {
    expect(mensagemErroBiometria({ code: 'too_many_passkeys' })).toBe('Limite de aparelhos atingido. Remova um em Minha conta.');
  });
  it('passkey_disabled', () => {
    expect(mensagemErroBiometria({ code: 'passkey_disabled' })).toBe('A biometria está desligada no servidor.');
  });
  it('webauthn_challenge_expired', () => {
    expect(mensagemErroBiometria({ code: 'webauthn_challenge_expired' })).toBe('O tempo acabou. Tente de novo.');
  });
  it('webauthn_challenge_not_found', () => {
    expect(mensagemErroBiometria({ code: 'webauthn_challenge_not_found' })).toBe('O tempo acabou. Tente de novo.');
  });
  it('webauthn_verification_failed e desconhecidos → mensagem genérica', () => {
    const generica = 'Não foi possível usar a biometria. Tente de novo ou entre com a senha.';
    expect(mensagemErroBiometria({ code: 'webauthn_verification_failed' })).toBe(generica);
    expect(mensagemErroBiometria({ code: 'qualquer_coisa', message: 'boom' })).toBe(generica);
    expect(mensagemErroBiometria(null)).toBe(generica);
  });
});

describe('chaveOfertaDispensada', () => {
  it('inclui o id da pessoa', () => {
    expect(chaveOfertaDispensada('abc-123')).toBe('biometria-oferta-dispensada:abc-123');
  });
});
