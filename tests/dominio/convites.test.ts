import { expect, test } from 'vitest';
import { linkConvite, mensagemWhatsApp, statusConvite, urlWhatsApp } from '../../src/dominio/convites';
import type { Convite } from '../../src/dominio/tipos';

const c = (extra: Partial<Convite> = {}): Convite => ({
  id: '1', token: 'abc', nivel_id: 3, expira_em: '2027-01-10T00:00:00Z',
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
  expect(linkConvite('abc', 'https://fulano.github.io', '/calendario-mr/'))
    .toBe('https://fulano.github.io/calendario-mr/#/convite/abc');
});

test('mensagem e url do WhatsApp', () => {
  const msg = mensagemWhatsApp('https://x/#/convite/abc', 'Visualização Parcial 1');
  expect(msg).toContain('https://x/#/convite/abc');
  expect(msg).toContain('Visualização Parcial 1');
  expect(urlWhatsApp('a b')).toBe('https://wa.me/?text=a%20b');
});
