import { expect, test } from 'vitest';
import { decidirAcesso, type Acesso } from '../../src/app/sessaoOffline';

const a: Acesso = {
  usuario: { id: 'u1', nome: 'Ana', email: 'a@x', nivel_id: 1, ativo: true, convite_id: null, criado_em: '' },
  nivel: { id: 1, nome: 'Edição', tipo: 'edicao', horizonte_meses: null, ve_nao_confirmados: true },
};

test('com resposta do servidor, vale a resposta', () => {
  expect(decidirAcesso('u1', { tipo: 'ok', acesso: a }, null)).toEqual({ acesso: a, offline: false });
  expect(decidirAcesso('u1', { tipo: 'ok', acesso: null }, a)).toEqual({ acesso: null, offline: false });
});

test('sem rede e com sessão, usa a cópia do aparelho', () => {
  expect(decidirAcesso('u1', { tipo: 'rede' }, a)).toEqual({ acesso: a, offline: true });
  expect(decidirAcesso(null, { tipo: 'rede' }, a, true)).toEqual({ acesso: a, offline: true });
});

test('não usa a cópia de outro usuário, sem sessão nem em erro que não é de rede', () => {
  expect(decidirAcesso('u2', { tipo: 'rede' }, a).acesso).toBeNull();
  expect(decidirAcesso(null, { tipo: 'rede' }, a, false).acesso).toBeNull();
  expect(decidirAcesso('u1', { tipo: 'erro' }, a).acesso).toBeNull();
  expect(decidirAcesso('u1', { tipo: 'rede' }, null).acesso).toBeNull();
});
