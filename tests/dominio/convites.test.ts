import { expect, test } from 'vitest';
import { ehLinkDoMestre, linkConvite, mensagemWhatsApp, nomeDoLink, statusConvite, urlWhatsApp } from '../../src/dominio/convites';
import type { Convite } from '../../src/dominio/tipos';

const c = (extra: Partial<Convite> = {}): Convite => ({
  id: '1', token: 'abc', nivel_id: null, grau_fixo: null, expira_em: '2027-01-10T00:00:00Z',
  max_usos: null, usos: 0, revogado: false, criado_em: '', ...extra,
});
const agora = new Date('2027-01-05T00:00:00Z');

test('statusConvite', () => {
  expect(statusConvite(c(), agora)).toBe('ativo');
  expect(statusConvite(c({ expira_em: '2027-01-01T00:00:00Z' }), agora)).toBe('expirado');
  expect(statusConvite(c({ max_usos: 2, usos: 2 }), agora)).toBe('esgotado');
  expect(statusConvite(c({ revogado: true, max_usos: 1, usos: 1 }), agora)).toBe('revogado');
});

test('linkConvite usa hash route', () => {
  expect(linkConvite('abc', 'https://fulano.github.io', '/calendario-sm/'))
    .toBe('https://fulano.github.io/calendario-sm/#/convite/abc');
});

test('mensagem e url do WhatsApp', () => {
  const msg = mensagemWhatsApp('https://x/#/convite/abc', false);
  expect(msg).toContain('https://x/#/convite/abc');
  expect(msg).toContain('o grau em que está');
  expect(msg).not.toContain('Mestre Representante');
  const doMestre = mensagemWhatsApp('https://x/#/convite/abc', true);
  expect(doMestre).toContain('https://x/#/convite/abc');
  expect(doMestre).toContain('Mestre Representante');
  expect(urlWhatsApp('a b')).toBe('https://wa.me/?text=a%20b');
});

test('link geral e link do Mestre Representante', () => {
  expect(ehLinkDoMestre(c())).toBe(false);
  expect(nomeDoLink(c())).toBe('Link geral');
  // convite antigo, de antes da coluna: conta como geral
  expect(nomeDoLink({})).toBe('Link geral');
  expect(ehLinkDoMestre(c({ grau_fixo: 'mestre_representante' }))).toBe(true);
  expect(nomeDoLink(c({ grau_fixo: 'mestre_representante' }))).toBe('Link do Mestre Representante');
});
